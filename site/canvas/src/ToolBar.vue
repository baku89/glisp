<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import type { IconSequence } from 'bndr-js'
import { Icon } from 'tweeq/Icon'
import { Popover } from 'tweeq/Popover'
import { vTooltip } from 'tweeq/Tooltip'
import { useAppConfigStore } from 'tweeq/stores/appConfig'
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowReactive, shallowRef, useTemplateRef, watch } from 'vue'

import FloatPanel from './FloatPanel.vue'
import { isUpright, type PanelBox, placeAt } from './panelLayout'
import { PANEL_DOCK } from './usePanelLayout'

import {
	type Arrangement,
	type Bar,
	barPanel,
	barPlaceAt,
	distanceFrom,
	type Drop,
	dropAmong,
	foldered,
	isDivider,
	MAIN_BAR,
	mergedBars,
	movedInFolder,
	placed,
	separated,
	shownInFolder,
	shownInRows,
	shownOf,
	type Slot,
	shownWithin,
	toolsOf,
	unstowed,
	withDivider,
	without,
} from './toolbar'

interface Tool {
	readonly name: string
	readonly icon: string
	readonly tooltip: { readonly content: string; readonly shortcut?: IconSequence | undefined }
	/** It is turned on and off rather than taken up, and this is which it is now. */
	readonly on?: boolean
}

const props = defineProps<{
	tools: readonly Tool[]
	active: string
	arrangement: Arrangement
}>()

const emit = defineEmits<{
	select: [name: string]
	/** What is turned on and off was pressed. */
	toggle: [name: string]
	'update:arrangement': [arrangement: Arrangement]
}>()

/** A press does nothing but press, until it has gone this far. */
const DRAG_FROM = 4
/** What is around the tools of a bar, on both sides together. */
const AROUND = 12
/** How near a bar what is being held has to come, to mean that bar. */
const NEAR_BAR = 12
/** A tool and the gap to the next, as `.tool` and `.sortable` have them. */
const PITCH = 34

/** Where the bars are, which is where the panels are, as each is one. */
const dock = inject(PANEL_DOCK)!
const boxOf = (bar: Bar): PanelBox | undefined => dock.boxes.value.get(barPanel(bar.id))
/** The wall it is on, if it is on one. */
const wallOf = (bar: Bar): Bar['wall'] => {
	const box = boxOf(bar)
	return box === undefined || box.inset > 0 ? null : box.side
}

// Each bar is a panel like any other, and its tools go across as far as it is wide.
const widths = shallowReactive(new Map<string, number>())
/**
 * How much of a bar's tools there is room to see: less than how wide they are laid out, where the
 * panel is held to less than it is said to be, as it is between others along the top or the bottom.
 */
function measure(tools: HTMLElement): void {
	const id = tools.dataset.bar
	const panel = tools.closest<HTMLElement>('[data-panel]')
	const body = tools.closest<HTMLElement>('.body')
	if (id === undefined || panel === null || body === null) return
	widths.set(id, tools.clientWidth - Math.max(0, body.offsetWidth - panel.clientWidth))
}
const sized = new ResizeObserver(entries => {
	for (const { target } of entries) {
		const tools = (target as HTMLElement).matches('[data-bar]') ? (target as HTMLElement) : (target as HTMLElement).querySelector<HTMLElement>('[data-bar]')
		if (tools !== null) measure(tools)
	}
})
onBeforeUnmount(() => sized.disconnect())
const observe = (element: unknown): void => {
	if (!(element instanceof HTMLElement)) return
	sized.observe(element)
	// The panel it is in as well, which can be narrower than what is laid out in it.
	const panel = element.closest<HTMLElement>('[data-panel]')
	if (panel !== null) sized.observe(panel)
}


/**
 * The tools as they are arranged, with none put behind the dots: what is behind them is whatever
 * there is no room for, which is the last of what is on a bar.
 */
const arranged = computed(() => unstowed(props.arrangement))

/** How wide a bar is at first: no more than a dozen of its tools in a line. */
const widthAtFirst = (bar: Bar): number => Math.max(1, Math.min(bar.slots.length, 12)) * PITCH + AROUND + BESIDE
/** What it is taken by, beside its tools, and the line around it all. */
const BESIDE = 18
/** No narrower than one tool across, whole, with what is around it and the line around that. */
const MIN_BAR = 32 + AROUND + 2
/** What else a bar that stands up has along it than its tools: what it is taken by, and what is around them. */
const ALONG = 32

/** How long a line between tools is along its bar, with the gap to the next, as `.divider` has it. */
const DIVIDER_PITCH = 11
const lengthOf = (slot: Slot): number => (isDivider(slot) ? DIVIDER_PITCH : PITCH)

/** How much room a bar has for its places: across it, or down it where it stands up. */
function roomOf(bar: Bar): number {
	const width = widths.get(bar.id)
	if (width === undefined) return Infinity
	if (!isStanding(bar)) return width + 2
	const most = boxOf(bar)?.most
	return most === undefined ? Infinity : Math.max(PITCH, most - ALONG + 2)
}
/**
 * How many lines of tools each bar has, where it lies across: as many as it was pulled out to, by
 * the edge that makes it taller, as it is always as tall as its lines come to.
 */
const lines = useAppConfigStore().ref<Record<string, number>>('glisp.canvas.toolbar.lines', {})
const linesOf = (bar: Bar): number => Math.max(1, lines.value[bar.id] ?? 1)
/** What a bar that lies across has above and below its tools, with the line around it. */
const ABOVE_AND_BELOW = 14
function setLines(bar: Bar, height: number): void {
	// One above another, how tall it is says nothing of lines: there is the one, down it.
	if (isStanding(bar)) return
	const asked = Math.max(1, Math.round((height - ABOVE_AND_BELOW + 2) / PITCH))
	// No more than would take them all at one to a line.
	const next = Math.min(asked, Math.max(1, bar.slots.length))
	if (next !== linesOf(bar)) lines.value = { ...lines.value, [bar.id]: next }
}
const countOn = (bar: Bar): number =>
	isStanding(bar)
		? shownWithin(bar.slots.map(lengthOf), roomOf(bar), PITCH)
		: shownInRows(bar.slots.map(lengthOf), roomOf(bar), linesOf(bar), PITCH)
/** The places of a bar that show, and the rest, which there is no room for and are behind its dots. */
const shownOn = (bar: Bar): readonly Slot[] => bar.slots.slice(0, countOn(bar))
/** A line between tools means nothing behind the dots, where they are not in a line. */
const behindOn = (bar: Bar): readonly Slot[] => bar.slots.slice(countOn(bar)).filter(slot => !isDivider(slot))

/** Closing a bar that is not the first puts its tools back on the first, after what is there. */
function closeBar(bar: Bar): void {
	const main = arranged.value.bars.find(({ id }) => id === MAIN_BAR)
	emit('update:arrangement', mergedBars(arranged.value, bar.id, MAIN_BAR, main?.slots.length ?? 0))
}

/** As wide as all its tools in a line are, and no wider: or as wide as the window has room for, if that is less. */
function fitWidth(bar: Bar): void {
	const box = boxOf(bar)
	if (box === undefined || $root.value === null) return
	// On a wall at the side it stands up, one tool across, or is as wide as what it is joined to there.
	if (isUpright(box.side) && box.inset === 0) return
	// On several lines, as wide as the longest of them would be with the tools shared out evenly.
	const all = bar.slots.reduce((sum, slot) => sum + lengthOf(slot), 0)
	const tools = Math.max(PITCH, Math.ceil(all / linesOf(bar) / PITCH) * PITCH) - 2
	const most = stage().clientWidth - ROOM_BESIDE
	// Only itself, as along the top or the bottom each of those joined is as long as it is.
	dock.setOwnWidth(barPanel(bar.id), Math.max(MIN_BAR, Math.min(tools + AROUND + BESIDE, most)))
}
/** How much of the window across is left clear of a bar that is as wide as it can be. */
const ROOM_BESIDE = 48

/** Which bars are kept as wide as their tools, however many those come to be: each is, until it is said not to be. */
const fitted = useAppConfigStore().ref<Record<string, boolean>>('glisp.canvas.toolbar.fitted', {})
const isFitted = (bar: Bar): boolean => fitted.value[bar.id] ?? true
function setFitted(bar: Bar, fit: boolean): void {
	fitted.value = { ...fitted.value, [bar.id]: fit }
	if (fit) fitWidth(bar)
}
// As its tools come and go, as it comes onto a wall or off of one, and once it is there to be measured.
watch(
	() =>
		arranged.value.bars
			.map(bar => {
				const box = boxOf(bar)
				return `${bar.id}:${bar.slots.map(lengthOf).join()}:${box?.side}:${(box?.inset ?? 0) > 0}:${linesOf(bar)}`
			})
			.join('|'),
	() => void nextTick(() => arranged.value.bars.forEach(bar => isFitted(bar) && fitWidth(bar))),
	{ immediate: true }
)

const menuOf = (bar: Bar) => [
	// It is last on the bar at first, and is put where it is wanted as a tool is: taken off the bar, it is gone.
	{ label: 'Add Divider', icon: 'mdi:minus', perform: () => emit('update:arrangement', withDivider(arranged.value, bar.id)) },
	{ label: 'Fit Width to Tools', icon: isFitted(bar) ? 'mdi:check' : '', perform: () => setFitted(bar, !isFitted(bar)) },
]

const $root = useTemplateRef<HTMLElement>('$root')
/** The dots of each bar that has some, which what there is no room for comes out of. */
const dots = shallowReactive(new Map<string, HTMLElement>())
const setDots = (id: string, element: unknown): void => {
	if (element instanceof HTMLElement) dots.set(id, element)
	else dots.delete(id)
}

const byName = computed(() => new Map(props.tools.map(tool => [tool.name, tool])))
/** The bar whose dots are open, showing what there is no room for on it. */
const behindOpen = ref<string | null>(null)
/** The folder whose tools are showing, by one of them, and what they come out of. */
const flyout = shallowRef<{ readonly of: string; readonly from: HTMLElement } | null>(null)
/** The tools of the folder that is showing, as they are now, which is none once it is no folder. */
const flyoutTools = computed((): readonly string[] => {
	const of = flyout.value?.of
	if (of === undefined) return []
	const slot = arranged.value.bars.flatMap(({ slots }) => slots).find(slot => typeof slot !== 'string' && slot.tools.includes(of))
	return slot === undefined ? [] : toolsOf(slot)
})
watch(flyoutTools, tools => {
	if (tools.length === 0) flyout.value = null
})
const $flyout = useTemplateRef<HTMLElement>('$flyout')

/** In use, or turned on. */
const isOn = (name: string): boolean => name === props.active || byName.value.get(name)?.on === true
/** A tool is taken up, and what is turned on and off is. */
function use(name: string): void {
	if (byName.value.get(name)?.on === undefined) emit('select', name)
	else emit('toggle', name)
}

const barElement = (id: string): HTMLElement | null =>
	$root.value?.parentElement?.querySelector<HTMLElement>(`[data-bar="${id}"]`) ?? null

const stage = (): HTMLElement => $root.value!.parentElement!

const cellsOf = (id: string): HTMLElement[] => [
	...(barElement(id)?.querySelectorAll<HTMLElement>('[data-slot]') ?? []),
]

/** What letting go of what is being held would do. */
type Target =
	/** Among the others of the folder that is showing, which it is one of: it is already where it goes. */
	| { readonly kind: 'folder' }
	| { readonly kind: 'bar'; readonly bar: string; readonly drop: Drop }
	| { readonly kind: 'off' }

/** What is being held, with what it would do, for showing that. */
const heldTool = shallowRef<{
	readonly slot: Slot
	readonly x: number
	readonly y: number
	readonly target: Target
} | null>(null)

/** Where a tool would go, between two others. */
const caret = computed(() => {
	const held = heldTool.value
	if (held?.target.kind !== 'bar' || held.target.drop.kind !== 'at') return null
	const bar = arranged.value.bars.find(({ id }) => held.target.kind === 'bar' && id === held.target.bar)
	if (bar === undefined) return null
	const cells = cellsOf(bar.id)
	const origin = stage().getBoundingClientRect()
	const { index } = held.target.drop
	const standing = isStanding(bar)
	const before = cells[index]?.getBoundingClientRect()
	const after = cells[index - 1]?.getBoundingClientRect()
	const cell = before ?? after
	if (cell === undefined) return null
	const onAfter = before === undefined
	return standing
		? {
				left: cell.left - origin.left,
				top: (onAfter ? cell.bottom + 1 : cell.top - 1) - origin.top - 1,
				width: cell.width,
				height: 2,
			}
		: {
				left: (onAfter ? cell.right + 1 : cell.left - 1) - origin.left - 1,
				top: cell.top - origin.top,
				width: 2,
				height: cell.height,
			}
})

/** One above another, as it is no wider than one of them. */
const isStanding = (bar: Bar): boolean => (widths.get(bar.id) ?? Infinity) < PITCH * 2 - 2

function targetAt(x: number, y: number, slot: Slot): Target {
	// One of the folder that is showing, over it, is being put in order among the rest.
	const folder = $flyout.value
	if (folder !== null && typeof slot === 'string' && flyoutTools.value.includes(slot) && distanceFrom(x, y, folder.getBoundingClientRect()) === 0) {
		const cells = [...folder.querySelectorAll<HTMLElement>('[data-fly]')]
		const over = cells.findIndex(cell => distanceFrom(x, y, cell.getBoundingClientRect()) === 0)
		// It goes where the one it is over is, as it comes over it, and the rest make room.
		if (over >= 0 && flyoutTools.value[over] !== slot) emit('update:arrangement', movedInFolder(arranged.value, slot, over))
		return { kind: 'folder' }
	}
	for (const bar of [...arranged.value.bars].reverse()) {
		const element = barElement(bar.id)
		if (element === null) continue
		if (distanceFrom(x, y, element.getBoundingClientRect()) >= NEAR_BAR) continue
		const boxes = cellsOf(bar.id).map(cell => cell.getBoundingClientRect())
		const drop = dropAmong(boxes, x, y, isStanding(bar))
		// A place does not go into itself.
		const onto = shownOn(bar)[drop.index]
		// Nor a line between tools into anything, or anything into one: it goes beside, the side it is nearer.
		if (drop.kind === 'into' && onto !== undefined && (isDivider(slot) || isDivider(onto))) {
			const box = boxes[drop.index]!
			const after = isStanding(bar) ? y > (box.top + box.bottom) / 2 : x > (box.left + box.right) / 2
			return { kind: 'bar', bar: bar.id, drop: { kind: 'at', index: after ? drop.index + 1 : drop.index } }
		}
		if (drop.kind === 'into' && toolsOf(onto!).some(name => toolsOf(slot).includes(name))) {
			return { kind: 'bar', bar: bar.id, drop: { kind: 'at', index: drop.index } }
		}
		return { kind: 'bar', bar: bar.id, drop }
	}
	return { kind: 'off' }
}

/** Follows the pointer from a press, as a drag once it has gone far enough. */
function follow(
	event: PointerEvent,
	handlers: {
		readonly begin: () => void
		readonly move: (move: PointerEvent) => void
		readonly end: (done: boolean) => void
		readonly press?: () => void
	}
): void {
	if (event.button !== 0) return
	const { clientX, clientY, pointerId } = event
	let moved = false
	const onMove = (move: PointerEvent) => {
		if (move.pointerId !== pointerId) return
		if (!moved) {
			if (Math.hypot(move.clientX - clientX, move.clientY - clientY) < DRAG_FROM) return
			moved = true
			stage().setPointerCapture(pointerId)
			handlers.begin()
		}
		handlers.move(move)
	}
	const finish = (done: boolean) => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onCancel)
		if (!moved) return
		handlers.end(done)
		// A click comes after this, on what was only being held.
		const swallow = (click: Event) => click.stopImmediatePropagation()
		window.addEventListener('click', swallow, { capture: true, once: true })
		setTimeout(() => window.removeEventListener('click', swallow, { capture: true }))
	}
	const onUp = (up: PointerEvent) => {
		if (up.pointerId === pointerId) finish(true)
	}
	const onCancel = (cancel: PointerEvent) => {
		if (cancel.pointerId === pointerId) finish(false)
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onCancel)
}

/** How long a press on a folder is held before it opens, for what is in it to be put in order or taken out. */
const LONG_PRESS = 350
/** A press was held until its folder opened, so the click that ends it is not one. */
let heldOpen = false
/** The tool of a folder that the pointer is over, while one is being chosen by a drag from the folder. */
const chosen = ref<string | null>(null)

function pressSlot(event: PointerEvent, slot: Slot): void {
	const from = event.currentTarget as HTMLElement
	heldOpen = false
	// Held where it is, a folder opens: moved first, it is dragged as one, and let go of, it is a click.
	let timer: ReturnType<typeof setTimeout> | undefined =
		typeof slot === 'string' || event.button !== 0 || from.dataset.slot === undefined
			? undefined
			: setTimeout(() => {
					timer = undefined
					heldOpen = true
					flyout.value = { of: slot.tools[0]!, from }
				}, LONG_PRESS)
	const still = (): void => {
		clearTimeout(timer)
		timer = undefined
	}
	window.addEventListener('pointerup', still, { once: true })
	window.addEventListener('pointercancel', still, { once: true })
	// Dragged at once from a folder on a bar, without being held first, its tools come out to choose from.
	let choosing = false
	follow(event, {
		begin() {
			choosing = timer !== undefined && typeof slot !== 'string'
			still()
			if (choosing && typeof slot !== 'string') {
				flyout.value = { of: slot.tools[0]!, from }
				return
			}
			behindOpen.value = null
			// What is taken out of the folder that is showing leaves it showing, to be put back in order.
			if (!(typeof slot === 'string' && flyoutTools.value.includes(slot))) flyout.value = null
		},
		move({ clientX: x, clientY: y }) {
			if (choosing) {
				const cells = [...($flyout.value?.querySelectorAll<HTMLElement>('[data-fly]') ?? [])]
				const over = cells.findIndex(cell => distanceFrom(x, y, cell.getBoundingClientRect()) === 0)
				chosen.value = flyoutTools.value[over] ?? null
				return
			}
			heldTool.value = { slot, x, y, target: targetAt(x, y, slot) }
		},
		end(done) {
			if (choosing) {
				// Let go of on one of them, that is the one: anywhere else, none is.
				const name = chosen.value
				chosen.value = null
				if (done && name !== null) pick(name)
				else flyout.value = null
				return
			}
			const held = heldTool.value
			heldTool.value = null
			if (done && held !== null && held.target.kind !== 'folder') {
				flyout.value = null
				letGo(held)
			}
		},
	})
}

function letGo({ slot, x, y, target }: NonNullable<typeof heldTool.value>): void {
	const all = arranged.value
	if (target.kind === 'bar') {
		const bar = all.bars.find(({ id }) => id === target.bar)!
		emit(
			'update:arrangement',
			target.drop.kind === 'at'
				? placed(all, slot, bar.id, target.drop.index)
				: foldered(all, slot, toolsOf(bar.slots[target.drop.index]!)[0]!)
		)
	} else if (target.kind === 'off' && isDivider(slot)) {
		emit('update:arrangement', without(all, slot))
	} else if (target.kind === 'off') {
		const origin = stage().getBoundingClientRect()
		const place = barPlaceAt(
			x - origin.left,
			y - origin.top,
			{ width: PITCH + GRIP_WIDTH, height: PITCH + 12 },
			{ width: origin.width, height: origin.height }
		)
		const before = new Set(all.bars.map(({ id }) => id))
		emit('update:arrangement', separated(all, slot, place))
		// It goes where it was let go of, as a panel of its own, once there is one.
		void nextTick(() => {
			const added = arranged.value.bars.find(({ id }) => !before.has(id))
			if (added === undefined) return
			const size = { width: PITCH + GRIP_WIDTH, height: PITCH + 12 }
			const at = placeAt(x - origin.left - size.width / 2, y - origin.top - size.height / 2, size, {
				width: origin.width,
				height: origin.height,
			})
			dock.place(barPanel(added.id), at)
		})
	}
}

/** What is around a tool in a bar of its own, more or less, for what is about to be one. */
const GRIP_WIDTH = 28

/** A tool goes into use, and the folder it is in opens, if it is already what is in use. */
function clickSlot(event: MouseEvent, slot: Slot): void {
	// What a held press opened is open, and that is all the press was.
	if (heldOpen) {
		heldOpen = false
		return
	}
	const shown = shownOf(slot, props.active)
	if (typeof slot !== 'string' && shown === props.active) {
		openFlyout(event.currentTarget as HTMLElement, slot)
		return
	}
	use(shown)
	behindOpen.value = null
}

function openFlyout(from: HTMLElement, slot: Slot): void {
	const open = flyout.value
	flyout.value = open?.from === from ? null : { of: toolsOf(slot)[0]!, from }
}

function pick(name: string): void {
	use(name)
	emit('update:arrangement', shownInFolder(arranged.value, name))
	flyout.value = null
	behindOpen.value = null
}

useEventListener(window, 'blur', () => (flyout.value = null))

const tooltipOf = ({ tooltip: { content, shortcut } }: Tool) => ({
	content,
	...(shortcut === undefined ? {} : { shortcut: [...shortcut] }),
})

/** Away from the wall a bar is on, toward the canvas. */
const awayFrom = (wall: Bar['wall'] | undefined) =>
	wall === 'left' ? 'right' : wall === 'right' ? 'left' : wall === 'top' ? 'bottom' : 'top'

const flyoutPlacement = computed(() => {
	const bar = arranged.value.bars.find(
		bar => flyout.value !== null && bar.slots.some(slot => toolsOf(slot).includes(flyout.value!.of))
	)
	return awayFrom(bar && wallOf(bar))
})
const behindPlacement = (bar: Bar) => awayFrom(wallOf(bar))

const ghost = computed(() => {
	const held = heldTool.value
	if (held === null) return null
	return {
		icon: isDivider(held.slot) ? 'mdi:minus' : byName.value.get(shownOf(held.slot, props.active))?.icon,
		off: held.target.kind === 'off',
		style: { left: `${held.x - 16}px`, top: `${held.y - 16}px` },
	}
})

const isHeld = (slot: Slot): boolean =>
	heldTool.value !== null && toolsOf(heldTool.value.slot).join() === toolsOf(slot).join()

/** What stays the same of a place however what is in it is ordered, for it to stay the one it is. */
const keyOf = (slot: Slot): string => [...toolsOf(slot)].sort().join()

const isInto = (bar: Bar, index: number): boolean => {
	const target = heldTool.value?.target
	return target?.kind === 'bar' && target.bar === bar.id && target.drop.kind === 'into' && target.drop.index === index
}
</script>

<template>
	<div ref="$root" class="anchor" />
	<FloatPanel
		v-for="bar in arranged.bars"
		:key="bar.id"
		:open="true"
		:name="barPanel(bar.id)"
		label="Tools"
		icon="ph:toolbox"
		:width="widthAtFirst(bar)"
		:minWidth="MIN_BAR"
		compact
		:keepsLength="isFitted(bar)"
		@heightAsked="setLines(bar, $event)"
		:menu="menuOf(bar)"
		:close="bar.id === MAIN_BAR ? undefined : () => closeBar(bar)"
	>
		<div :ref="observe" class="tools" :class="{ standing: isStanding(bar) }" :data-bar="bar.id" data-selects-rows>
			<template v-for="(slot, index) in shownOn(bar)" :key="keyOf(slot)">
				<!-- A line between tools is taken hold of and put somewhere as a tool is, and does nothing else. -->
				<span
					v-if="isDivider(slot)"
					v-tooltip="{ content: 'Divider' }"
					class="divider"
					:class="{ held: isHeld(slot) }"
					data-slot
					@pointerdown.stop="pressSlot($event, slot)"
				/>
				<button
					v-else
					v-tooltip="tooltipOf(byName.get(shownOf(slot, active))!)"
					class="tool"
					:class="{
						active: isOn(shownOf(slot, active)),
						folder: typeof slot !== 'string',
						held: isHeld(slot),
						into: isInto(bar, index),
					}"
					data-slot
					:aria-label="byName.get(shownOf(slot, active))!.tooltip.content"
					:aria-pressed="isOn(shownOf(slot, active))"
					@pointerdown="pressSlot($event, slot)"
					@click="clickSlot($event, slot)"
					@contextmenu.prevent="typeof slot !== 'string' && openFlyout($event.currentTarget as HTMLElement, slot)"
				>
					<Icon :icon="byName.get(shownOf(slot, active))!.icon" />
				</button>
			</template>
			<!-- What there is no room for is behind these, which are only there while there is some. -->
			<template v-if="behindOn(bar).length > 0">
				<button
					:ref="element => setDots(bar.id, element)"
					v-tooltip="{ content: 'More Tools' }"
					class="tool"
					:class="{ active: behindOn(bar).some(slot => toolsOf(slot).includes(active)) }"
					aria-label="More Tools"
					:aria-expanded="behindOpen === bar.id"
					@click="behindOpen = behindOpen === bar.id ? null : bar.id"
				>
					<Icon
						:icon="
							behindOn(bar).some(slot => toolsOf(slot).includes(active))
								? byName.get(active)!.icon
								: isStanding(bar)
									? 'ph:dots-three-bold'
									: 'ph:dots-three-vertical-bold'
						"
					/>
				</button>
				<Popover
					v-if="dots.get(bar.id) && behindOpen === bar.id"
					:open="true"
					:reference="dots.get(bar.id)!"
					:placement="behindPlacement(bar)"
					:offset="{ mainAxis: 12 }"
					@update:open="$event || (behindOpen = null)"
				>
					<div class="stowed">
						<button
							v-for="slot in behindOn(bar)"
							:key="keyOf(slot)"
							v-tooltip="tooltipOf(byName.get(shownOf(slot, active))!)"
							class="tool"
							:class="{ active: isOn(shownOf(slot, active)), folder: typeof slot !== 'string', held: isHeld(slot) }"
							:aria-label="byName.get(shownOf(slot, active))!.tooltip.content"
							:aria-pressed="isOn(shownOf(slot, active))"
							@pointerdown="pressSlot($event, slot)"
							@click="clickSlot($event, slot)"
							@contextmenu.prevent="typeof slot !== 'string' && openFlyout($event.currentTarget as HTMLElement, slot)"
						>
							<Icon :icon="byName.get(shownOf(slot, active))!.icon" />
						</button>
					</div>
				</Popover>
			</template>
		</div>
	</FloatPanel>
	<Popover
		v-if="flyout && flyoutTools.length > 0"
		:open="true"
		:reference="flyout.from"
		:placement="flyoutPlacement"
		:offset="{ mainAxis: 12 }"
		@update:open="$event || heldTool !== null || (flyout = null)"
	>
		<div ref="$flyout" class="stowed" :style="{ gridTemplateColumns: `repeat(${Math.min(4, flyoutTools.length)}, 32px)` }">
			<button
				v-for="name in flyoutTools"
				:key="name"
				v-tooltip="tooltipOf(byName.get(name)!)"
				class="tool"
				:class="{ active: isOn(name), held: isHeld(name), over: chosen === name }"
				data-fly
				:aria-label="byName.get(name)!.tooltip.content"
				:aria-pressed="isOn(name)"
				@pointerdown="pressSlot($event, name)"
				@click="pick(name)"
			>
				<Icon :icon="byName.get(name)!.icon" />
			</button>
		</div>
	</Popover>
	<div v-if="caret" class="caret" :style="{ left: `${caret.left}px`, top: `${caret.top}px`, width: `${caret.width}px`, height: `${caret.height}px` }" />
	<div v-if="ghost" class="tool ghost" :class="{ off: ghost.off }" :style="ghost.style">
		<Icon v-if="ghost.icon" :icon="ghost.icon" />
	</div>
</template>

<style scoped>
.anchor {
	display: none;
}
/* As many across as there is room for, and the rest below: how wide the panel is says how they go. */
.tools {
	display: flex;
	/* On as many lines as it has, and what there is no room for on them is behind its dots. */
	flex-wrap: wrap;
	overflow: hidden;
	gap: 2px;
	align-items: center;
	touch-action: none;
	user-select: none;
}
/* One above another, they are in the middle of what little room there is to spare. */
.tools.standing {
	flex-direction: column;
}
/* Its tools are of the bar itself, among what else is in it. */
.sortable {
	display: contents;
}
.tool,
:slotted(.tool) {
	--radius: 6px;
	position: relative;
	display: grid;
	/* Square, however little room there is. */
	flex: none;
	place-items: center;
	width: 32px;
	height: 32px;
	border: none;
	border-radius: var(--radius);
	background: none;
	color: var(--tq-color-text);
	font-size: 18px;
	cursor: pointer;
}
.tool.over,
.tool:hover,
:slotted(.tool:hover) {
	background: var(--tq-color-input-hover);
}
.tool.active,
:slotted(.tool.active) {
	background: var(--tq-color-accent);
	color: var(--tq-color-on-accent, white);
}
/* That there is more in it, in the corner, as a tool group has it. */
.tool.folder::after {
	content: '';
	position: absolute;
	right: 2px;
	bottom: 2px;
	border-width: 0 0 5px 5px;
	border-style: solid;
	border-color: transparent transparent currentColor;
}
.tool.ready,
.tool.into {
	outline: 2px solid var(--tq-color-accent);
	outline-offset: -2px;
}
.tool.held,
.divider.held {
	opacity: 0.25;
}
/* A line between tools: thin across the bar, with room either side to take it by. */
.divider {
	position: relative;
	flex: none;
	width: 9px;
	height: 32px;
	cursor: grab;
}
.divider::before {
	content: '';
	position: absolute;
	top: 6px;
	bottom: 6px;
	left: 4px;
	width: 1px;
	background: var(--tq-color-border);
}
.standing .divider {
	width: 32px;
	height: 9px;
}
.standing .divider::before {
	top: 4px;
	right: 6px;
	bottom: auto;
	left: 6px;
	width: auto;
	height: 1px;
}
.standing :slotted(.tools-divider) {
	width: 20px;
	height: 1px;
	margin-block: 4px;
	margin-inline: 6px;
}
.caret {
	position: absolute;
	z-index: 62;
	background: var(--tq-color-accent);
	pointer-events: none;
}
.ghost {
	position: fixed;
	z-index: 63;
	border-radius: 6px;
	background: var(--tq-color-surface);
	box-shadow: var(--tq-shadow-popup);
	pointer-events: none;
	cursor: grabbing;
}
.ghost.off {
	outline: 1px solid var(--tq-color-border);
}
.stowed {
	display: grid;
	grid-template-columns: repeat(4, 32px);
	gap: 2px;
	padding: 6px;
	border: 1px solid var(--tq-color-border);
	border-radius: 12px;
	background: var(--tq-color-surface);
	backdrop-filter: blur(var(--tq-popup-blur));
	box-shadow: var(--tq-shadow-popup);
	touch-action: none;
}
.hint {
	grid-column: 1 / -1;
	margin: 0;
	padding: 4px;
	color: var(--tq-color-text-mute);
	font-size: 12px;
}
</style>
