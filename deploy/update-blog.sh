#!/usr/bin/env bash
#
# 在服务器上执行：构建并重启博客（SSR 模式）
# 用法：
#   bash deploy/update-blog.sh            # 构建 + 重启
#   SKIP_INSTALL=1 bash deploy/update-blog.sh   # package.json 未变时跳过 pnpm install
#
# 约定：
#   - 代码目录：/www/wwwroot/HCblog（可用 APP_DIR 覆盖）
#   - systemd 服务名：blog
#   - Node 24 + pnpm 11 已安装
#
# 构建失败会自动恢复上一版 .output，避免站点直接挂掉。

set -Eeuo pipefail

APP_DIR="${APP_DIR:-/www/wwwroot/HCblog}"
SERVICE="${SERVICE:-blog}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
NODE_BIN="${NODE_BIN:-/usr/bin/node}"

cd "$APP_DIR"

echo "==> 目录：$APP_DIR"
echo "==> Node：$("$NODE_BIN" -v)，pnpm：$(pnpm -v)"

if [[ "${SKIP_INSTALL:-0}" != "1" ]]; then
	echo "==> 安装依赖（lockfile 不变时很快）"
	pnpm install --frozen-lockfile
fi

echo "==> 备份上一版 .output"
rm -rf .output.prev
if [[ -d .output ]]; then
	mv .output .output.prev
fi

restore_previous() {
	if [[ -d .output.prev ]]; then
		echo "==> 构建失败，恢复上一版 .output"
		rm -rf .output
		mv .output.prev .output
		systemctl restart "$SERVICE" || true
	fi
	exit 1
}

echo "==> 构建（必须在 Linux 上执行，Windows 产物不可用）"
pnpm build || restore_previous

#echo "==> 校验构建产物完整性（缺失 chunk 的构建不可部署）"
#if ! "$NODE_BIN" deploy/verify-output.mjs .output/server; then
#	echo "!! 构建产物存在缺失的 chunk 引用，判定构建失败"
#	restore_previous
#fi

echo "==> 修正运行用户权限"
mkdir -p .data
chown -R www-data:www-data .output .data 2>/dev/null || true

echo "==> 重启服务"
systemctl restart "$SERVICE"

echo "==> 等待服务就绪"
for _ in $(seq 1 15); do
	if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null; then
		echo "==> 健康检查通过：$HEALTH_URL"
		break
	fi
	sleep 1
done

if ! curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null; then
	echo "!! 健康检查失败，最近日志："
	journalctl -u "$SERVICE" -n 50 --no-pager || true
	restore_previous
fi

rm -rf .output.prev
echo "==> 部署完成：$(date '+%F %T')"
