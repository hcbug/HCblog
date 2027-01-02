<script setup lang="ts">
withDefaults(defineProps<{
	/** 页面标题 */
	title: string
	/** 最近更新日期（YYYY-MM-DD） */
	updated: string
}>(), {})
</script>

<template>
<article class="article legal-page">
	<header class="legal-head">
		<h1 class="legal-title">
			{{ title }}
		</h1>
		<p class="legal-updated">
			最后更新：{{ updated }}
		</p>
	</header>

	<div class="legal-body">
		<slot />
	</div>
</article>
</template>

<style lang="scss" scoped>
.legal-page {
	margin: 1rem;
}

.legal-head {
	margin: 0.25rem 0 0.75rem;
	padding: 0 0.25rem;
}

.legal-title {
	font-family: var(--font-creative);
	font-size: clamp(1.6rem, 4vw, 2rem);
	font-weight: 600;
	letter-spacing: 0.01em;
	line-height: 1.35;
	text-wrap: balance;
	color: var(--c-text);
}

.legal-updated {
	margin-top: 0.45rem;
	font-size: 0.82rem;
	color: var(--c-text-3);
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
}

@media (max-width: $breakpoint-mobile) {
	.legal-title {
		font-size: 1.55rem;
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
}

@media (prefers-reduced-motion: reduce) {
	.legal-body :deep(a) {
		transition: none;
	}
}
</style>
