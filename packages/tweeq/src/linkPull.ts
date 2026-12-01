/**
 * A link pulled from a menu onto what something is to be, as After Effects' pick whip is: a line
 * from where it was pressed to the pointer, which lands on a row or a field that can be referred
 * to, or on whatever else a host has to point at.
 */

/** What a host has to point at that is not a row or a field here, as what is drawn is. */
export interface PullHost {
	/** What is at a place on screen that it could be, or null, and for the place once it has gone. */
	over(at: readonly [number, number] | null): string | null
	pick(found: string): void
}

export interface PullOptions {
	/** Whether it can refer to what is at `target`. */
	can(target: string): boolean
	link(target: string): void
	host?: PullHost
	/** What it is pulled from, from the middle of which the line goes, or else from where it was pressed. */
	from?: Element | null
	/** The color of the line, which is that of a reference. */
	color?: string
}

/**
 * The one of what `selector` finds on the page that is nearest to where `event` was: a menu opens
 * beside what it is of, so that is the one it was opened from, where the same thing is shown twice.
 */
export function nearestTo(selector: string, event: PointerEvent): Element | null {
	let nearest: Element | null = null
	let least = Infinity
	for (const element of document.querySelectorAll(selector)) {
		const box = element.getBoundingClientRect()
		if (box.width === 0 && box.height === 0) continue
		const [dx, dy] = [
			Math.max(box.left - event.clientX, 0, event.clientX - box.right),
			Math.max(box.top - event.clientY, 0, event.clientY - box.bottom),
		]
		const distance = Math.hypot(dx, dy)
		if (distance < least) [nearest, least] = [element, distance]
	}
	return nearest
}

/** How long the head of the arrow at the end of a link is, and when it is over what it would land on. */
const HEAD = 9
const HEAD_LANDING = 12

/**
 * The head of an arrow at the end of a line from one place to another, pointing the way the line
 * goes: its tip is where the pointer is. As the `points` of a polygon.
 */
export function arrowHead(x1: number, y1: number, x2: number, y2: number, lands = false): string {
	const length = Math.hypot(x2 - x1, y2 - y1)
	if (length < 1e-6) return ''
	const size = lands ? HEAD_LANDING : HEAD
	const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length]
	const [bx, by] = [x2 - ux * size, y2 - uy * size]
	const half = size * 0.4
	return `${x2},${y2} ${bx - uy * half},${by + ux * half} ${bx + uy * half},${by - ux * half}`
}

const SVG = 'http://www.w3.org/2000/svg'
const COLOR = 'var(--tq-color-info)'

/** The row or the field under a place on screen that can be referred to, and what it is the path of. */
function linkableAt(x: number, y: number, can: (target: string) => boolean): { element: Element; path: string } | null {
	const under = document.elementFromPoint(x, y)
	// Anything on the page can say that it is a row to refer to, as a card on a canvas does.
	const said = under?.closest('[data-link-row]')
	const saidRow = said?.getAttribute('data-link-row')
	if (said && saidRow != null) return can(saidRow) ? { element: said, path: saidRow } : null
	const row = under?.closest('.TqParameterTreeItem')
	const rowPath = row?.querySelector('.row .row-path')?.getAttribute('data-path')
	const field = under?.closest('.value[data-path]')
	const fieldPath = field?.getAttribute('data-path')
	if (field && fieldPath != null && fieldPath !== rowPath && can(fieldPath)) return { element: field, path: fieldPath }
	if (!row || rowPath == null || !can(rowPath)) return null
	return { element: row.querySelector(`.value[data-path="${CSS.escape(rowPath)}"]`) ?? row, path: rowPath }
}

/** Start pulling, from where `event` pressed, until it is let go of or ESC is pressed. */
export function pullLink(event: PointerEvent, { can, link, host, from, color = COLOR }: PullOptions): void {
	const box = from?.getBoundingClientRect()
	const [x1, y1] = box ? [box.left + box.width / 2, box.top + box.height / 2] : [event.clientX, event.clientY]
	const svg = document.createElementNS(SVG, 'svg')
	svg.setAttribute('style', 'position:fixed;inset:0;z-index:1000;width:100%;height:100%;pointer-events:none')
	const line = document.createElementNS(SVG, 'line')
	line.setAttribute('stroke', color)
	line.setAttribute('stroke-width', '1.5')
	const end = document.createElementNS(SVG, 'polygon')
	end.setAttribute('fill', color)
	svg.append(line, end)
	document.body.append(svg)
	document.body.classList.add('glisp-linking')

	let marked: Element | null = null
	const mark = (element: Element | null): void => {
		marked?.classList.remove('link-target')
		marked = element
		marked?.classList.add('link-target')
	}
	let landed: { path: string } | { found: string } | null = null
	let lastAt: readonly [number, number] = [x1, y1]

	const onMove = (move: PointerEvent): void => {
		lastAt = [move.clientX, move.clientY]
		const linkable = linkableAt(move.clientX, move.clientY, can)
		mark(linkable?.element ?? null)
		// A row or a field here is referred to as it is, before anything the host has.
		const found = linkable === null ? (host?.over(lastAt) ?? null) : (host?.over(null), null)
		landed = linkable !== null ? { path: linkable.path } : found !== null ? { found } : null
		for (const [name, value] of [['x1', x1], ['y1', y1], ['x2', move.clientX], ['y2', move.clientY]] as const) {
			line.setAttribute(name, String(value))
		}
		end.setAttribute('points', arrowHead(x1, y1, move.clientX, move.clientY, landed !== null))
	}
	const finish = (): void => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('keydown', onKey)
		host?.over(null)
		mark(null)
		document.body.classList.remove('glisp-linking')
		svg.remove()
	}
	const onUp = (): void => {
		const to = landed
		finish()
		// Let go of where there is nothing for it to be, it comes to nothing.
		if (to === null) return
		if ('path' in to) link(to.path)
		else host?.pick(to.found)
	}
	const onKey = (key: KeyboardEvent): void => {
		if (key.key === 'Escape') finish()
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('keydown', onKey)
}
