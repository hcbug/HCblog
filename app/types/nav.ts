export interface NavItem {
	icon: string
	text: string
	url: string
	external?: boolean
	/** 二级菜单项：一级行展开后缩进显示 */
	children?: NavItem[]
}

export type Nav = {
	title: string
	items: NavItem[]
}[]
