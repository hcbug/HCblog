<script setup lang="ts">
import LegalPage from '~/components/blog/LegalPage.vue'

const appConfig = useAppConfig()
const layoutStore = useLayoutStore()
layoutStore.setAside(['blog-log'])

useSeoMeta({
	title: '隐私政策',
	ogType: 'website',
	description: `${appConfig.title}隐私政策：说明评论、访客问候、匿名访问统计、本地存储与第三方请求中个人信息的处理方式，以及你享有的权利。`,
})
</script>

<template>
<BlogHeader class="mobile-only" to="/" suffix="隐私政策" tag="div" />

<LegalPage
	title="隐私政策"
	updated="2027-01-02"
	icon="tabler:shield-lock"
	lead="洪畅的博客是一个个人非商业博客。本政策用尽量直白的语言，说明你在访问本站时哪些信息会被处理、为什么处理、保存在哪里，以及你如何管理它们。"
	contact-text="本页不设留言区。如需查询、更正或删除个人信息，或撤回同意，请发送邮件并说明相关页面与评论信息。"
>
	<div class="legal-cards">
		<div class="legal-card">
			<span class="legal-card-title">
				<span class="legal-card-icon"><Icon name="tabler:ad-off" /></span>
				无广告，不卖数据
			</span>
			<p>本站是个人非商业博客，没有广告与商业推广，不出售、不共享你的信息用于营销。</p>
		</div>
		<div class="legal-card">
			<span class="legal-card-title">
				<span class="legal-card-icon"><Icon name="tabler:message-2" /></span>
				评论存自建服务
			</span>
			<p>评论数据存放在自建的 Twikoo 服务；昵称、头像、网站、内容与时间公开展示，完整邮箱不会公开。</p>
		</div>
		<div class="legal-card">
			<span class="legal-card-title">
				<span class="legal-card-icon"><Icon name="tabler:chart-bar" /></span>
				统计只留聚合数
			</span>
			<p>只保存页面浏览量、访客数的聚合计数；匿名标识经服务端哈希后用于去重，不做跨站追踪。</p>
		</div>
		<div class="legal-card">
			<span class="legal-card-title">
				<span class="legal-card-icon"><Icon name="tabler:device-desktop" /></span>
				偏好留在本地
			</span>
			<p>主题、侧栏折叠、音乐进度等偏好保存在你的浏览器里，随时可以通过清除浏览器数据删除。</p>
		</div>
	</div>

	<h2>适用范围与运营者</h2>
	<p>
		本政策适用于洪畅的博客（<a href="https://blog.hcbu.cn/" target="_blank" rel="noopener noreferrer">https://blog.hcbu.cn/</a>，下称“本站”）及其提供的文章阅读、评论、音乐、朋友圈与友链等功能。本站由洪畅（下称“博主”或“我”）个人运营，于 2026-04-30 上线，属于个人非商业博客：站内没有广告，也没有商业推广，不售卖任何数据。
	</p>
	<p>
		本站可能包含指向第三方网站的链接，或嵌入第三方提供的内容。这些第三方服务不适用本政策，请阅读其各自的隐私政策。
	</p>

	<h2>我们会处理哪些信息</h2>
	<p>本站没有账号注册体系，阅读公开内容无需登录。以下信息仅在对应功能中被处理：</p>

	<h3>评论与留言</h3>
	<p>
		本站的评论功能使用自建 Twikoo 服务（<a href="https://twikoo.hcbu.cn/" target="_blank" rel="noopener noreferrer">twikoo.hcbu.cn</a>），评论数据存储在该服务上。提交评论时：
	</p>
	<ul>
		<li><strong>公开展示：</strong>你填写的昵称、头像、网站地址（如填写）、评论内容与发表时间会随评论公开展示，所有访客均可见。</li>
		<li><strong>邮箱：</strong>用于生成头像、识别评论者与发送回复通知。完整邮箱不会被公开，但可能以哈希值或头像地址的形式被使用。邮箱可以留空，代价是失去头像和回复提醒。</li>
		<li><strong>IP 与浏览器信息：</strong>用于安全防护、反垃圾和合规审计，不会公开展示。</li>
		<li><strong>删除评论：</strong>评论会保留至评论作者或博主删除，或应你的要求删除；你也可以随时联系博主删除自己发表的评论。</li>
	</ul>

	<h3>访客问候与 IP 归属地</h3>
	<p>
		当你访问带有访客问候的页面时，本站服务端会根据请求 IP 调用第三方归属地接口（百度开放数据、api.ip.sb、ipapi.co，依次尝试），生成欢迎语以及你到博主所在地的大致距离。查询结果会按 IP 在服务端短时缓存约 30 分钟，以减少重复请求、节约接口资源；这些信息只用于生成问候语，不会用于广告或用户画像。
	</p>

	<h3>匿名访问统计</h3>
	<p>为了在页面上展示博客统计，本站会记录页面浏览量。具体做法是：</p>
	<ul>
		<li>首次访问时，你的浏览器会在 <code>localStorage</code> 中生成一个随机的匿名访客标识（<code>hc-visitor-id</code>）；每次上报的内容只有这个标识，不包含你访问的具体页面。</li>
		<li>标识上报后，服务端会对其进行哈希处理，只保存哈希值用于访客去重计数；全站仅保存聚合的浏览量与访客数计数，以及用于去重的匿名哈希，数据存放在自有服务器上。</li>
		<li>这个标识是随机生成的，不包含姓名、邮箱等身份信息，无法据此反向识别你本人；本站不做跨站跟踪，不出售、不共享这些数据用于营销。</li>
		<li>清除浏览器存储会删除该标识，之后的访问将以新的匿名访客重新计数，不再与历史记录关联。</li>
	</ul>
	<p>站内展示的文章数、字数等统计来自构建时的文章数据，评论总数由自建 Twikoo 服务汇总，均不涉及额外的个人信息。</p>

	<h3>本地存储与偏好</h3>
	<p>为了记住你的使用习惯，本站会在浏览器中保存少量本地数据。它们只存在你的设备上，只有你访问本站时才会被本站页面读取：</p>
	<ul>
		<li><strong>界面偏好：</strong>主题模式（浅色、深色或跟随系统）以及左右栏的折叠状态保存在 <code>localStorage</code>。</li>
		<li><strong>音乐播放器：</strong>歌单缓存 1 天；播放模式、音量、歌词显示等设置保存在本地；播放进度会长期保存，方便下次打开时继续播放。关闭音乐小窗仅在本次浏览会话内生效（<code>sessionStorage</code>）。</li>
		<li><strong>Cookie：</strong>本站不使用广告 Cookie 或第三方营销 Cookie。</li>
	</ul>
	<p>上述本地数据都可以通过浏览器的“清除站点数据”或“清除浏览数据”功能删除；清除后，相关偏好会恢复默认。</p>

	<h2>第三方服务与外部请求</h2>
	<p>
		本站的部分功能依赖第三方服务。使用这些功能时，你的浏览器或本站服务端会向相应服务发出请求，第三方可能获取你的 IP 地址、User-Agent 等常规请求信息，并按各自的隐私政策处理。本站无法控制第三方的信息处理行为，建议你在使用前查阅其隐私政策。
	</p>
	<ul>
		<li><strong>音乐：</strong>通过 Meting / 网易云音乐接口获取歌曲信息、音频、歌词、封面与热评。</li>
		<li><strong>图片：</strong>文章图片、头像、封面等可能使用 Gitee 图床。</li>
		<li><strong>评论头像：</strong>可能由 Gravatar、WeAvatar 等头像服务提供。</li>
		<li><strong>友链朋友圈：</strong>会请求友链站点的 RSS 订阅源，以聚合显示其最新文章。</li>
		<li><strong>嵌入内容：</strong>文章中嵌入的 B 站视频等外部内容，会向对应站点发起请求。</li>
		<li><strong>公共资源：</strong>数学公式渲染、评论客户端脚本等静态资源可能从公共 CDN 加载。</li>
	</ul>

	<h2>数据存储、留存与安全</h2>
	<p>你的信息主要存放在本站自有服务器（包括自建的 Twikoo 评论服务）以及你自己的浏览器中。各类数据的留存期限如下：</p>
	<ul>
		<li><strong>评论：</strong>保留至评论作者删除、博主删除或应你的要求删除为止。</li>
		<li><strong>聚合计数：</strong>浏览量、访客数等聚合统计数据长期保留，仅用于展示博客统计。</li>
		<li><strong>日志与反垃圾记录：</strong>服务器日志、评论反垃圾记录按照运维与安全需要短期留存，用于排查故障、防范攻击与滥用。</li>
		<li><strong>本地数据：</strong>由你的浏览器保存，直至你主动清除浏览器数据或更换设备。</li>
	</ul>
	<p>
		本站会采取合理的访问控制与最小化收集措施保护上述信息，例如只保存匿名标识的哈希值、让偏好数据只留在本地。但互联网传输与存储无法保证绝对安全，如发现安全风险或事件，博主会及时采取补救措施。
	</p>

	<h2>你的权利</h2>
	<p>对于与你相关的信息，你可以通过邮件联系博主行使以下权利：</p>
	<ul>
		<li><strong>查询：</strong>了解本站是否保存了与你相关的评论或统计信息。</li>
		<li><strong>更正：</strong>要求更正不准确的评论内容或相关个人信息。</li>
		<li><strong>删除：</strong>要求删除你发表的评论，或与评论相关的个人信息。</li>
		<li><strong>撤回同意：</strong>撤回此前对信息处理的同意；撤回不影响撤回前基于同意已进行的处理。</li>
		<li><strong>管理本地数据：</strong>通过浏览器设置清除 <code>localStorage</code> 与 <code>sessionStorage</code>。由于匿名访客标识无法反向识别个人，清除浏览器存储即可停止继续关联，之后将以新的匿名访客计数。</li>
	</ul>
	<p>
		为方便定位，来信时请尽量说明评论所在的文章链接、使用的昵称与大致时间。博主会在合理时间内核实并处理。你也可以随时在浏览器中自行清除本地数据，无需联系本站。
	</p>

	<h2>未成年人保护</h2>
	<p>
		本站内容面向一般公众，并非专门面向儿童的产品。不满 14 周岁的未成年人，请在监护人的同意和指导下使用本站，并避免提交姓名、学校、住址等个人敏感信息。监护人如发现孩子未经同意向本站提交了个人信息，可邮件联系博主删除。
	</p>

	<h2>政策更新与联系我们</h2>
	<p>
		本政策会随着功能调整或法律要求的变化而更新。更新后的版本会在本页更新日期并公示；涉及重大变更时，本站会在站内以适当方式提示。建议你偶尔回来查看，以了解最新的信息处理方式。
	</p>
	<p>
		如对本政策有任何疑问、意见或权利请求，欢迎发送邮件至 <a href="mailto:szwain@126.com">szwain@126.com</a>。本页不设留言区，涉及个人信息的事务建议通过邮件沟通，以便准确记录并及时处理。
	</p>
	<p>感谢你访问洪畅的博客，也感谢你对个人隐私的重视。</p>
</LegalPage>
</template>
