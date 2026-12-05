/**
 * 基于弹簧物理的滚动：歌词滚动不用 CSS 的 smooth，而是用二阶弹簧推进，
 * 换行时会有轻微的「拉伸—回弹」，比线性缓动更有生命感。
 *
 * 单位约定：位置为像素，速度为像素/秒；stiffness 越大越「硬」，
 * damping 越大越不容易回弹（临界阻尼附近最稳）。
 */

export interface SpringOptions {
	stiffness?: number
	damping?: number
}

export class Spring {
	stiffness: number
	damping: number
	value: number
	velocity = 0
	target: number

	constructor(value = 0, options: SpringOptions = {}) {
		this.value = value
		this.target = value
		this.stiffness = options.stiffness ?? 120
		this.damping = options.damping ?? 22
	}

	setTarget(target: number) {
		this.target = target
	}

	snap(value = this.target) {
		this.value = value
		this.target = value
		this.velocity = 0
	}

	/** 推进一步（dt 秒），返回是否有明显运动 */
	step(dt: number): boolean {
		const clamped = Math.min(Math.max(dt, 0), 1 / 20)
		const acceleration = this.stiffness * (this.target - this.value) - this.damping * this.velocity
		this.velocity += acceleration * clamped
		this.value += this.velocity * clamped
		if (Math.abs(this.target - this.value) < 0.35 && Math.abs(this.velocity) < 0.6) {
			this.value = this.target
			this.velocity = 0
			return false
		}
		return true
	}
}
