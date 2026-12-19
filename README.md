# 博客部署手册（服务器 / SSR）

> 适用仓库：`hcbug/HCblog`（Clarity 主题，Nuxt 4 + @nuxt/content v3）
> 线上地址：<https://blog.hcbu.cn>
> 下文提供 Debian + Node + systemd + Nginx 的服务器部署示例，并不代表已经核实的现网操作系统、进程管理器或 CDN 配置。实际部署请以服务器配置为准。

---

## 0. 先理解两种部署模式

| | SSR（当前模式） | 纯静态（`nuxt generate`） |
| --- | --- | --- |
| 运行方式 | Node 常驻进程 + Nginx 反代 | 只生成 HTML/JS，Nginx 直接托管 |
| 内存占用 | 约 150–300 MB | 几乎为 0 |
| 动态接口 | `/api/visitor`、`/api/meting`、`/api/lyric`、`/api/fcircle` 可用 | **不存在**，页面会走兜底逻辑 |
| 更新 | 构建后重启进程 | 重新生成 + 替换目录 |
| 适用 | 音乐播放器、IP 问候、朋友圈实时抓取 | 纯展示、极致省钱 |

因为博客用了音乐代理、访客归属地问候和朋友圈抓取，**推荐继续用 SSR**。静态模式见第 8 节。

```
访客 → Cloudflare(橙色云) → Nginx:443 → 127.0.0.1:3000 (Node/Nitro)
                                   └── /var/www/certbot（续签验证）
```

---

## 0.5 全新部署速查（从零到上线）

第一次上线按这个顺序做。每步都有详细说明，后面章节可对照。

### 第 1 步：DNS 先指向新服务器（先灰云）

在 Cloudflare DNS 里加/改 `A` 记录：

| 类型 | 名称 | 内容 | 代理状态 |
| --- | --- | --- | --- |
| A | `blog` | 服务器公网 IP | **仅 DNS（灰云）** |

先用灰云，Let's Encrypt 才能直接访问源站 80 端口完成验证。等证书签发、站点跑通后再开橙云。

```bash
dig +short blog.hcbu.cn   # 应返回服务器 IP
```

### 第 2 步：初始化系统

```bash
apt update && apt upgrade -y
apt install -y curl git nginx certbot python3-certbot-nginx ufw

timedatectl set-timezone Asia/Shanghai

# Node 24
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt install -y nodejs

# pnpm 11
npm install -g pnpm@11

# 防火墙：只开 22/80/443
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable

node -v && pnpm -v
```

### 第 3 步：拉代码并构建

```bash
mkdir -p /www/wwwroot
cd /www/wwwroot
git clone https://github.com/hcbug/HCblog.git HCblog
cd HCblog

pnpm install --frozen-lockfile
pnpm build
```

构建成功标志：存在 `.output/server/index.mjs`。

> 必须在 **Linux** 上构建。Windows 构建的 `.output` 到 Linux 会报 `invalid ELF header`。

1–2 GB 小内存机器构建前先加 swap：

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### 第 4 步：systemd 常驻

```bash
cd /www/wwwroot/HCblog
mkdir -p .data
chown -R www-data:www-data .output .data

cp deploy/blog.service /etc/systemd/system/blog.service
systemctl daemon-reload
systemctl enable --now blog
systemctl status blog --no-pager
curl -s http://127.0.0.1:3000/api/health
```

看到 `{"status":"ok",...}` 就说明 Node 正常，此时 3000 只监听回环地址。

### 第 5 步：先签证书，再开 HTTPS

全新服务器还没有证书，直接上正式配置会因为证书文件不存在导致 `nginx -t` 失败。先用临时 ACME 配置：

```bash
mkdir -p /var/www/certbot

cp /www/wwwroot/HCblog/deploy/nginx-acme.conf /etc/nginx/sites-available/blog.hcbu.cn
ln -sf /etc/nginx/sites-available/blog.hcbu.cn /etc/nginx/sites-enabled/blog.hcbu.cn
rm -f /etc/nginx/sites-enabled/default

nginx -t && systemctl reload nginx

certbot certonly --webroot -w /var/www/certbot \
  -d blog.hcbu.cn \
  --email szwain@126.com \
  --agree-tos --non-interactive
```

证书文件应出现在 `/etc/letsencrypt/live/blog.hcbu.cn/`。

### 第 6 步：换成正式 Nginx 配置

```bash
cp /www/wwwroot/HCblog/deploy/nginx-blog.conf /etc/nginx/sites-available/blog.hcbu.cn
nginx -t && systemctl reload nginx
```

确认 Cloudflare 真实 IP 还原模块存在：

```bash
nginx -V 2>&1 | grep -o with-http_realip_module
```

没有输出就 `apt install -y nginx-full`。

此时用 `curl -I https://blog.hcbu.cn` 应能拿到 200/301，且证书正常。

### 第 7 步：Cloudflare 开橙云

1. DNS 记录代理状态改为 **已代理（橙云）**
2. SSL/TLS → 概述 → **Full (Strict)**
3. SSL/TLS → 边缘证书 → **Always Use HTTPS** 开
4. 缓存 → Cache Rules：
   - `/api/*` → **Bypass cache**（访客问候按 IP 生成）
   - `/_nuxt/*` → Cache Everything，Edge TTL 1 年
5. 部署后 Purge Everything

> 顺序很重要：先拿到源站证书，再开橙云 + Full (Strict)。否则 Cloudflare 会 526/525。

### 第 8 步：验收

```bash
curl -s http://127.0.0.1:3000/api/health
curl -sI https://blog.hcbu.cn/
curl -s 'https://blog.hcbu.cn/api/visitor?debug=1'
curl -s 'https://blog.hcbu.cn/api/meting?type=playlist&id=18003789006&limit=3'
curl -s 'https://blog.hcbu.cn/api/fcircle' | head -c 300
```

浏览器检查：首页/文章/归档/标签/分类/友链/朋友圈/碎碎念、音乐播放与歌词、公告归属地、最近评论时间。

### 第 9 步：以后更新

```bash
cd /www/wwwroot/HCblog
git pull --ff-only
bash deploy/update-blog.sh
```

脚本会自动构建、重启、健康检查，失败回滚到上一版 `.output`。详见第 6 节。

---

## 1. 服务器初始化（只需做一次）

以 root 执行（或全程 `sudo`）：

```bash
apt update && apt upgrade -y
apt install -y curl git nginx certbot python3-certbot-nginx ufw

# 时区
timedatectl set-timezone Asia/Shanghai
```

### 1.1 安装 Node 24

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt install -y nodejs
node -v   # 应为 v24.x
```

### 1.2 安装 pnpm 11

仓库在 `package.json` 里锁定了 `packageManager: pnpm@11.0.4`。二选一：

```bash
# 方式 A：npm 全局安装（最省事）
npm install -g pnpm@11

# 方式 B：corepack（Node 自带；某些镜像会禁用，失败就用 A）
corepack enable
corepack prepare pnpm@11.0.4 --activate
```

```bash
pnpm -v   # 应为 11.x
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

目录约定：`/www/wwwroot/HCblog`（与现网一致）。

### 2.1 获取代码

```bash
mkdir -p /www/wwwroot
cd /www/wwwroot

# 首次：从 GitHub 拉取
git clone https://github.com/hcbug/HCblog.git HCblog

# 或者从本机上传（在 Windows / Git Bash 中执行）：
# rsync -avz --delete \
#   --exclude node_modules --exclude .output --exclude .nuxt \
#   --exclude .data --exclude .git \
#   /d/Item/Blog/HCblog/ root@101.42.29.2:/www/wwwroot/HCblog/
```

### 2.2 安装依赖 + 构建

```bash
cd /www/wwwroot/HCblog
pnpm install --frozen-lockfile
pnpm build
```

构建成功后会生成 `.output/server/index.mjs`。

> ⚠️ **必须在 Linux 上构建**。Nuxt 会把 sharp、sass-embedded 等原生二进制打进产物；在 Windows 上构建的 `.output` 复制到 Linux 会直接报 `invalid ELF header`。
> Windows 只用来写代码，构建统一在服务器上做。

首次构建若内存不足（1–2 GB 小机器），先加 swap：

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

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

> 如果你之前用 `ExecStart=/usr/bin/npm run start` 之类的方式，改成直接运行 `.output/server/index.mjs`，少一层 npm 包装，信号能正确传到 Node。

---

## 4. Nginx 反向代理

仓库自带配置：`deploy/nginx-blog.conf`。

```bash
cp /www/wwwroot/HCblog/deploy/nginx-blog.conf /etc/nginx/sites-available/blog.hcbu.cn
ln -sf /etc/nginx/sites-available/blog.hcbu.cn /etc/nginx/sites-enabled/blog.hcbu.cn
rm -f /etc/nginx/sites-enabled/default   # 可选：避免默认站点抢 80

nginx -t && systemctl reload nginx
```

> **全新服务器还没有证书时**：不要直接上这份配置，443 引用的证书还不存在，`nginx -t` 会失败。按 0.5 节第 5 步，先用 [deploy/nginx-acme.conf](deploy/nginx-acme.conf) 只开 80 端口签发证书，成功后再换回本配置。

配置里有三个容易出错的点：

1. **Cloudflare 真实 IP**：`set_real_ip_from <CF 段>` + `real_ip_header CF-Connecting-IP`，Nginx 会把 `$remote_addr` 还原成访客 IP，再通过 `X-Real-IP` / `CF-Connecting-IP` 传给 Nuxt。
   否则 `/api/visitor` 可能拿到 Cloudflare 边缘节点 IP（此前“荷兰访客”的根因）。
2. **回源头不能被伪造**：配置里用 `$remote_addr` 覆盖 `CF-Connecting-IP`，而不是原样透传客户端头。这样即使有人绕过 Cloudflare 直连源站，也伪造不了归属地。
3. **超时**：朋友圈首次抓取要拉几十个 RSS，`proxy_read_timeout 120s` 不能太小。

确认 Nginx 带 realip 模块：

```bash
nginx -V 2>&1 | grep -o with-http_realip_module
```

没有输出就安装完整版：

```bash
apt install -y nginx-full
```

Cloudflare IP 段会变，建议每季度同步一次：

```bash
curl -s https://www.cloudflare.com/ips-v4 | sed 's/^/set_real_ip_from /; s/$/;/'
curl -s https://www.cloudflare.com/ips-v6 | sed 's/^/set_real_ip_from /; s/$/;/'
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

## 5. Cloudflare 设置（橙色云）

| 项目 | 推荐值 | 说明 |
| --- | --- | --- |
| SSL/TLS 模式 | **Full (Strict)** | 源站有真实 Let's Encrypt 证书；不要用 Flexible，会 301 循环 |
| Always Use HTTPS | 开 | |
| Automatic HTTPS Rewrites | 开 | |
| 缓存规则 | `/api/*` → Bypass cache | 访客问候按 IP 生成，绝不能被 CDN 缓存 |
| 缓存规则 | `/_nuxt/*` → Cache Everything + Edge TTL 1 年 | 构建产物带 hash，可放心长缓存 |
| 开发模式 | 部署后短暂开启或 Purge Everything | 避免 HTML 缓存导致“部署了但没生效” |
| Brotli | 开 | |

> 如果源站 IP 暴露，建议再加 **Authenticated Origin Pulls** 或防火墙只允许 Cloudflare IP 段访问 443，防止绕过 CDN 直连。

---

## 6. 日常更新流程（重点）

### 6.1 本机改代码

```bash
git add -A
git commit -m "feat: ..."
git push
```

### 6.2 服务器拉取并部署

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

### 6.3 不想用 git，直接 rsync

本机（Git Bash）：

```bash
rsync -avz --delete \
  --exclude node_modules --exclude .output --exclude .nuxt \
  --exclude .data --exclude .git --exclude .tools --exclude .pnpm-store \
  /d/Item/Blog/HCblog/ root@101.42.29.2:/www/wwwroot/HCblog/
```

然后服务器执行 `bash deploy/update-blog.sh`。

### 6.4 最短的手动流程

```bash
cd /www/wwwroot/HCblog && pnpm build && systemctl restart blog && curl -s 127.0.0.1:3000/api/health
```

---

## 7. 回滚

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

## 8. 静态模式（可选）

想彻底省内存（比如 1 核 1G 机器）：

```bash
cd /www/wwwroot/HCblog
pnpm generate
# 产物在 .output/public
```

Nginx 改为静态托管：

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name blog.hcbu.cn;
    root /www/wwwroot/HCblog/.output/public;
    index index.html;

    location / {
        try_files $uri $uri/ $uri/index.html =404;
    }

    location /_nuxt/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
}
```

**静态模式的代价：**

- `/api/visitor`、`/api/meting`、`/api/lyric`、`/api/fcircle` 全部 404
- 访客问候永远显示兜底文案，音乐播放器拿不到歌单，朋友圈抓不到文章
- 每篇文章都要在构建时生成，构建更慢

如果只是偶尔没流量，建议保留 SSR，用 `systemd` + swap 即可。

---

## 9. 部署后验证清单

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

浏览器里再确认：

- [ ] 首页、文章、归档、标签、分类、友链、朋友圈、碎碎念都能打开
- [ ] 音乐胶囊能展开、播放、显示歌词
- [ ] 公告区显示真实归属地（不是荷兰/阿姆斯特丹）
- [ ] 最近评论不是全部“刚刚”
- [ ] 代码块横向滚动时行号不遮挡首字符
- [ ] 手机宽度下底部胶囊不挡返回顶部按钮

---

## 10. 常见故障排查

### 502 Bad Gateway

```bash
systemctl status blog
journalctl -u blog -n 100 --no-pager
ss -lntp | grep 3000
```

- 服务没起来 → 看 Node 报错（多为 `.output` 缺失、依赖没装、端口占用）
- 起来了但 Nginx 502 → 检查 `proxy_pass` 端口、SELinux/防火墙、`127.0.0.1` 是否写错

### 418 / 403（Cloudflare）

Cloudflare 返回 418 通常是源站拒绝了 CF 的请求（防火墙/WAF）或源站不可达。先在服务器上 `curl -I http://127.0.0.1:3000` 确认源站正常，再检查安全组与 Cloudflare 的“源站证书”。

### 页面是旧版本

1. Ctrl+F5 强制刷新
2. Cloudflare → Caching → Purge Everything
3. 确认 `systemctl status blog` 的启动时间是刚才

### 图片 500 / `sharp` 报错

`@nuxt/image` 默认走 ipx，需要 sharp。重新安装依赖：

```bash
cd /www/wwwroot/HCblog
pnpm install --frozen-lockfile
ls node_modules/sharp
systemctl restart blog
```

### 音乐/歌词 502

`/api/meting` 优先走自建 `api.hcbu.cn`，失败时回退 `api.qijieya.cn`。都失败时查服务器出网：

```bash
curl -I 'https://api.hcbu.cn/?server=netease&type=playlist&id=18003789006'
```

国内机器访问网易云可能被限流，属正常波动；接口有 5 分钟缓存，恢复后会自动好转。

### 朋友圈一直“抓取中”

```bash
time curl -s 'http://127.0.0.1:3000/api/fcircle?refresh=1' >/dev/null
```

超过 60 秒说明友链里有站点响应太慢。当前实现已限制单站 5 秒、分批并发；如仍超时，精简 `app/feeds.ts` 中失效的订阅源。

### 构建 OOM（`Killed` / `JavaScript heap out of memory`）

```bash
free -h
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
NODE_OPTIONS=--max-old-space-size=1536 pnpm build
```

### Windows 构建后上传，Linux 启动报 `invalid ELF header`

原生模块平台不匹配。删掉本机 `.output`，在服务器上重新 `pnpm build`。

### 页面 500：`Cannot find module .../.output/server/chunks/build/xxx.mjs`

构建产物不完整（构建被中断、OOM 或磁盘写满都会导致 `server.mjs` 引用了没生成出来的 chunk）。`update-blog.sh` 现在会在重启前用 `deploy/verify-output.mjs` 校验产物，缺失 chunk 自动回滚。手动修复：

```bash
cd /www/wwwroot/HCblog
rm -rf .output .nuxt .data node_modules/.cache
pnpm build
node deploy/verify-output.mjs .output/server
systemctl restart blog
```

构建建议放在 `tmux`/`screen` 里跑，避免 SSH 断开导致构建被打断、产物只写了一半。

---

## 11. 安全与性能建议

- **不要暴露 3000 端口**，只让 Nginx 访问。
- 定期 `apt upgrade`，尤其 OpenSSL / Nginx / Node。
- Cloudflare 开 **Full (Strict)**；证书续签 dry-run 每季度跑一次。
- 给 `journalctl` 设上限，避免日志吃满磁盘：

  ```bash
  mkdir -p /etc/systemd/journald.conf.d
  printf '[Journal]\nSystemMaxUse=200M\n' > /etc/systemd/journald.conf.d/blog.conf
  systemctl restart systemd-journald
  ```

- 备份：`content/` 是关键数据，建议 `git push` 或每日 `tar` 到对象存储。
- Nginx 日志按周切割（`/etc/logrotate.d/nginx` 默认已有）。
- 服务器时间保持 NTP：`timedatectl set-ntp true`。

---

## 12. 命令速查

```bash
# 服务
systemctl restart blog
journalctl -u blog -f
curl -s 127.0.0.1:3000/api/health

# 构建
cd /www/wwwroot/HCblog
pnpm install --frozen-lockfile
pnpm build
bash deploy/update-blog.sh

# Nginx
nginx -t
systemctl reload nginx
tail -f /var/log/nginx/blog.hcbu.cn.error.log

# 证书
certbot renew --dry-run
certbot certificates

# 网络
ss -lntp | grep -E '3000|443|80'
curl -sI https://blog.hcbu.cn/
```

## 13. 文章功能使用说明

### 置顶文章

在文章 Markdown 的 frontmatter 里加一行即可置顶，置顶文章始终排在首页列表最前：

```yaml
pin: true
```

### 文章锁（密码加密访问）

在文章 frontmatter 里开启，并填入密码的 SHA-256 摘要：

```yaml
locked: true
password: 5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8
```

生成密码摘要（本地执行，不会上传明文密码）：

```bash
pnpm hash
```

然后把打印出的 64 位摘要粘贴到 `password` 字段即可。访问者输入正确密码后文章才会显示正文，解锁状态保存在浏览器本地，刷新无需重复输入。

### 碎碎念（单一文件）

碎碎念统一写在 `content/speaks.md`，无需再为每条新建 `.md`。每个条目以「## 日期」开头，正文写在标题下方，例如：

```markdown
## 2026-12-05 10:39:00

第一次在家完整地过我的生日。

## 2026-11-14 20:12:00

今天给博客加了碎碎念页面。
```

条目按日期倒序显示，页面支持评论。

## 2026 改版：功能与验证

本轮新增音乐收藏、最近播放、睡眠定时、歌词复制和搜索跳转、全屏及系统媒体进度控制；首页新增内容发现、收藏和足迹入口；文章新增字号、专注模式、继续阅读与相关推荐。

- 功能对照与人工验收：[docs/redesign-2026.md](docs/redesign-2026.md)
- 更新文章：[博客大改2026](content/posts/2026/blog-redesign-2026.md)
- 阅读记录回归检查：`node scripts/check-reading.mjs`
- 音乐资料库回归检查：`node scripts/check-music-library.mjs`

收藏与历史仅保存在当前浏览器，不会同步到服务器。使用服务器 SSR 部署时，请在目标服务器构建；本机 Windows 构建包含平台相关依赖，不应直接复制为 Linux 生产产物。
