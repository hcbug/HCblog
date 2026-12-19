<script setup lang="ts">
import type { NavItem } from '~/types/nav'

const appConfig = useAppConfig()
const layoutStore = useLayoutStore()
const searchStore = useSearchStore()
const route = useRoute()
const router = useRouter()
const { sidebarCollapsed, collapseReady } = storeToRefs(layoutStore)

/** 「文章」子菜单第一项：随便打开一篇公开文章 */
const { data: randomPool } = await useAsyncData('posts:random-pool', () => getArticleIndexOptions(), { default: () => [] })
function openRandom() {
	const rows = randomPool.value.filter(item => !item.locked)
	if (!rows.length)
		return
	const pick = rows[Math.floor(Math.random() * rows.length)]
	if (pick)
		router.push(pick.path)
}

const { text } = useTextSelection()
const debouncedSelection = refDebounced(text)

/** 一级菜单展开状态（按 url 记录），命中二级项路由时自动展开 */
const expanded = reactive<Record<string, boolean>>({})

function isChildActive(url: string) {
	return route.path === url || route.path.startsWith(`${url}/`)
}

/** 首页或任一二菜单项激活时，一级「文章」保持高亮 */
function isSectionActive(item: NavItem) {
	return route.path === item.url || (item.children?.some(child => isChildActive(child.url)) ?? false)
}

function isExpanded(item: NavItem) {
	// 二级菜单默认展开，用户手动收起后按记录值
	return expanded[item.url] ?? true
}

function toggleExpanded(item: NavItem) {
	expanded[item.url] = !isExpanded(item)
}

watch(() => route.path, () => {
	for (const group of appConfig.nav) {
		for (const item of group.items) {
			if (item.children?.some(child => isChildActive(child.url)))
				expanded[item.url] = true
		}
	}
}, { immediate: true })
</script>

<template>
<BlogMask
	:show="layoutStore.state === 'sidebar'"
	class="mobile-only"
	@click="layoutStore.close()"
/>

<!-- 不能用 Transition 实现弹出收起动画，因为半宽屏状态始终显示；宽屏折叠由 CSS 过渡实现 -->
<aside
	id="blog-sidebar"
	:class="{
		'show': layoutStore.state === 'sidebar',
		'collapsed': sidebarCollapsed,
		'collapse-ready': collapseReady,
	}"
>
	<div class="sidebar-header-row">
		<BlogHeader class="sidebar-header" to="/" />

		<button
			class="sidebar-collapse"
			type="button"
			:aria-expanded="!sidebarCollapsed"
			aria-controls="blog-sidebar"
			:aria-label="sidebarCollapsed ? '展开侧栏' : '收起侧栏'"
			:title="sidebarCollapsed ? '展开侧栏' : '收起侧栏'"
			@click="layoutStore.toggleSidebarCollapsed()"
		>
			<Icon name="tabler:layout-sidebar-left-collapse" />
		</button>
	</div>

	<nav class="sidebar-nav scrollcheck-y">
		<div class="search-btn sidebar-nav-item gradient-card" @click="layoutStore.toggle('search')">
			<Icon name="tabler:search" />
			<span class="nav-text">{{ debouncedSelection || searchStore.word || '搜索' }}</span>
			<Key class="keycut" code="K" cmd prevent @press="layoutStore.toggle('search')" />
		</div>

		<template v-for="(group, groupIndex) in appConfig.nav" :key="groupIndex">
			<h3 v-if="group.title">
				{{ group.title }}
			</h3>

			<menu>
				<li v-for="(item, itemIndex) in group.items" :key="itemIndex">
					<template v-if="item.children?.length">
						<div
							class="sidebar-nav-item nav-parent"
							:class="{
								'is-active': isSectionActive(item),
								'is-open': isExpanded(item),
							}"
						>
							<UtilLink class="nav-parent-link" :to="item.url">
								<Icon :name="item.icon" />
								<span class="nav-text">{{ item.text }}</span>
							</UtilLink>

							<button
								class="nav-toggle"
								type="button"
								:aria-expanded="isExpanded(item)"
								:aria-controls="`nav-submenu-${groupIndex}-${itemIndex}`"
								:aria-label="isExpanded(item) ? `收起${item.text}菜单` : `展开${item.text}菜单`"
								@click="toggleExpanded(item)"
							>
								<Icon name="tabler:chevron-down" />
							</button>
						</div>

						<div
							:id="`nav-submenu-${groupIndex}-${itemIndex}`"
							class="nav-submenu"
							:class="{ 'is-open': isExpanded(item) }"
						>
							<menu class="nav-submenu-inner">
								<li v-if="item.children?.length">
									<button type="button" class="sidebar-nav-item nav-subitem nav-random" @click="openRandom">
										<Icon name="tabler:dice" />
										<span class="nav-text">随便看看</span>
									</button>
								</li>
								<li v-for="(child, childIndex) in item.children" :key="childIndex">
									<UtilLink :to="child.url" class="sidebar-nav-item nav-subitem">
										<Icon :name="child.icon" />
										<span class="nav-text">{{ child.text }}</span>
										<Icon v-if="isExtLink(child.url)" class="external-tip" name="tabler:arrow-up-right" />
									</UtilLink>
								</li>
							</menu>
						</div>
					</template>

					<UtilLink v-else :to="item.url" class="sidebar-nav-item">
						<Icon :name="item.icon" />
						<span class="nav-text">{{ item.text }}</span>
						<Icon v-if="isExtLink(item.url)" class="external-tip" name="tabler:arrow-up-right" />
					</UtilLink>
				</li>
			</menu>
		</template>
	</nav>

	<footer class="sidebar-footer">
		<BlogThemeToggle />
		<ZIconNavList :list="appConfig.footer.iconNav" />
	</footer>
</aside>

<!-- 收起后的左边缘展开按钮 -->
<Transition name="sidebar-expand">
	<button
		v-if="sidebarCollapsed"
		class="sidebar-expand"
		type="button"
		aria-controls="blog-sidebar"
		aria-expanded="false"
		aria-label="展开侧栏"
		title="展开侧栏"
		@click="layoutStore.toggleSidebarCollapsed()"
	>
		<Icon name="tabler:layout-sidebar-left-expand" />
	</button>
</Transition>
</template>

<style lang="scss" scoped>
#blog-sidebar {
	display: flex;
	flex-direction: column;
	color: var(--c-text-2);

	&:hover {
		color: currentcolor;
	}

	@media (max-width: $breakpoint-mobile) {
		position: fixed;
		inset-inline-start: 0;
		width: 320px;
		max-width: 100%;
		background-color: var(--ld-bg-blur);
		backdrop-filter: blur(0.5rem);
		color: currentcolor;
		transform: var(--transform-start-far);
		transition: transform 0.2s;
		z-index: var(--z-index-popover);

		&.show {
			box-shadow: var(--box-shadow-1), var(--box-shadow-3);
			transform: none;
		}
	}

	// 桌面 / 平板：静态侧栏可折叠，只过渡 flex-basis 与 opacity
	@media not (max-width: $breakpoint-mobile) {
		&.collapse-ready {
			transition: flex-basis 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1);
		}

		&.collapsed {
			flex-basis: 0;
			visibility: hidden; // 收起后不可聚焦
			overflow: hidden;
			opacity: 0;

			// 过渡结束后再隐藏，展开时立即可见
			transition: flex-basis 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s 0.28s;
			pointer-events: none;
		}
	}
}

.sidebar-header-row {
	display: flex;
	align-items: center;
	padding-inline-end: 0.5rem;

	> .sidebar-header {
		flex: 1;
		min-width: 0;
		margin-inline-end: 0;
	}
}

.sidebar-collapse {
	flex-shrink: 0;
	padding: 0.25rem;
	border-radius: 0.5rem;
	font-size: 1.1rem;
	color: var(--c-text-3);
	transition: color 0.2s, background-color 0.2s;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary);
		outline-offset: 2px;
	}

	@media (max-width: $breakpoint-mobile) {
		display: none;
	}
}

.sidebar-expand {
	display: grid;
	place-items: center;
	position: fixed;
	inset-inline-start: 0;
	top: 1rem; // 与页面顶部/标题齐平，不再垂直居中
	padding: 0.5rem 0.3rem;
	border: 1px solid var(--c-border);
	box-shadow: var(--box-shadow-1), var(--box-shadow-2);
	background-color: var(--ld-bg-blur);
	backdrop-filter: blur(0.5rem);
	font-size: 1.2rem;
	color: var(--c-text-2);
	transition: color 0.2s, background-color 0.2s;
	z-index: var(--z-index-popover);
	border-start-start-radius: 0;
	border-end-start-radius: 0;
	border-start-end-radius: 0.5rem;
	border-end-end-radius: 0.5rem;

	&:hover {
		background-color: var(--c-bg-a80);
		color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary);
		outline-offset: 2px;
	}

	@media (max-width: $breakpoint-mobile) {
		display: none;
	}
}

.sidebar-expand-enter-active,
.sidebar-expand-leave-active {
	transition: opacity 0.2s;
}

.sidebar-expand-enter-from,
.sidebar-expand-leave-to {
	opacity: 0;
}

.sidebar-nav {
	flex-grow: 1;
	padding: 0 5%;
	font-size: 0.9em;

	h3 {
		margin: 2em 0 1em 1em;
		font: inherit;
		color: var(--c-text-2);
	}

	li {
		margin: 0.5em 0;
	}
}

.sidebar-nav-item {
	display: flex;
	align-items: center;
	gap: 0.5em;
	padding: 0.5em 1em;
	border-radius: 0.5em;
	transition: all 0.2s;

	&:hover,
	&.router-link-active,
	&.is-active {
		background-color: var(--c-bg-soft);
		color: var(--c-text);
	}

	&.router-link-active::after {
		content: "⦁";
		width: 1em;
		text-align: center;
		color: var(--c-text-3);
	}

	> .iconify {
		font-size: 1.5em;
	}

	> .nav-text {
		flex-grow: 1;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	> .external-tip {
		opacity: 0.5;
		font-size: 1em;
	}

	// 「随便看看」是按钮，清掉原生按钮样式，和二级链接长得一样
	&.nav-random {
		width: 100%;
		border: 0;
		background: transparent;
		font: inherit;
		text-align: start;
		color: inherit;
		cursor: pointer;
	}

	// 带二级菜单的一级行：链接与展开箭头共占一行，整行共用 hover/active 底色
	&.nav-parent {
		gap: 0;
		padding: 0;

		> .nav-parent-link {
			display: flex;
			flex-grow: 1;
			align-items: center;
			gap: 0.5em;
			min-width: 0;
			padding: 0.5em 0 0.5em 1em;

			> .iconify {
				font-size: 1.5em;
			}

			> .nav-text {
				flex-grow: 1;
				overflow: hidden;
				white-space: nowrap;
				text-overflow: ellipsis;
			}
		}

		> .nav-toggle {
			display: grid;
			flex-shrink: 0;
			place-items: center;
			padding: 0.5em 0.9em 0.5em 0.4em;
			color: var(--c-text-3);
			transition: color 0.2s;

			&:hover {
				color: var(--c-primary);
			}

			&:focus-visible {
				border-radius: 0.5em;
				outline: 2px solid var(--c-primary);
				outline-offset: -2px;
			}

			> .iconify {
				font-size: 1.1em;
				transition: transform 0.25s ease;
			}
		}

		&.is-open > .nav-toggle > .iconify {
			transform: rotate(180deg);
		}
	}
}

// 二级菜单：grid-template-rows 0fr ↔ 1fr 实现平滑高度过渡，收起后不可聚焦
.nav-submenu {
	display: grid;
	grid-template-rows: 0fr;
	visibility: hidden;
	opacity: 0;
	transition:
		grid-template-rows 0.28s cubic-bezier(0.4, 0, 0.2, 1),
		opacity 0.2s ease,
		visibility 0s 0.28s;

	&.is-open {
		grid-template-rows: 1fr;
		visibility: visible;
		opacity: 1;
		transition:
			grid-template-rows 0.28s cubic-bezier(0.4, 0, 0.2, 1),
			opacity 0.24s ease 0.04s,
			visibility 0s;
	}

	> .nav-submenu-inner {
		overflow: hidden;
		min-height: 0;
	}

	li {
		margin: 0.25em 0;
	}
}

.nav-subitem {
	padding: 0.45em 1em 0.45em 2.8em;
	font-size: 0.92em;

	> .iconify {
		font-size: 1.35em;
	}
}

.search-btn {
	opacity: 0.5;
	margin: 1rem 0;
	outline: 2px solid var(--c-border);
	outline-offset: -2px;
	cursor: text;
	user-select: none;

	&:hover {
		opacity: 1;
		outline-color: transparent;
		background-color: transparent;
	}
}

.sidebar-footer {
	--gap: clamp(0.5rem, 3vh, 1rem);

	display: grid;
	gap: var(--gap);
	padding: var(--gap);
	font-size: 0.8em;
	text-align: center;
	color: var(--c-text-2);
}

@media (prefers-reduced-motion: reduce) {
	#blog-sidebar.collapse-ready,
	.sidebar-expand-enter-active,
	.sidebar-expand-leave-active,
	.nav-submenu,
	.nav-submenu.is-open,
	.sidebar-nav-item.nav-parent > .nav-toggle > .iconify {
		transition: none;
	}
}
</style>
