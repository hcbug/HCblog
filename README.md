# 博客部署手册（服务器 / SSR）

> 适用仓库：`hcbug/HCblog`（Clarity 主题，Nuxt 4 + @nuxt/content v3）
> 上游主题：[Clarity / blog-v3](https://github.com/L33Z22L11/blog-v3)（作者：纸鹿 L33Z22L11，MIT）
> 线上地址：<https://blog.hcbu.cn>
> 下文提供 Debian + Node + systemd + Nginx 的服务器部署示例，并不代表已经核实的现网操作系统、进程管理器或 CDN 配置。实际部署请以服务器配置为准。

---

## 1. 服务器初始化（只需做一次）

以 root 执行（或全程 `sudo`）：

```bash
apt update && apt upgrade -y
apt install -y curl git nginx certbot python3-certbot-nginx ufw

timedatectl set-timezone Asia/Shanghai
```

### 1.1 安装 Node 24

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt install -y nodejs
node -v
```

### 1.2 安装 pnpm 11

仓库在 `package.json` 里锁定了 `packageManager: pnpm@11.0.4`.

```bash
npm install -g pnpm@11
```

### 1.3 防火墙

只放行 22 / 80 / 443。**不要**把 3000 暴露到公网：

```bash
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

---

## 2. 部署代码并首次构建

目录约定：`/www/wwwroot/HCblog`.

### 2.1 获取代码

```bash
mkdir -p /www/wwwroot
cd /www/wwwroot

git clone https://github.com/hcbug/HCblog.git HCblog
```

### 2.2 安装依赖 + 构建

```bash
cd /www/wwwroot/HCblog
pnpm install --frozen-lockfile
pnpm build
```

构建成功后会生成 `.output/server/index.mjs`。

### 2.3 目录权限

服务以 `www-data` 运行，需要能读产物、写 `.data`：

```bash
mkdir -p /www/wwwroot/HCblog/.data
chown -R www-data:www-data /www/wwwroot/HCblog/.output /www/wwwroot/HCblog/.data
```

---

## 3. systemd 托管

仓库自带服务文件：`deploy/blog.service`。

```bash
cp /www/wwwroot/HCblog/deploy/blog.service /etc/systemd/system/blog.service
systemctl daemon-reload
systemctl enable --now blog
systemctl status blog --no-pager
```

关键点：
- `HOST=127.0.0.1`、`PORT=3000`：只监听回环，公网入口是 Nginx。
- `Restart=always`：进程崩溃自动拉起。
- `ReadWritePaths=.output .data`：配合 `ProtectSystem=full` 做最小写权限。

常用命令：

```bash
systemctl restart blog        # 重启
systemctl stop blog           # 停止
journalctl -u blog -f         # 实时日志
journalctl -u blog -n 100 --no-pager   # 最近 100 行
curl -s http://127.0.0.1:3000/api/health   # 健康检查
```

---

## 4. Nginx 反向代理

仓库自带配置：`deploy/nginx-blog.conf`。

```bash
cp /www/wwwroot/HCblog/deploy/nginx-blog.conf /etc/nginx/sites-available/blog.hcbu.cn
ln -sf /etc/nginx/sites-available/blog.hcbu.cn /etc/nginx/sites-enabled/blog.hcbu.cn
rm -f /etc/nginx/sites-enabled/default

nginx -t && systemctl reload nginx
```

### 4.1 HTTPS 证书（Let's Encrypt）

```bash
mkdir -p /var/www/certbot

certbot certonly --webroot -w /var/www/certbot \
  -d blog.hcbu.cn \
  --email szwain@126.com \
  --agree-tos --non-interactive
```

- 证书路径：`/etc/letsencrypt/live/blog.hcbu.cn/{fullchain,privkey}.pem`
- 自动续签：`systemctl list-timers | grep certbot`，Debian 的 certbot 包自带 timer。
- 续签后要 reload Nginx：`echo 'deploy-hook = systemctl reload nginx' >> /etc/letsencrypt/cli.ini`（或写在续签命令里）。
- 因为 Cloudflare 开着“Always Use HTTPS”，HTTP 验证会被跳到 HTTPS，所以 `deploy/nginx-blog.conf` 的 **80 和 443 两个 server 块都保留** `/.well-known/acme-challenge/` 路径。

验证：

```bash
certbot renew --dry-run
curl -I https://blog.hcbu.cn
```

---

## 5. 日常更新流程

### 5.1 本机改代码

```bash
git add -A
git commit -m "feat: ..."
git push
```

### 5.2 服务器拉取并部署

```bash
cd /www/wwwroot/HCblog
git pull --ff-only
bash deploy/update-blog.sh
```

`update-blog.sh` 做了这些事：

1. `pnpm install --frozen-lockfile`（可用 `SKIP_INSTALL=1` 跳过）
2. 把旧 `.output` 备份为 `.output.prev`
3. `pnpm build`
4. 修正 `.output` / `.data` 权限
5. `systemctl restart blog`
6. 轮询 `http://127.0.0.1:3000/api/health`
7. 失败自动恢复旧 `.output` 并重启

**什么时候必须 `pnpm install`：**

- `package.json` / `pnpm-lock.yaml` 变了
- Node 大版本变了
- 报 `Cannot find module` / `ERR_MODULE_NOT_FOUND`

只是改 Markdown、Vue 组件、样式 → 可以 `SKIP_INSTALL=1 bash deploy/update-blog.sh`。


```bash
rsync -avz --delete \
  --exclude node_modules --exclude .output --exclude .nuxt \
  --exclude .data --exclude .git --exclude .tools --exclude .pnpm-store \
  /d/Item/Blog/HCblog/ root@101.42.29.2:/www/wwwroot/HCblog/
```

然后服务器执行 `bash deploy/update-blog.sh`。

---

## 6. 回滚

```bash
cd /www/wwwroot/HCblog

# 回到上一个提交
git log --oneline -5
git checkout <commit>

bash deploy/update-blog.sh
```

如果构建成功但页面异常，先看日志：

```bash
journalctl -u blog -n 100 --no-pager
tail -n 100 /var/log/nginx/blog.hcbu.cn.error.log
```

Windows 上改坏了？服务器上的 `git checkout -- .` 即可丢弃未提交改动。

---

## 7. 部署后验证清单

```bash
# 1. 进程与端口
systemctl is-active blog
ss -lntp | grep 3000        # 应只监听 127.0.0.1:3000

# 2. 健康检查
curl -s http://127.0.0.1:3000/api/health

# 3. 关键页面
curl -sI https://blog.hcbu.cn/
curl -sI https://blog.hcbu.cn/archive

# 4. 动态接口
curl -s 'https://blog.hcbu.cn/api/visitor?debug=1'
curl -s 'https://blog.hcbu.cn/api/meting?type=playlist&id=18003789006&limit=3'
curl -s 'https://blog.hcbu.cn/api/lyric?id=347230'
curl -s 'https://blog.hcbu.cn/api/fcircle' | head -c 300

# 5. 证书与跳转
curl -sI http://blog.hcbu.cn/      # 应为 301 → https
openssl s_client -connect blog.hcbu.cn:443 -servername blog.hcbu.cn </dev/null 2>/dev/null | openssl x509 -noout -dates
```

---

## 8. 许可证与上游声明

本项目基于纸鹿（[L33Z22L11](https://github.com/L33Z22L11)）的开源项目 [Clarity / blog-v3](https://github.com/L33Z22L11/blog-v3) 构建，并在其基础上进行了大量修改与新增功能。

| 范围 | 许可 | 说明 |
| --- | --- | --- |
| 上游 Clarity / blog-v3 原有代码 | [MIT](LICENSE-UPSTREAM) | Copyright (c) 2024 Zhilu；MIT 许可与版权声明已随仓库保留 |
| 本仓库对代码的修改与新增部分 | [GPL-3.0-only](LICENSE) | 本站音乐播放器、歌词/沉浸页、统计、法务页、交互与样式改造等；代码整体按 GPL v3.0 分发 |
| 本站原创文章与内容 | [CC BY-NC-SA 4.0](LICENCE-CC-BY-NC-SA) | 另有标注的除外 |
| 上游示例内容 | [CC BY-NC-SA 4.0](LICENCE-CC-BY-NC-SA) | 如 `content/posts/2026/example.md` 改写自上游组件示例，版权归 L33Z22L11，已在文首注明来源与改动 |
| 第三方依赖与素材 | 各自原始许可 | 使用前请查阅对应项目许可 |

MIT 许可允许再许可，并与 GPL v3.0 兼容；本仓库保留了上游 MIT 许可全文与 `Copyright (c) 2024 Zhilu` 版权声明，详见 [LICENSE-UPSTREAM](LICENSE-UPSTREAM)。上游作者并未为本站的修改或运营背书，本站文章与内容也不代表上游作者的观点。

页脚「信息」中保留了指向上游项目的链接与名称标注（`主题上游: Clarity ...`）；发布或再分发时请同样保留上游署名、许可声明与本站的许可声明，不得将上游文章以自己名义重新发布，也不得使用上游作者的头像、名称作为本站标识。
