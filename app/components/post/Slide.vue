<script setup lang="ts">
import type { ArticleProps } from '~/types/article'
import Autoplay from 'embla-carousel-autoplay'
import emblaCarouselVue from 'embla-carousel-vue'
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures'

defineProps<{ list: ArticleProps[] }>()

const appConfig = useAppConfig()
const compConf = computed(() => appConfig.component.slide)

// @keep-sorted
const [carouselEl, carouselApi] = emblaCarouselVue({
	containScroll: false,
	loop: true,
	skipSnaps: true,
}, [
	Autoplay({ stopOnInteraction: false, stopOnMouseEnter: true }),
	WheelGesturesPlugin(),
])

// 鼠标横向滚动 / Shift + 纵向滚轮事件
useEventListener(carouselEl, 'wheel', (e) => {
	const delta = e.deltaX + (e.shiftKey ? e.deltaY : 0)
	if (Math.abs(delta) < 80)
		return
	delta > 0 ? carouselApi.value?.scrollNext() : carouselApi.value?.scrollPrev()
}, { passive: true })
</script>

<template>
<div class="z-slide">
	<div class="z-slide-header">
		<span class="title text-creative">精选文章</span>
		<div class="at-slide-hover">
			<Icon name="tabler:mouse" />
			按住 Shift 横向滚动
		</div>
	</div>

	<div ref="carouselEl" class="z-slide-body" dir="ltr">
		<div class="slide-list">
			<UtilLink
				v-for="(article, index) in list"
				:key="index"
				class="slide-item"
				:aria-label="article.title"
				:to="article.path"
			>
				<NuxtImg class="cover" :src="article.image" :alt="compConf.showTitle ? '' : article.title" />

				<div v-if="compConf.showTitle" class="stable-info text-creative">
					{{ article.title }}
				</div>

				<div class="hover-info">
					<div class="title text-creative">
						{{ article.title }}
					</div>
					<UtilDate v-if="article.date" class="desc" :date="article.date" />
				</div>
			</UtilLink>
		</div>

		<ZButton
			class="carousel-action prev at-slide-hover"
			aria-label="上一页"
			icon="tabler:chevron-left"
			tabindex="-1"
			@click="carouselApi?.scrollPrev()"
		/>

		<ZButton
			class="carousel-action next at-slide-hover"
			aria-label="下一页"
			icon="tabler:chevron-right"
			tabindex="-1"
			@click="carouselApi?.scrollNext()"
		/>
	</div>
</div>
</template>

<style lang="scss" scoped>
.z-slide {
	margin: 1rem;

	.at-slide-hover {
		opacity: 0;
		transition: opacity 0.2s;
	}

	&:hover .at-slide-hover,
	&:focus-within .at-slide-hover {
		opacity: 1;
	}
}

.z-slide-header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 2rem;
	height: 3rem;
	margin-bottom: -0.2rem;
	mask-image: linear-gradient(#FFF, transparent);
	color: var(--c-text-3);

	>.title {
		font-size: 3rem;
		font-weight: bold;
		line-height: 1;
	}
}

.z-slide-body {
	--fadeout-width: 1.5rem;

	position: relative;
	overflow: hidden;
	padding: 2px 0;
	mask-image: linear-gradient(to var(--end), transparent, #FFF var(--fadeout-width), #FFF calc(100% - var(--fadeout-width)), transparent);
	cursor: grab;
	user-select: none;

	.slide-list {
		display: flex;
		scroll-snap-type: x mandatory;
	}
}

.carousel-action {
	position: absolute;
	top: 50%;
	padding: 0.5em 0.2em;
	font-size: 1.5em;
	transform: translateY(-50%);
	transition: all 0.2s;

	&.prev { inset-inline-start: 1rem; }
	&.next { inset-inline-end: 1rem; }
}

.slide-item {
	contain: paint;
	flex-shrink: 0;
	position: relative;
	width: max(12rem, 28%);
	max-width: 80%;
	aspect-ratio: 1.77;
	margin: 0 min(0.5em, 1%);
	border-radius: 0.7rem;
	scroll-snap-align: center;
	scroll-snap-stop: always;
	isolation: isolate;

	// Firefox 图片 alt 为空时 fallback 失效
	@supports (-moz-force-broken-image-icon: 1) {
		background-color: var(--c-border);
	}

	> .cover {
		display: block;
		width: 100%;
		height: 100%;
		transition: transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
		object-fit: cover;
	}

	>.stable-info, > .hover-info {
		position: absolute;
		text-align: center;
		color: white;
		transition: opacity 0.25s ease;
	}

	> .stable-info {
		overflow: hidden;
		bottom: 0;
		width: 100%;
		padding: 0.55em 0.7em;
		border-radius: 0 0 0.7rem 0.7rem;
		background-image: linear-gradient(transparent, rgb(0 0 0 / 22%), rgb(0 0 0 / 55%));
		white-space: nowrap;
		text-overflow: ellipsis;
		text-shadow: var(--text-shadow-black);
	}

	// 毛玻璃信息层：整张卡片盖一层半透明玻璃，模糊背后的封面，只让封面色彩透出来
	> .hover-info {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.32em;
		overflow: hidden;
		opacity: 0;
		inset: 0;
		padding: 0.9em 1em;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 22%);
		background:
			radial-gradient(circle at 18% 12%, rgb(255 255 255 / 26%), transparent 55%),
			linear-gradient(135deg, rgb(255 255 255 / 14%), rgb(10 14 24 / 48%));
		backdrop-filter: blur(1.1rem) saturate(1.35);
		text-shadow: 0 1px 0.4rem rgb(0 0 0 / 55%);
		transform: translateY(0.35rem) scale(0.985);
		transition:
			opacity 0.26s ease,
			transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);

		> .title {
			display: -webkit-box;
			flex-shrink: 0;
			overflow: hidden;
			max-width: 100%;
			font-size: 1.08em;
			font-weight: 600;
			-webkit-line-clamp: 2;
			line-height: 1.32;
			text-wrap: balance;
			-webkit-box-orient: vertical;
		}

		> .desc {
			flex-shrink: 0;
			opacity: 0.78;
			font-size: 0.68em;
			letter-spacing: 0.02em;
			line-height: 1.3;
		}
	}

	&:hover, &:focus-within {
		>.stable-info {
			opacity: 0;
		}

		> .hover-info {
			opacity: 1;
			transform: none;
		}

		// 悬停轻微推近封面，玻璃层透出模糊后的封面色彩
		> .cover {
			transform: scale(1.05);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		> .cover,
		> .hover-info {
			transition: opacity 0.2s ease;
		}

		> .hover-info {
			transform: none;
		}
	}
}
</style>
