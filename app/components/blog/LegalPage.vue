<script setup lang="ts">
withDefaults(defineProps<{
	/** 页面标题 */
	title: string
	/** 最近更新日期（YYYY-MM-DD） */
	updated: string
	/** 导语：用一两句话概括本页用途 */
	lead: string
	/** 标题前的图标 */
	icon?: string
	/** 页尾联系卡片中的说明文字 */
	contactText?: string
}>(), {
	icon: 'tabler:file-text',
	contactText: '本页不设留言区。如对页面内容有任何疑问，欢迎通过邮件联系。',
})

const route = useRoute()

const relatedLinks = [
	{ to: '/privacy', label: '隐私政策', icon: 'tabler:shield-lock' },
	{ to: '/license', label: '声明 | 版权协议', icon: 'tabler:license' },
]
</script>

<template>
<article class="article legal-page">
	<header class="legal-hero">
		<div class="legal-hero-head">
			<span class="legal-badge" aria-hidden="true">
				<Icon :name="icon" />
			</span>
			<span class="legal-kicker">洪畅的博客 / 法务信息</span>
		</div>

		<h1 class="legal-title">
			{{ title }}
		</h1>
		<p class="legal-lead">
			{{ lead }}
		</p>

		<dl class="legal-facts">
			<div class="legal-fact">
				<dt><Icon name="tabler:calendar-event" />更新日期</dt>
				<dd>{{ updated }}</dd>
			</div>
			<div class="legal-fact">
				<dt><Icon name="tabler:user" />运营者</dt>
				<dd>洪畅</dd>
			</div>
			<div class="legal-fact">
				<dt><Icon name="tabler:mail" />联系邮箱</dt>
				<dd>
					<a href="mailto:szwain@126.com">szwain@126.com</a>
				</dd>
			</div>
		</dl>
	</header>

	<div class="legal-body">
		<slot />
	</div>

	<footer class="legal-foot">
		<nav class="legal-related" aria-label="法务页面导航">
			<NuxtLink
				v-for="item in relatedLinks"
				:key="item.to"
				:to="item.to"
				class="legal-related-link"
				:class="{ active: route.path === item.to }"
				:aria-current="route.path === item.to ? 'page' : undefined"
			>
				<Icon :name="item.icon" />
				{{ item.label }}
			</NuxtLink>
		</nav>

		<div class="legal-contact">
			<div class="legal-contact-text">
				<p class="legal-contact-title">
					<Icon name="tabler:mail" />
					联系我们
				</p>
				<p class="legal-contact-desc">
					{{ contactText }}
				</p>
			</div>
			<a class="legal-contact-mail" href="mailto:szwain@126.com">
				<Icon name="tabler:mail" />
				szwain@126.com
			</a>
		</div>
	</footer>
</article>
</template>

<style lang="scss" scoped>
.legal-page {
	margin: 1rem;
}

.legal-hero {
	position: relative;
	overflow: hidden;
	margin: 0 0 0.75rem;
	padding: clamp(1.25rem, 4vw, 2rem);
	border: 1px solid var(--c-border);
	border-radius: 1rem;
	background:
		radial-gradient(110% 140% at 100% 0%, var(--c-primary-soft), transparent 58%),
		var(--c-bg-2);
	isolation: isolate;

	&::before {
		content: "";
		position: absolute;
		inset-block-start: 0;
		inset-inline: 0;
		height: 3px;
		background: linear-gradient(90deg, var(--c-primary), transparent 85%);
		z-index: -1;
	}
}

.legal-hero-head {
	display: flex;
	align-items: center;
	gap: 0.6em;
}

.legal-badge {
	display: inline-grid;
	flex-shrink: 0;
	place-items: center;
	width: 2rem;
	height: 2rem;
	border-radius: 0.6rem;
	background-color: var(--c-primary-soft);
	font-size: 1.15rem;
	color: var(--c-primary);
}

.legal-kicker {
	font-family: var(--font-creative);
	font-size: 0.78rem;
	letter-spacing: 0.08em;
	color: var(--c-text-2);
}

.legal-title {
	margin-top: 0.55em;
	font-family: var(--font-creative);
	font-size: clamp(1.55rem, 4vw, 2.05rem);
	font-weight: 600;
	letter-spacing: 0.01em;
	line-height: 1.35;
	text-wrap: balance;
	color: var(--c-text);
}

.legal-lead {
	max-width: 48em;
	margin-top: 0.65em;
	font-size: 0.95rem;
	line-height: 1.85;
	color: var(--c-text-2);
}

.legal-facts {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem 0.6rem;
	margin-top: 1.1rem;
}

.legal-fact {
	display: inline-flex;
	align-items: center;
	gap: 0.45em;
	padding: 0.32em 0.75em;
	border: 1px solid var(--c-border);
	border-radius: 2em;
	background-color: var(--c-bg);
	font-size: 0.78rem;
	line-height: 1.5;

	dt {
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		color: var(--c-text-2);

		.iconify {
			font-size: 1.05em;
			color: var(--c-primary);
		}
	}

	dd {
		color: var(--c-text-1);

		a {
			color: var(--c-primary);

			&:hover {
				text-decoration: underline;
				text-underline-offset: 0.2em;
			}
		}
	}
}

.legal-body {
	min-width: 0;
	counter-reset: legal-section;

	:deep(h2) {
		display: flex;
		align-items: center;
		gap: 0.6em;
		margin: 2.2em 0 0.7em;
		padding-bottom: 0.5em;
		border-bottom: 1px dashed var(--c-border);
		font-family: var(--font-creative);
		font-size: 1.25rem;
		font-weight: 600;
		line-height: 1.45;
		color: var(--c-text);
		counter-increment: legal-section;

		&::before {
			content: counter(legal-section, decimal-leading-zero);
			flex-shrink: 0;
			padding: 0.1em 0.55em;
			border-radius: 0.5em;
			background-color: var(--c-primary-soft);
			font-family: var(--font-monospace);
			font-size: 0.74em;
			font-weight: 600;
			font-variant-numeric: tabular-nums;
			letter-spacing: 0.04em;
			color: var(--c-primary);
		}
	}

	:deep(h3) {
		display: flex;
		align-items: center;
		gap: 0.5em;
		margin: 1.6em 0 0.45em;
		font-family: var(--font-creative);
		font-size: 1.02rem;
		font-weight: 600;
		line-height: 1.5;
		color: var(--c-text);

		&::before {
			content: "";
			flex-shrink: 0;
			width: 0.32em;
			height: 0.95em;
			border-radius: 1em;
			background: linear-gradient(to bottom, var(--c-primary), var(--c-primary-soft));
		}
	}

	:deep(p) {
		margin: 0.65em 0;
		font-size: 0.94rem;
		line-height: 1.9;
		color: var(--c-text-1);
	}

	:deep(strong) {
		font-weight: 600;
		color: var(--c-text);
	}

	:deep(a) {
		overflow-wrap: anywhere;
		font-weight: 500;
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, var(--c-primary) 45%, transparent);
		text-decoration-thickness: 0.08em;
		color: var(--c-primary);
		transition: text-decoration-color 0.2s;
		text-underline-offset: 0.22em;

		&:hover {
			text-decoration-color: currentcolor;
		}
	}

	:deep(code) {
		padding: 0.08em 0.4em;
		border: 1px solid var(--c-border);
		border-radius: 0.35em;
		background-color: var(--c-bg-2);
		font-family: var(--font-monospace);
		font-size: 0.86em;
		color: var(--c-text);
	}

	:deep(ul),
	:deep(ol) {
		margin: 0.5em 0;
		font-size: 0.93rem;
		line-height: 1.85;
		color: var(--c-text-1);
	}

	:deep(ul) {
		padding-inline-start: 1.15em;
		list-style: none;
	}

	:deep(ol) {
		padding-inline-start: 1.5em;
		list-style: decimal;
	}

	:deep(li) {
		margin: 0.35em 0;
		padding-inline-start: 0.15em;

		&::marker {
			font-family: var(--font-monospace);
			font-weight: 600;
			color: var(--c-primary);
		}
	}

	:deep(ul > li) {
		position: relative;

		&::before {
			content: "";
			position: absolute;
			inset-inline-start: -0.95em;
			top: 0.72em;
			width: 0.34em;
			height: 0.34em;
			border-radius: 50%;
			background-color: var(--c-primary);
		}
	}

	:deep(li > ul),
	:deep(li > ol) {
		margin: 0.25em 0;
	}

	:deep(.legal-cards) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 15.5rem), 1fr));
		gap: 0.75rem;
		margin: 1rem 0 1.1rem;
	}

	:deep(.legal-card) {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.9rem 1rem;
		border: 1px solid var(--c-border);
		border-radius: 0.8rem;
		background-color: var(--c-bg-2);
		font-size: 0.86rem;
		line-height: 1.75;
		color: var(--c-text-2);

		p {
			margin: 0;
			font-size: inherit;
			line-height: inherit;
			color: inherit;
		}
	}

	:deep(.legal-card-title) {
		display: flex;
		align-items: center;
		gap: 0.5em;
		font-family: var(--font-creative);
		font-size: 0.98rem;
		font-weight: 600;
		line-height: 1.5;
		color: var(--c-text);
	}

	:deep(.legal-card-icon) {
		display: inline-grid;
		flex-shrink: 0;
		place-items: center;
		width: 1.9em;
		height: 1.9em;
		border-radius: 0.55em;
		background-color: var(--c-primary-soft);
		font-size: 0.95em;
		color: var(--c-primary);
	}

	:deep(.legal-note) {
		display: flex;
		align-items: flex-start;
		gap: 0.65em;
		margin: 1rem 0 1.2rem;
		padding: 0.85em 1em;
		border: 1px solid var(--c-border);
		border-inline-start: 3px solid var(--c-primary);
		border-radius: 0.75em;
		background-color: var(--c-bg-2);
		font-size: 0.9rem;
		line-height: 1.8;
		color: var(--c-text-2);

		> .iconify {
			flex-shrink: 0;
			margin-top: 0.28em;
			font-size: 1.1em;
			color: var(--c-primary);
		}

		p {
			margin: 0;
			font-size: inherit;
			line-height: inherit;
			color: inherit;
		}
	}
}

.legal-foot {
	margin-top: 2.2rem;
	padding-top: 1.2rem;
	border-top: 1px dashed var(--c-border);
}

.legal-related {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	margin-bottom: 0.9rem;
}

.legal-related-link {
	display: inline-flex;
	align-items: center;
	gap: 0.4em;
	padding: 0.38em 0.85em;
	border: 1px solid var(--c-border);
	border-radius: 2em;
	background-color: var(--c-bg-2);
	font-size: 0.82rem;
	color: var(--c-text-2);
	transition: color 0.2s, border-color 0.2s, background-color 0.2s;

	&:hover {
		border-color: var(--c-primary);
		color: var(--c-primary);
	}

	&.active {
		border-color: transparent;
		background-color: var(--c-primary-soft);
		color: var(--c-primary);
	}
}

.legal-contact {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 0.8rem 1rem;
	padding: 1rem 1.1rem;
	border: 1px solid var(--c-border);
	border-radius: 0.9rem;
	background-color: var(--c-bg-2);
}

.legal-contact-text {
	flex: 1 1 15rem;
	min-width: 0;
}

.legal-contact-title {
	display: flex;
	align-items: center;
	gap: 0.4em;
	font-family: var(--font-creative);
	font-size: 0.95rem;
	font-weight: 600;
	color: var(--c-text);

	.iconify {
		color: var(--c-primary);
	}
}

.legal-contact-desc {
	margin-top: 0.25em;
	font-size: 0.82rem;
	line-height: 1.75;
	color: var(--c-text-2);
}

.legal-contact-mail {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.45em;
	padding: 0.55em 1.1em;
	border-radius: 2em;
	background-color: var(--c-primary);
	font-family: var(--font-monospace);
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--c-bg);
	transition: opacity 0.2s, transform 0.2s;

	&:hover {
		opacity: 0.9;
		transform: translateY(-1px);
	}
}

@media (max-width: $breakpoint-mobile) {
	.legal-hero {
		padding: 1.1rem 1rem;
		border-radius: 0.9rem;
	}

	.legal-title {
		font-size: 1.55rem;
	}

	.legal-facts {
		gap: 0.4rem;
	}

	.legal-fact {
		font-size: 0.74rem;
	}

	.legal-body {
		:deep(h2) {
			gap: 0.45em;
			margin-top: 1.9em;
			font-size: 1.15rem;
		}

		:deep(p),
		:deep(ul),
		:deep(ol) {
			font-size: 0.9rem;
		}
	}

	.legal-contact {
		flex-direction: column;
		align-items: stretch;
	}

	.legal-contact-mail {
		justify-content: center;
	}
}

@media (prefers-reduced-motion: reduce) {
	.legal-related-link,
	.legal-contact-mail {
		transition: none;
	}
}
</style>
