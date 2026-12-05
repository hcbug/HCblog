#!/usr/bin/env bash
#
# 在服务器上执行：一键部署自建 Meting API（PHP）到 api.hcbu.cn
# 用法：
#   bash deploy/setup-meting-api.sh
#
# 前置条件：
#   - 已安装 nginx（博客部署时已装）
#   - DNS：api.hcbu.cn 已 A 记录指向本机公网 IP（先灰云，签完证书再决定是否开橙云）
#   - 防火墙/安全组放行 80/443
#
# 做四件事：
#   1. 安装 php-fpm + 必要扩展 + git + certbot
#   2. 克隆 injahow/meting-api 到 /www/wwwroot/meting-api
#   3. 先用临时 80 配置签发证书，再写入正式 nginx 反代配置
#   4. 自测歌单接口

set -Eeuo pipefail

APP_DIR="${APP_DIR:-/www/wwwroot/meting-api}"
DOMAIN="${DOMAIN:-api.hcbu.cn}"
CERT_EMAIL="${CERT_EMAIL:-szwain@126.com}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> 安装系统依赖"
apt update
DEBIAN_FRONTEND=noninteractive apt install -y \
  nginx git certbot php-fpm php-cli php-curl php-bcmath php-mbstring php-xml

# 探测实际 php-fpm socket（Debian 13 是 php8.4-fpm.sock）
PHP_FPM_SOCK="$(ls /run/php/php*-fpm.sock 2>/dev/null | head -1)"
if [[ -z "$PHP_FPM_SOCK" ]]; then
  echo "!! 未找到 php-fpm socket，请确认 php-fpm 已安装并启动"
  exit 1
fi
echo "==> PHP-FPM socket: $PHP_FPM_SOCK"

echo "==> 拉取 meting-api 代码"
mkdir -p "$(dirname "$APP_DIR")"
if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone https://github.com/injahow/meting-api.git "$APP_DIR"
fi

# 仓库默认 CACHE=false（实时），显式确认一下，避免误开 24h 缓存
if grep -q "define('CACHE', true);" "$APP_DIR/index.php"; then
  echo "!! index.php 里 CACHE=true，改为 false 以保证实时"
  sed -i "s/define('CACHE', true);/define('CACHE', false);/" "$APP_DIR/index.php"
fi

chown -R www-data:www-data "$APP_DIR"

echo "==> 写入临时 nginx 配置（仅 80 端口，用于证书验证）"
cat > "/etc/nginx/sites-available/${DOMAIN}" << NGINX_TMP
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 200 'ok';
    }
}
NGINX_TMP
ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"

nginx -t && systemctl reload nginx

echo "==> 签发证书（需要 DNS 已指向本机且 80 可达）"
certbot certonly --webroot -w /var/www/certbot -d "$DOMAIN" \
  --email "$CERT_EMAIL" --agree-tos --non-interactive

echo "==> 写入正式 nginx 配置（含 SSL）"
sed "s|__PHP_FPM_SOCK__|$PHP_FPM_SOCK|g" \
  "$SCRIPT_DIR/meting-api.conf" \
  > "/etc/nginx/sites-available/${DOMAIN}"

nginx -t && systemctl reload nginx

echo "==> 自测歌单接口（应能返回 JSON 数组）"
curl -fsS --max-time 20 "https://${DOMAIN}/?server=netease&type=playlist&id=18003789006&limit=5" \
  | head -c 300
echo
echo "==> 部署完成：https://${DOMAIN}/"
