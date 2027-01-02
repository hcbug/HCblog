<script setup lang="ts">
import LegalPage from '~/components/blog/LegalPage.vue'

const appConfig = useAppConfig()
const layoutStore = useLayoutStore()
layoutStore.setAside(['blog-log'])

useSeoMeta({
	title: '声明 | 版权协议',
	ogType: 'website',
	description: `${appConfig.title}版权声明与许可说明：原创内容采用 CC BY-NC-SA 4.0，源代码采用 GNU GPL v3.0，并说明引用转载规范、第三方内容归属与免责声明。`,
})
</script>

<template>
<BlogHeader class="mobile-only" to="/" suffix="声明 | 版权协议" tag="div" />

<LegalPage
	title="声明 | 版权协议"
	updated="2027-01-02"
>
	<h2>适用范围与基本原则</h2>
	<p>
		本站（洪畅的博客，<a href="https://blog.hcbu.cn/" target="_blank" rel="noopener noreferrer">https://blog.hcbu.cn/</a>）由洪畅运营，于 2026-04-30 上线。除另有声明外（例如页面内单独标注的授权说明，或属于第三方的素材），站内内容的版权与授权按本页执行。
	</p>
	<ul>
		<li><strong>原创内容：</strong>原创文章、封面、正文图片、站点自制图形等，采用 CC BY-NC-SA 4.0 许可。</li>
		<li><strong>源代码：</strong>本站博客程序（含自研功能与样式改造）采用 GNU GPL v3.0 许可。</li>
		<li><strong>第三方内容：</strong>归原权利人所有，不在本站授权范围内。</li>
	</ul>
	<p>内容许可与代码许可相互独立：获得代码许可，并不代表可以商业使用本站文章与图片；反之亦然。</p>

	<h2>原创内容：CC BY-NC-SA 4.0</h2>
	<p>
		本站原创的文章、封面、正文图片、站点自制图形与其他原创作品（另有声明除外），版权归洪畅所有，采用《署名-非商业性使用-相同方式共享 4.0 国际》（Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International，简称 CC BY-NC-SA 4.0）协议进行许可。完整协议可查阅 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0 中文摘要</a>；许可全文也已随仓库保留（<a href="https://github.com/hcbug/HCblog/blob/main/LICENCE-CC-BY-NC-SA" target="_blank" rel="noopener noreferrer">LICENCE-CC-BY-NC-SA</a>）。
	</p>
	<p>
		部分示例内容改写自上游项目的公开文档，例如《组件样式示例》改写自纸鹿（L33Z22L11）的 Clarity 组件示例：原文版权归原作者所有，本站保留署名与来源说明，原文与本站的改编、补充部分均按 CC BY-NC-SA 4.0 提供，具体见文章顶部与下文“上游项目与许可”。
	</p>

	<h3>你可以做什么</h3>
	<ul>
		<li><strong>自由共享：</strong>以任何媒介或格式复制、发行、传播本站内容，包括转载全文、引用片段、分享给朋友或收录到个人收藏。</li>
		<li><strong>自由演绎：</strong>对内容进行翻译、改编、汇编、重制或创作衍生作品，例如翻译成其他语言、整理成个人笔记，或制作成讲解视频。</li>
		<li><strong>无需事先通知：</strong>在遵守下述许可条件的前提下，你无需事先取得许可，也不必提前告知博主。</li>
	</ul>

	<h3>必须满足的条件</h3>
	<ol>
		<li><strong>署名：</strong>以合理方式标明原作者“洪畅”、原文标题与链接，并附上 CC BY-NC-SA 4.0 许可链接；如果修改了原文，须注明是否修改以及做了哪些修改；不得以任何方式暗示博主为你的作品或观点背书。</li>
		<li><strong>非商业性使用：</strong>不得将内容用于商业目的，包括但不限于在页面中投放广告、设置付费阅读或会员专享、把内容用作引流或拦截跳转的诱饵、二次售卖、用于付费课程/培训/咨询以及商业推广等直接或间接营利行为。如不确定某种使用是否属于商业用途，建议先邮件询问。</li>
		<li><strong>相同方式共享：</strong>如果你对本站内容进行了翻译、改编、汇编等演绎创作，发布演绎作品时须采用与 CC BY-NC-SA 4.0 相同或兼容的许可协议，不得改用限制更多的条款。</li>
		<li><strong>不得附加限制：</strong>不得通过法律条款、技术措施（如数字版权管理、限制复制）或其他方式，限制他人行使该许可明确授予的权利。</li>
	</ol>
	<p>以上是为便于理解所做的归纳，并非协议全文；如有歧义，以 CC 官方协议文本与官方解释为准。</p>

	<h2>引用与转载规范</h2>
	<p>欢迎并感谢你引用本站内容。合理的引用能让好内容被更多人看到，也请尊重原创者的署名与付出：</p>
	<ul>
		<li><strong>合理引用：</strong>注明作者与出处，并链接到原文页面；引用时保持上下文原意，不歪曲、不剪辑误导。少量引用用于个人学习、介绍、评论等场景时，同样不得用于商业目的。</li>
		<li><strong>完整转载或大量引用：</strong>须遵守上述 CC BY-NC-SA 4.0 协议的全部条件，包括署名、非商业性使用、相同方式共享与不得附加限制。</li>
		<li><strong>保留署名：</strong>不得去除、遮挡或篡改作者署名、原文出处与许可信息，也不得删除图片水印后冒充原创。</li>
		<li><strong>不得伪造来源：</strong>不得伪造出处，或冒用博主名义发布未经授权的言论、声明与商业信息。</li>
		<li><strong>上游示例内容：</strong>《组件样式示例》等改写自上游 Clarity 项目的文章，转载或改编时请同时保留原作者 L33Z22L11（纸鹿）、上游来源链接与 CC BY-NC-SA 4.0 许可信息，并注明对原文的修改。</li>
		<li><strong>注明修改：</strong>为适应平台所做的排版、标题微调，只要改变了原意或内容，请明确注明“有修改”；部分文章如另有单独声明，以该文章的声明为准。</li>
	</ul>

	<h2>不在本站授权范围内的内容</h2>
	<p>下列内容的权利归各自的原权利人所有，不适用本站的 CC BY-NC-SA 4.0 内容许可与 GPL 代码许可：</p>
	<ul>
		<li>第三方商标、标识、品牌名称与产品界面。</li>
		<li>文章中引用的他人作品、图片、数据或观点（引用时通常会注明来源）。</li>
		<li>网易云音乐的歌曲元数据、封面、歌词、热评及其音频内容。</li>
		<li>嵌入的 B 站视频、封面与字幕，以及友链站点的文章与内容。</li>
		<li>上游 Clarity 项目原有的代码与资源，版权归 Zhilu（L33Z22L11）所有，按 MIT 许可使用；完整许可见仓库 <a href="https://github.com/hcbug/HCblog/blob/main/LICENSE-UPSTREAM" target="_blank" rel="noopener noreferrer">LICENSE-UPSTREAM</a>。</li>
		<li>改自上游的示例内容：如《组件样式示例》改写自上游示例文档，原作者为 L33Z22L11，按 CC BY-NC-SA 4.0 使用，并已在文章顶部注明来源与改动。</li>
		<li>本站使用的第三方依赖与开源组件，按各自的原始许可执行。</li>
	</ul>
	<p>
		如果你需要使用上述内容，请直接联系相应的原权利人取得授权。若你是权利人并认为本站的使用超出了合理范围，欢迎邮件联系，我会尽快核实并处理。
	</p>

	<h2>源代码：GNU GPL v3.0</h2>
	<p>
		本站博客程序（包括自研功能与样式改造）采用 GNU General Public License v3.0（GNU GPL v3.0）发布，源代码公开在 <a href="https://github.com/hcbug/HCblog" target="_blank" rel="noopener noreferrer">github.com/hcbug/HCblog</a>。你可以自由学习、修改与再分发，但分发衍生作品时需要履行开源义务。
	</p>

	<h3>上游项目与许可</h3>
	<p>
		本站基于纸鹿（<a href="https://github.com/L33Z22L11" target="_blank" rel="noopener noreferrer">L33Z22L11</a>）的开源项目 <a href="https://github.com/L33Z22L11/blog-v3" target="_blank" rel="noopener noreferrer">Clarity（blog-v3）</a>构建。上游项目本体采用 MIT 许可，版权声明为 Copyright (c) 2024 Zhilu；上游的 MIT 许可与版权声明已完整保留在仓库的 <a href="https://github.com/hcbug/HCblog/blob/main/LICENSE-UPSTREAM" target="_blank" rel="noopener noreferrer">LICENSE-UPSTREAM</a> 中。
	</p>
	<p>
		本站在上游基础上进行了大量修改与新增功能（包括音乐播放器、歌词与沉浸页、博客统计、法务页面、交互与样式改造等）。依据 MIT 许可允许再许可的条款，本站对代码的修改与新增部分按 GNU GPL v3.0 发布，本仓库代码整体按 GPL v3.0 分发；MIT 许可与 GPL v3.0 兼容，上游原有代码继续适用其 MIT 许可与版权声明。上游项目作者并未为本站的修改或运营背书。
	</p>

	<h3>你可以自由地</h3>
	<ul>
		<li><strong>学习：</strong>阅读、研究本站的实现方式，参考整体设计与功能思路。</li>
		<li><strong>修改：</strong>按照自己的需要修改代码、替换样式，用于个人博客或其他项目。</li>
		<li><strong>再分发：</strong>复制并分发原始代码或修改后的版本，用于个人或商业项目均可（GPL 本身不禁止商业使用；但文章内容、第三方素材等仍适用各自的许可）。</li>
	</ul>

	<h3>分发时的义务</h3>
	<ul>
		<li><strong>继续开源：</strong>分发衍生作品（包括修改后的程序或基于本站代码构建的博客）时，须继续以 GNU GPL v3.0 许可开源，并提供完整的对应源代码。</li>
		<li><strong>保留声明：</strong>须保留原有的版权声明、许可声明与免责声明，不得移除或篡改。</li>
		<li><strong>标明修改：</strong>若修改了代码，应在修改的文件中注明修改事实与大致时间。</li>
		<li><strong>不附加限制：</strong>不得在分发时附加任何限制他人行使 GPL 所授予权利的条件。</li>
	</ul>

	<h3>许可范围说明</h3>
	<ul>
		<li>上游 Clarity 项目原有代码按 MIT 许可执行（Copyright (c) 2024 Zhilu），本站修改与新增部分按 GPL v3.0 执行；第三方依赖与资源按各自原始许可执行，使用前请分别查阅对应项目的许可文件。</li>
		<li>界面样式与交互设计可以参考学习，但不得移除版权声明，也不得将本站的设计与代码整体冒充为原创。</li>
		<li>
			完整协议文本见 GNU GPL v3.0 官方页面（<a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noopener noreferrer">gpl-3.0.html</a>）与纯文本版（<a href="https://www.gnu.org/licenses/gpl-3.0.txt" target="_blank" rel="noopener noreferrer">gpl-3.0.txt</a>）。
		</li>
	</ul>

	<h2>免责声明</h2>
	<p>本站内容仅为博主的个人记录与观点，不构成任何专业建议。请在使用前留意以下事项：</p>
	<ul>
		<li><strong>准确性：</strong>我会尽力保证内容准确、可靠，但无法保证所有信息完整无误，也无法保证其始终适用于你的环境；技术、工具与政策可能随时变化，请以官方文档为准。</li>
		<li><strong>风险自担：</strong>文章中的命令、配置、代码与操作建议仅供参考。执行前请自行评估风险、做好备份，并在测试环境中验证；因参考本站内容而产生的任何损失，博主不承担责任（法律另有规定的除外）。</li>
		<li><strong>外部链接：</strong>本站可能链接到第三方网站或嵌入外部内容，其内容与服务由第三方负责，不代表本站赞同其观点，也不对其可用性作出保证。</li>
		<li><strong>专业建议：</strong>涉及法律、医疗、投资、财税等专业问题，请咨询有资质的专业人士，不要仅凭本站内容作出决策。</li>
		<li><strong>侵权处理：</strong>如你认为本站内容侵犯了你的合法权益，请通过邮件联系并提供具体页面链接与权属说明，我会在核实后及时更正、删除或补充授权信息。</li>
	</ul>

	<h2>联系方式</h2>
	<p>
		如对版权授权、转载规范或开源许可有任何疑问，或需要就侵权事项进行沟通，欢迎发送邮件至 <a href="mailto:szwain@126.com">szwain@126.com</a>，并尽可能附上具体页面链接、使用场景与联系方式，以便我尽快回复。
	</p>
	<p>
		你也可以在友链页（<NuxtLink to="/link">
			/link
		</NuxtLink>）找到本站信息，或在开放评论的文章下留言；不过本声明页与隐私政策页本身不设留言区，涉及授权与法律事项的建议直接发送邮件，方便留存沟通记录。
	</p>
	<p>最后，感谢每一位尊重原创、遵守许可的读者。</p>
</LegalPage>
</template>
