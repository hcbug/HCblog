import type { Toc, TocLink } from '@nuxt/content'
import type { MaybeComputedElementRef } from '@vueuse/core'

interface TocList {
	id: string
	offsetTop: number
}

export function useToc(toc: MaybeRefOrGetter<Toc | undefined>, scrollableEl?: MaybeComputedElementRef) {
	const { height: bodyHeight } = useElementSize(document?.body)

	function flattenToc(tocTree: TocLink[], tocList: TocList[] = []) {
		// SSR 阶段没有 DOM，无法测量标题位置，返回空列表
		if (!document)
			return tocList
		tocTree.forEach((item) => {
			const headingEl = document.getElementById(item.id)
			if (headingEl)
				tocList.push({ id: item.id, offsetTop: headingEl.offsetTop })
			if (item.children)
				flattenToc(item.children, tocList)
		})
		return tocList
	}

	const tocOffsets = computedWithControl(
		refDebounced(bodyHeight),
		() => flattenToc(toValue(toc)?.links || []).reverse(),
	)

	const { y: windowScrollY } = useWindowScroll()

	function getActiveHeading() {
		if (!document)
			return
		const scrollMargin = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('scroll-margin-top'))
		const scrollPosition = windowScrollY.value + (scrollMargin || 64)
		// 为兼容性不使用 findLast，而是使用倒序的 tocOffsets
		return tocOffsets.value.find(item => item.offsetTop <= scrollPosition)?.id
	}

	const activeHeadingId = computedWithControl(
		refThrottled(windowScrollY, undefined, true),
		() => document && getActiveHeading(),
	)

	function scrollToActiveTocItem() {
		const el = unrefElement(scrollableEl)
		const active = el?.querySelector<HTMLLinkElement>(`a[href="#${activeHeadingId.value}"]`)

		if (el && active) {
			el.scrollTo({
				top: active.offsetTop - el.clientHeight / 4,
				behavior: 'smooth',
			})
		}
	}

	watch(activeHeadingId, scrollToActiveTocItem)

	return {
		tocOffsets,
		activeHeadingId,
	}
}
