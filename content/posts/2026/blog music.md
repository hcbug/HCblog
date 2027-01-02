---
title: 博客音乐播放器
description: 胶囊音乐播放器与沉浸页，搭配自建歌词、歌曲和 MV 解析 API 与 AI 歌词特效，让音乐活起来。
date: 2026-12-19 21:06:00
updated: 2026-12-20 13:16:13
categories: [开发]
tags: [博客, 音乐, 更新日志]
image: https://raw.giteeusercontent.com/hcbug/picture1/raw/master/20261219094524650.webp
---

这段时间，博客添加了音乐播放器（包括胶囊、小窗和[沉浸页](https://blog.hcbu.cn/music)）。

## 灵感与参考

参考了 [Ariasakaの小窝](https://blog.yaria.top) 与 [Snowykami 的空间站](https://blog.sfkm.me) 中音乐播放器的有关内容 [^zhu1] 。

[^zhu1]: 有关代码开源于：[AriaBlogNext-frontend](https://github.com/LYXOfficial/AriaBlogNext-frontend), [neo-blog](https://github.com/snowykami/neo-blog)

由于我的博客没有页眉，故未按灵动岛设计。

胶囊和小窗来自 Aria 大佬，沉浸页和歌词特效来自 Snowykami 大佬 [^zhu2] (仿 Apple Music)。

[^zhu2]: Ta的灵感来源见 [博客最近的重构和优化](https://blog.sfkm.me/p/neo-blog-update-2026-10)

## 技术栈

1. 应用框架：Nuxt 4.4 + Vue 3.5 + TypeScript;

2. 音频：HTMLAudioElement + Media Session API;

3. 歌词引擎：LRC + AMLL TTML;

4. 歌词特效: 纯 CSS 动画 + 二阶弹簧滚动；

5. 注音：普通话拼音、英文音标、粤语粤拼、日语罗马音；

6. AI：DeepSeek 提供歌词特效指导；

7. 数据源：网易云（自建 [Meting API](https://github.com/injahow/meting-api/) ）提供歌曲、歌词、热评、MV、高潮区间等，[AMLL TTML DB](https://github.com/amll-dev/amll-ttml-db) 提供逐字歌词、对唱/背景人声等；

8. 服务端：Nitro 路由 + TTL 内存缓存/负缓存；

## 详情

### 歌曲

来自网易云音乐。自建 [Meting API](https://api.hcbu.cn/), 不支持 VIP 歌曲。

API 支持解析默认音质歌曲音频、yrc/lrc 歌词、副标题（歌曲详情）、歌手、高清歌曲封面（曲绘）、480p MV、高潮片段（副歌区间高亮）、热评与点赞量。

需要更新歌单时[点这里](https://blog.hcbu.cn/api/meting?type=playlist&id=18003789006&limit=100&refresh=1)来清掉服务端缓存。

部分歌词按级别 `yrc`（逐字）→ `lrc`（逐行）先渲染；**AMLL TTML** 到达后原地升级为逐字 + 翻译 + 音译 + 对唱 + 背景人声。对纯音乐做了适配。对多声部/多歌手做了新样式 [^zhu3] 。

歌词自动去除开头/结尾的制作人名单。前奏/间奏用卡拉OK的三点倒计时表示，自识别间奏。

AI 判断歌曲点题句，决定歌词特效和前奏导语（用在沉浸页歌词开头）。

拼音/音标词典懒加载。本地缓存保证再听时从上一次播放开始（进度持久化）。

注音：`pinyin-pro`（普通话拼音）、`cmu-pronouncing-dictionary`（英文 CMU 词典转 IPA）；粤语/日语用现成粤拼/罗马音。

**关键设计**：切页/开 `/music` 不重开一首歌——音频元素、进度、歌词、AI 结果都在同一个 Pinia store 里；悬浮播放器和沉浸页只是两套不同的 UI。

[^zhu3]: 详见[《紫荆花盛开》](https://blog.hcbu.cn/music?id=1959528822)

### 胶囊

- 背景由曲绘决定（毛玻璃效果）；

- 与小窗联动显示歌词。歌词过长时自动滚动；

- 收起歌词时通过曲绘一圈的蓝线条表示播放进度，展开时通过胶囊下方蓝条；

- 小屏幕下自动关闭歌词，防止遮挡。

### 小窗

- 分为歌单栏和歌词栏（小屏幕下二者合并）；

- 提供工具栏：注音、翻译、歌词特效开关按钮和沉浸页入口；

- 小巧思：进度条左边时结束倒计时，而不是 0:00.

::pic
---
src: https://raw.giteeusercontent.com/hcbug/picture1/raw/master/20261220124505059.webp
caption: 胶囊与小窗联动展示
---
::

### 沉浸页

- **MV**：封面内 **480p、静音、跟随歌曲时间轴**（时长不一致按比例映射，250ms 采样纠偏），完整 16:9 + 模糊封面补边，不裁切；

- 注音和歌词一一对应；

- 提供衬体和非衬体切换功能；

- 小屏幕下也有很好体验；

- 支持复制带进度的播放链接；

- 邪修：`https://blog.hcbu.cn/music?id=歌曲网易云ID`可以沉浸式听任何歌。

::pic
---
src: https://raw.giteeusercontent.com/hcbug/picture1/raw/master/20261220130451393.webp
caption: 沉浸页展示
---
::

## 附：歌词特效对照

行级/词级双层特效 [^zhu4] ：

[^zhu4]: 参见[歌词特效演示](https://blog.sfkm.me/page/effect-lyric-demo)

| 效果 | 说明 |
|---|---|
| `swell` 副歌宣言、`heartbeat` 心跳、`wave` 波浪、`shout` 呐喊 | 放大回落、双拍脉冲、逐词跳动、快速细抖 |
| `longtone` 长音颤音 | 时值够长的词自动「先亮→后半段颤」 |
| `glow` 柔光、`shimmer` 流光、`focus` 由虚到实 | 斜体柔光、光带扫过、模糊→清晰 |
| `spotlight` 聚光灯、**镜头推近** | AI 选点题句：放大 + 暖光 + 其余退暗；副歌起点整块歌词推近 + 背景闪亮 |
| `dissolve` 消散、`shatter` 破碎、`promise` 约定下划线 | 淡出飘散、带字形碎片坠落、先画下划线再消散 |
