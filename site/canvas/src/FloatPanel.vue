<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { Icon } from 'tweeq/Icon'
import { InputButton } from 'tweeq/InputButton'
import { Menu, type MenuItem } from 'tweeq/Menu'
import { Popover } from 'tweeq/Popover'
import { useAppConfigStore } from 'tweeq/stores/appConfig'
import { computed, inject, onBeforeUnmount, onMounted, type Ref, ref, useSlots, useTemplateRef } from 'vue'

import { draggedHeight, draggedSplit, draggedTop, type Height } from './floatHeight'
import { GAP, isUpright, MIN_HEIGHT, type PanelBox } from './panelLayout'
import { PANEL_DOCK } from './usePanelLayout'

/**
 * What floats over the canvas, from an edge or away from them, alone or joined to others. It
 * is the one thing, a tab that grows into a panel and goes back. It is as tall as what is in
 * it, until it has been made otherwise. Where it is, the layout says.
 *
 * It is the same on each edge: what goes down an edge at the side goes across one at the top or
 * the bottom, and its width there is how long it is along that edge, as its height is at a side.
 */
const props = defineProps<{
	/** What its size is kept under, and what the layout knows it by. */
	name: string
	label: string
	icon: string
	/** How wide it opens, until it has been made otherwise. */
	width: number
	/** How tall it opens, if not as tall as what is in it. */
	height?: number
	/** What is wrong with what is in it, to say on its tab. */
	alert?: string | null
	/** How narrow it can be made, if not what a panel of rows needs. */
	minWidth?: number
	/** Its header is no more than its icon and what there is to do with it, as what is in it is small. */
	compact?: boolean
	/** What closing it does, if not putting it away until it is asked for again. */
	close?: () => void
	/** What else there is to do with it, which goes before closing it behind the one button. */
	menu?: readonly MenuItem[]
	/** It is kept as long as what is in it, so a drag of the line between it and another leaves it as it is. */
	keepsLength?: boolean
}>()

const open = defineModel<boolean>('open', { required: true })

const minWidth = computed(() => props.minWidth ?? 200)
/** Narrower than this, what is in a small panel goes under its icon, rather than beside it. */
const NARROW = 96
const MARGIN = 24
/** What is in the way of taking hold of the header. */
const NOT_A_HANDLE = 'button, input, textarea, select, a, [contenteditable], .RowName'
/** A drag along an edge at the top or bottom has no length of its own to come to rest at. */
const NO_FIT = -1e9

const dock = inject(PANEL_DOCK)!
const config = useAppConfigStore()
const width = config.ref(`${props.name}.width`, props.width)
// What is small is always as tall as what is in it, which how wide it is says: there is no making it otherwise.
const emit = defineEmits<{
	/** What is small was pulled to this height: it stays as tall as what is in it, which can say how much that is. */
	heightAsked: [height: number]
}>()
const height: Ref<Height> = props.compact
	? computed<Height>({
			get: () => null,
			set: asked => {
				// Only while it is the one being pulled by an edge: what fits a stack along its wall sets
				// heights too, over and over until they hold, which what is always as tall as what is in it never does.
				if (asked !== null && resizing.value) emit('heightAsked', asked)
			},
		})
	: config.ref<Height>(`${props.name}.fixedHeight`, props.height ?? null)
const slots = useSlots()

const $root = useTemplateRef<HTMLElement>('$root')
const $more = useTemplateRef<HTMLElement>('$more')
const moreOpen = ref(false)
/** Where its menu was asked for with the other button, on what it is taken by, which is then where it opens. */
const menuAt = ref<[number, number] | null>(null)
function closeMore(): void {
	moreOpen.value = false
	menuAt.value = null
}
/** What is small has no button for its menu: it is asked for where it is taken by, which is anywhere that is not a button of its own. */
function onBodyMenu(event: MouseEvent): void {
	if (!inlineHeader.value || (event.target as Element).closest('button:not(.strip-tab), input, a')) return
	event.preventDefault()
	menuAt.value = [event.clientX, event.clientY]
	moreOpen.value = true
}
const moreItems = computed((): MenuItem[] => [
	...(props.menu ?? []),
	{ label: `Close ${props.label}`, icon: 'ph:x', perform: () => (props.close ?? (() => dock.close(props.name)))() },
])
const resizing = ref(false)
/** The end of it being dragged has come to where it fits. */
const snapped = ref<'start' | 'end' | 'across' | null>(null)
/** A drag has come up against this wall of the window. */
const reachedWall = ref<string | null>(null)

const box = computed<PanelBox>(
	() =>
		dock.boxes.value.get(props.name) ?? {
			side: 'left',
			inset: 0,
			start: 0,
			end: null,
			most: 0,
			grows: 'forward',
			shown: true,
			joinedBefore: false,
			joinedAfter: false,
			joinedIn: false,
			joinedOut: false,
			flushStart: false,
			flushEnd: false,
			room: 0,
			neighbor: null,
			ceiling: 0,
			before: null,
			folded: false,
		}
)
/** On an edge at the side, rather than lying along the top or the bottom. */
const upright = computed(() => isUpright(box.value.side))
const floating = computed(() => box.value.inset > 0)
/** Minimized among others it is joined to, as no more than its header. */
const folded = computed(() => box.value.folded && !open.value)
const tabs = computed(() => dock.tabsOf(props.name))
/** What has no title of its own, or has others alongside it, says by its tabs what it is. */
const showsTabs = computed(() => tabs.value.length > 1 || slots.header === undefined)
/** On an edge it folds away toward that edge, or among others to its header. Off of one, there is no way it goes. */
const minimizeIcon = computed(() => {
	if (box.value.joinedBefore || box.value.joinedAfter) return upright.value ? 'ph:caret-up' : 'ph:caret-left'
	if (floating.value && !box.value.joinedIn) return 'ph:minus'
	return { left: 'ph:caret-left', right: 'ph:caret-right', top: 'ph:caret-up', bottom: 'ph:caret-down' }[box.value.side]
})
/** Held from both ends, so that it goes from one to the other. */
const fills = computed(() => box.value.start !== null && box.value.end !== null)
const moving = computed(() => dock.held.value.includes(props.name))
/** Another in its stack is being resized, which it goes along with at once. */
const following = computed(() => !resizing.value && dock.resizing.value.includes(props.name))
const order = computed(() => dock.layout.value.findIndex(({ groups }) => groups.some(({ tabs }) => tabs.includes(props.name))))

/**
 * The corners there are to take hold of besides the one away from the wall at its end: where the
 * side toward its wall or its start can be moved, which is each where it has an edge of its own.
 */
const corners = computed(() => {
	const { side, grows, joinedIn, joinedBefore, joinedAfter } = box.value
	const hasNear = floating.value && !joinedIn
	const hasStart = grows === 'forward' && !joinedBefore
	const hasEnd = !(fills.value && joinedAfter)
	const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const
	const endAt = upright.value ? (grows === 'forward' ? 'bottom' : 'top') : grows === 'forward' ? 'right' : 'left'
	const startAt = upright.value ? 'top' : 'left'
	return [
		{ near: false, start: true, there: hasStart },
		{ near: true, start: false, there: hasNear && hasEnd },
		{ near: true, start: true, there: hasNear && hasStart },
	]
		.filter(({ there }) => there)
		.map(({ near, start }) => {
			const [across, along] = [near ? side : opposite[side], start ? startAt : endAt]
			const [x, y] = upright.value ? [across, along] : [along, across]
			// Down to the right, or up to the left, is one way: the other two corners go the other.
			const falling = (x === 'left') === (y === 'top')
			return { near, start, style: { [x]: '0', [y]: '0', cursor: falling ? 'nwse-resize' : 'nesw-resize' } }
		})
})

/** What is small has no row for a header: its icon, to take it by, and what there is to do with it are either side of what is in it. */
const inlineHeader = computed(() => props.compact === true && tabs.value.length === 1 && slots.header === undefined)

const px = (value: number | null): string => (value === null ? 'auto' : `${value}px`)

const style = computed(() => ({
	'--panel-width': upright.value || !fills.value ? `${width.value}px` : 'auto',
	'--panel-height': (upright.value && fills.value) || height.value === null ? 'auto' : `${height.value}px`,
	'--panel-most': `${box.value.most}px`,
	'--panel-start': px(box.value.start),
	'--panel-end': px(box.value.end),
	'--panel-inset': `${box.value.inset}px`,
	zIndex: order.value + 1,
}))

/** The walls of the window that it is attached to, as of where a drag has brought it. */
const walls = computed<readonly string[]>(() => {
	if (resizing.value) return reachedWall.value === null ? [] : [reachedWall.value]
	if (!moving.value) return []
	const { inset, side, start, end } = box.value
	return [
		...(inset === 0 ? [side] : []),
		...(start === 0 ? [upright.value ? 'top' : 'left'] : []),
		...(end === 0 ? [upright.value ? 'bottom' : 'right'] : []),
	]
})

/** Takes off what holds it to the height it has, only long enough to read what that leaves. */
function natural(root: HTMLElement): number {
	root.classList.add('measuring')
	const measured = root.offsetHeight
	root.classList.remove('measuring')
	return measured
}

onMounted(() => {
	dock.register(props.name, {
		root: () => $root.value,
		width,
		open,
		height,
		naturalHeight: () => ($root.value === null ? 0 : natural($root.value)),
		label: () => props.label,
		icon: () => props.icon,
		alert: () => props.alert ?? null,
		keepsLength: () => props.keepsLength === true,
		freeHeight() {
			const root = $root.value
			if (root === null) return 0
			if (!open.value) return root.offsetHeight
			return height.value ?? natural(root)
		},
	})
})
onBeforeUnmount(() => dock.unregister(props.name))

useResizeObserver($root, () => {
	const root = $root.value
	// With no box of its own to measure, while it is behind another tab.
	if (root !== null && box.value.shown) dock.measure(props.name, { width: root.offsetWidth, height: root.offsetHeight })
})

/** Follows a drag from a press on one of its edges, until it is let go of. */
function dragFrom(event: PointerEvent, handlers: { move: (move: PointerEvent) => void; up?: () => void }): void {
	const handle = event.currentTarget as HTMLElement
	handle.setPointerCapture(event.pointerId)
	resizing.value = true
	dock.resize(props.name)
	const { pointerId } = event
	let ended = false
	const onMove = (move: PointerEvent) => {
		if (move.pointerId === pointerId) handlers.move(move)
	}
	const onUp = (up?: PointerEvent) => {
		if (ended || (up !== undefined && up.pointerId !== pointerId)) return
		ended = true
		resizing.value = false
		dock.resize(null)
		snapped.value = null
		reachedWall.value = null
		handlers.up?.()
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onUp)
		handle.removeEventListener('lostpointercapture', onLost)
	}
	// However it ends, it ends: what was taken hold of may be gone by then, as an edge is that is no
	// longer one to move, and what it said of where it had come to would otherwise stay said.
	const onLost = () => onUp()
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onUp)
	handle.addEventListener('lostpointercapture', onLost)
}

/** How long it is along its edge, which is its height at a side and its width at the top or bottom. */
const lengthOf = (rect: { width: number; height: number }): number => (upright.value ? rect.height : rect.width)

/** Sets how long a panel is along its edge, with `null` for as tall as what is in it, at a side. */
function setLength(handle: { width: { value: number }; height: { value: Height } }, length: Height, was: number): void {
	if (upright.value) handle.height.value = length
	else handle.width.value = Math.round(length ?? was)
}
const own = { width, height }

/** What a drag does as it goes, and once it is let go: one for each edge that it takes along. */
interface Part {
	move(move: PointerEvent): void
	up?(): void
}

/** A drag of all that `parts` are: an edge is one, and a corner is the two edges that meet at it. */
function drag(event: PointerEvent, ...parts: readonly ((event: PointerEvent, root: HTMLElement) => Part)[]): void {
	const root = $root.value
	if (event.button !== 0 || !root) return
	event.preventDefault()
	const made = parts.map(part => part(event, root))
	dragFrom(event, {
		move: move => made.forEach(part => part.move(move)),
		up: () => made.forEach(part => part.up?.()),
	})
}

const resize = (event: PointerEvent, axes: { across?: boolean; along?: boolean }): void => drag(event, (from, root) => endPart(from, root, axes))
const resizeStart = (event: PointerEvent): void => drag(event, startPart)
const resizeNear = (event: PointerEvent): void => drag(event, nearPart)
/** The two edges that meet at a corner, both at once: toward its wall or away, at its start or its end. */
const resizeCorner = (event: PointerEvent, near: boolean, start: boolean): void =>
	drag(
		event,
		near ? nearPart : (from, root) => endPart(from, root, { across: true }),
		start ? startPart : (from, root) => endPart(from, root, { along: true })
	)

/** Moves the side toward its wall, which it is kept from by itself: how far from it, with the other side staying. */
function nearPart(event: PointerEvent, root: HTMLElement): Part {
	const { clientX, clientY } = event
	const start = root.getBoundingClientRect()
	const toward = box.value.side === 'left' || box.value.side === 'top' ? 1 : -1
	const [inset, thick, least] = [box.value.inset, upright.value ? start.width : start.height, upright.value ? minWidth.value : MIN_HEIGHT]
	return {
		move(move) {
			const by = (upright.value ? move.clientX - clientX : move.clientY - clientY) * toward
			// Never onto the wall, where it would be something else, and never thinner than it can be.
			const next = Math.round(Math.min(Math.max(inset + by, 1), inset + thick - least))
			dock.setInset(props.name, next)
			if (upright.value) dock.setWidth(props.name, Math.round(thick - (next - inset)))
			else dock.setHeight(props.name, Math.round(thick - (next - inset)))
		},
	}
}

function endPart(event: PointerEvent, root: HTMLElement, axes: { across?: boolean; along?: boolean }): Part {
	const { clientX, clientY } = event
	const start = root.getBoundingClientRect()
	const parent = root.parentElement!.getBoundingClientRect()
	const toward = box.value.side === 'left' || box.value.side === 'top' ? 1 : -1
	const fit = axes.along ? (upright.value ? natural(root) : NO_FIT) : 0
	const fitAcross = axes.across && !upright.value ? natural(root) : 0
	const { grows, room, joinedBefore, joinedAfter, neighbor } = box.value
	let reached = false
	const forward = grows === 'forward' ? 1 : -1
	// Only what ends its stack has nothing past it, to go on to the end of the edge.
	const canReach = grows === 'forward' ? !joinedAfter : !joinedBefore
	const startAlong = dock.stackOf(props.name)?.along
	// Going on to the end, it starts where it is now, even from the middle.
	const fullFrom = typeof startAlong === 'number' ? startAlong : (box.value.start ?? undefined)
	const before = upright.value ? height.value : width.value
	const joinedTo = axes.along ? dock.acrossLine(props.name, grows) : null
	// What is across the line is as long as what is in it, and stays so: only this one is made longer or shorter.
	const across = joinedTo?.keepsLength?.() ? null : joinedTo
	const otherRect = across?.root()?.getBoundingClientRect()
	// Between two that are joined, it divides what they come to, and nothing else moves.
	const split =
		across === null || otherRect === undefined
			? null
			: { sum: lengthOf(start) + lengthOf(otherRect), natural: upright.value ? across.naturalHeight() : NO_FIT }
	const endWall = upright.value ? (grows === 'forward' ? 'bottom' : 'top') : grows === 'forward' ? 'right' : 'left'

	return {
		move(move) {
			const [dx, dy] = [move.clientX - clientX, move.clientY - clientY]
			if (axes.across) {
				if (upright.value) {
					const wanted = start.width + dx * toward
					const most = parent.width - box.value.inset - MARGIN
					dock.setWidth(props.name, Math.round(Math.min(Math.max(wanted, minWidth.value), most)))
				} else {
					// How tall it is, for each that it is joined to, as how wide is at a side.
					const most = parent.height - box.value.inset - MARGIN
					// What is small is as tall as what is in it, and is asked for any height at all: what is in it says what comes of that.
					const dragged = draggedHeight(Math.round(start.height + dy * toward), most, props.compact ? NO_FIT : fitAcross, props.compact ? 1 : MIN_HEIGHT)
					dock.setHeight(props.name, dragged.reaches ? Math.round(most) : dragged.height)
					snapped.value = !props.compact && dragged.snapped ? 'across' : null
				}
			}
			if (axes.along) {
				const wanted = Math.round(lengthOf(start) + (upright.value ? dy : dx) * forward)
				if (across !== null && split !== null) {
					const divided = draggedSplit(wanted, Math.round(split.sum), fit, split.natural, MIN_HEIGHT)
					setLength(own, divided.height, lengthOf(start))
					setLength(across, divided.other, split.sum - wanted)
					snapped.value = !props.compact && divided.snapped ? 'end' : null
					return
				}
				const dragged = draggedHeight(wanted, room, fit, MIN_HEIGHT)
				const reaches = dragged.reaches && canReach
				reached = reaches
				// Growing back to what is before it, it goes on starting from the end of the edge.
				if (canReach && !(grows === 'back' && neighbor !== null)) {
					dock.setFull(props.name, reaches, reaches ? fullFrom : startAlong)
					setLength(own, reaches ? before : dragged.height, lengthOf(start))
				} else {
					setLength(own, dragged.height, lengthOf(start))
				}
				snapped.value = !props.compact && dragged.snapped ? 'end' : null
				reachedWall.value = reaches ? endWall : null
			}
		},
		up() {
			if (reached && neighbor !== null) {
				setLength(own, before, lengthOf(start))
				dock.merge(props.name, neighbor)
			}
		},
	}
}

/** Moves its start, with its end staying where it is. */
function startPart(event: PointerEvent, root: HTMLElement): Part {
	const { clientX, clientY } = event
	const start = root.getBoundingClientRect()
	const parent = root.parentElement!.getBoundingClientRect()
	const { ceiling, before } = box.value
	const [from, to] = upright.value
		? [start.top - parent.top, start.bottom - parent.top]
		: [start.left - parent.left, start.right - parent.left]
	// What takes up the room left has no length of its own to set, or to fit.
	const filling = fills.value
	const fit = filling ? Infinity : upright.value ? natural(root) : NO_FIT
	let reached = false

	return {
		move(move) {
			const wanted = Math.round(from + (upright.value ? move.clientY - clientY : move.clientX - clientX))
			const dragged = draggedTop(wanted, Math.round(to), ceiling, fit, MIN_HEIGHT)
			reached = dragged.reaches
			dock.setAlong(props.name, dragged.y)
			if (!filling) setLength(own, dragged.height, to - dragged.y)
			snapped.value = !props.compact && dragged.snapped ? 'start' : null
			reachedWall.value = dragged.reaches ? (upright.value ? 'top' : 'left') : null
		},
		up() {
			if (reached && before !== null) {
				// Its start goes on back over the gap and onto the line it comes to share.
				if (!filling) {
					if (upright.value && height.value !== null) height.value += GAP + 1
					if (!upright.value) width.value += GAP + 1
				}
				dock.joinUnder(props.name, before)
			}
		},
	}
}

/** Moves the side it is joined to another at, which is how thick that one is. */
function resizeInner(event: PointerEvent): void {
	const beside = dock.besideOf(props.name)
	const root = beside?.handle.root()
	if (event.button !== 0 || beside === null || !root) return
	event.preventDefault()
	const { clientX, clientY } = event
	const start = root.getBoundingClientRect()
	const parent = root.parentElement!.getBoundingClientRect()
	const toward = box.value.side === 'left' || box.value.side === 'top' ? 1 : -1
	const [innerStart, innerParent] = upright.value ? [start.left - parent.left, parent.width] : [start.top - parent.top, parent.height]
	const inset = box.value.side === 'left' || box.value.side === 'top' ? innerStart : innerParent - innerStart - (upright.value ? start.width : start.height)
	dragFrom(event, {
		move(move) {
			const [dx, dy] = [move.clientX - clientX, move.clientY - clientY]
			if (upright.value) {
				const most = parent.width - inset - MARGIN
				dock.setWidth(beside.name, Math.round(Math.min(Math.max(start.width + dx * toward, minWidth.value), most)))
			} else {
				const most = parent.height - inset - MARGIN
				dock.setHeight(beside.name, Math.round(Math.min(Math.max(start.height + dy * toward, MIN_HEIGHT), most)))
			}
		},
	})
}

function grabHeader(event: PointerEvent): void {
	if ((event.target as Element).closest(NOT_A_HANDLE)) return
	dock.grab(props.name, event)
}
</script>

<template>
	<aside
		v-if="!dock.isClosed(name)"
		ref="$root"
		class="FloatPanel"
		:class="[
			box.side,
			box.grows,
			upright ? 'upright' : 'lying',
			{
				behind: !box.shown,
				open,
				folded,
				floating,
				fills,
				moving,
				resizing,
				following,
				fitting: !fills && height === null,
				'joined-before': box.joinedBefore,
				'joined-after': box.joinedAfter,
				'joined-in': box.joinedIn,
				'joined-out': box.joinedOut,
				'flush-start': box.flushStart,
				'flush-end': box.flushEnd,
			},
		]"
		:style="style"
		:data-panel="name"
		@pointerdown.capture="dock.raise(name)"
	>
		<div class="clip">
			<button
				class="tab"
				:inert="open || (folded && upright)"
				:aria-label="`Show ${label}`"
				data-selects-rows
				@pointerdown="dock.grab(name, $event)"
				@click="dock.setOpen(name, true)"
			>
				<Icon class="tab-icon" :icon="icon" />
				<span class="tab-label">{{ label }}</span>
			</button>
			<!-- What is small has no header to take it by, so it is taken by anywhere in it that is not a button. -->
			<div
				class="body"
				:class="{ inline: inlineHeader, narrow: inlineHeader && width < NARROW }"
				:inert="!open && !(folded && upright)"
				@pointerdown="inlineHeader && grabHeader($event)"
				@contextmenu="onBodyMenu"
			>
				<header class="header" data-selects-rows @pointerdown="grabHeader">
					<div v-if="showsTabs" class="strip" :class="{ alone: tabs.length === 1, compact: compact && tabs.length === 1 }" role="tablist">
						<button
							v-for="tab in tabs"
							:key="tab.name"
							class="strip-tab"
							:class="{ active: tab.active }"
							role="tab"
							:aria-selected="tab.active"
							@pointerdown="dock.grab(tab.name, $event, { byTab: true })"
							@click="dock.activate(tab.name)"
						>
							<!-- With no header, it is taken by this, which looks like nothing that is in it. -->
							<Icon v-if="inlineHeader" class="grip" icon="ph:dots-three-vertical-bold" />
							<Icon v-else :icon="tab.icon" />
							<span class="strip-label" :data-label="tab.label">{{ tab.label }}</span>
							<span v-if="tab.alert" class="alert" :aria-label="tab.alert" />
						</button>
					</div>
					<slot v-else name="header" />
					<InputButton
						v-if="folded"
						class="toggle"
						icon="ph:caret-down"
						ghost
						:aria-label="`Show ${label}`"
						@click="dock.setOpen(name, true)"
					/>
					<InputButton
						v-else-if="!compact"
						class="toggle"
						:icon="minimizeIcon"
						ghost
						:aria-label="`Minimize ${label}`"
						@click="dock.setOpen(name, false)"
					/>
					<!-- What else there is to do with it, closing it among that, is behind the one button. -->
					<span v-if="!folded && !inlineHeader" ref="$more" class="toggle close">
						<InputButton icon="ph:dots-three" ghost :aria-label="`More for ${label}`" @click="moreOpen = !moreOpen" />
					</span>
					<Popover
						v-if="moreOpen"
						:open="true"
						:reference="menuAt === null ? $more : $root"
						:placement="menuAt ?? 'bottom-end'"
						teleport=".TqViewport"
						@update:open="$event || closeMore()"
					>
						<Menu :items="moreItems" @close="closeMore" />
					</Popover>
				</header>
				<div
					v-if="showsTabs && slots.header"
					class="header below-tabs"
					data-selects-rows
					@pointerdown="grabHeader"
				>
					<slot name="header" />
				</div>
				<div class="content">
					<slot />
				</div>
			</div>
		</div>
		<div v-for="wall in walls" :key="wall" class="wall" :class="wall" />
		<template v-if="open">
			<div
				class="edge across"
				:class="{ snapped: snapped === 'across' }"
				data-selects-rows
				@pointerdown="resize($event, { across: true })"
			/>
			<div v-if="box.joinedIn" class="edge inner" data-selects-rows @pointerdown="resizeInner" />
			<!-- Kept from its wall by itself, the side toward it is as much to take hold of as the other. -->
			<div v-else-if="floating" class="edge inner" data-selects-rows @pointerdown="resizeNear" />
			<div
				v-if="box.grows === 'forward' && !box.joinedBefore"
				class="edge start"
				:class="{ snapped: snapped === 'start' }"
				data-selects-rows
				@pointerdown="resizeStart"
			/>
			<div
				v-if="!(fills && box.joinedAfter)"
				class="edge along"
				:class="{ snapped: snapped === 'end' }"
				data-selects-rows
				@pointerdown="resize($event, { along: true })"
			/>
			<div
				v-if="!(fills && box.joinedAfter)"
				class="edge corner"
				data-selects-rows
				@pointerdown="resize($event, { across: true, along: true })"
			/>
			<!-- The other corners, wherever two edges that can be moved meet. -->
			<div
				v-for="corner in corners"
				:key="`${corner.near}${corner.start}`"
				class="edge knob"
				:style="corner.style"
				data-selects-rows
				@pointerdown="resizeCorner($event, corner.near, corner.start)"
			/>
		</template>
	</aside>
</template>

<style scoped>
.FloatPanel {
	--ease: 240ms cubic-bezier(0.2, 0, 0, 1);
	--tab-width: 32px;
	--tab-height: 112px;
	--corner-tl: var(--tq-radius-pane);
	--corner-tr: var(--tq-radius-pane);
	--corner-br: var(--tq-radius-pane);
	--corner-bl: var(--tq-radius-pane);
	position: absolute;
	isolation: isolate;
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	border: 1px solid transparent;
	border-radius: var(--corner-tl) var(--corner-tr) var(--corner-br) var(--corner-bl);
	interpolate-size: allow-keywords;
	transition:
		width var(--ease),
		height var(--ease);
}
/* Where it is: kept from its wall, and along that wall from where it starts or ends. */
.FloatPanel.upright {
	top: var(--panel-start);
	bottom: var(--panel-end);
	width: var(--tab-width);
	height: var(--tab-height);
}
.FloatPanel.lying {
	right: var(--panel-end);
	left: var(--panel-start);
	width: var(--tab-height);
	height: var(--tab-width);
}
.FloatPanel.left {
	left: var(--panel-inset);
}
.FloatPanel.right {
	right: var(--panel-inset);
}
.FloatPanel.top {
	top: var(--panel-inset);
}
.FloatPanel.bottom {
	bottom: var(--panel-inset);
}
/* On its wall, it goes straight into it. */
.FloatPanel.left:not(.floating) {
	--corner-tl: 0px;
	--corner-bl: 0px;
	border-left: none;
}
.FloatPanel.right:not(.floating) {
	--corner-tr: 0px;
	--corner-br: 0px;
	border-right: none;
}
.FloatPanel.top:not(.floating) {
	--corner-tl: 0px;
	--corner-tr: 0px;
	border-top: none;
}
.FloatPanel.bottom:not(.floating) {
	--corner-bl: 0px;
	--corner-br: 0px;
	border-bottom: none;
}
/* Behind what is in it, as a blur only sees through to the canvas from outside of anything
else that blurs. Its shadow is cut off toward whatever it is joined to, which it casts nothing onto. */
.FloatPanel::before {
	--clip-top: -64px;
	--clip-right: -64px;
	--clip-bottom: -64px;
	--clip-left: -64px;
	content: '';
	position: absolute;
	inset: -1px;
	z-index: -1;
	box-sizing: border-box;
	border: 1px solid var(--tq-color-border);
	border-radius: inherit;
	background: var(--tq-color-surface);
	backdrop-filter: blur(var(--tq-popup-blur));
	box-shadow: var(--tq-shadow-popup);
	clip-path: inset(var(--clip-top) var(--clip-right) var(--clip-bottom) var(--clip-left));
	pointer-events: none;
}
.FloatPanel.left:not(.floating)::before {
	left: 0;
	border-left: none;
}
.FloatPanel.right:not(.floating)::before {
	right: 0;
	border-right: none;
}
.FloatPanel.top:not(.floating)::before {
	top: 0;
	border-top: none;
}
.FloatPanel.bottom:not(.floating)::before {
	bottom: 0;
	border-bottom: none;
}
/* At the start of its edge it meets the title bar, or the wall, and goes straight into it. */
.FloatPanel.upright.flush-start::before {
	top: 0;
	border-top: none;
}
/*
 * Up against the top of the window, all of it fades away toward there, into the title bar: the
 * line around it, its shadow and what it is filled with, so that it does not stand out from a
 * canvas of another color. What is in it is not behind this, and stays as it is.
 */
.FloatPanel.upright.flush-start::before,
.FloatPanel.top:not(.floating)::before {
	mask-image: linear-gradient(to bottom, transparent, #000 28px);
	mask-clip: no-clip;
	mask-origin: border-box;
	/* On past the bottom, for the shadow there to be as it is. */
	mask-size: 100% calc(100% + 96px);
	mask-repeat: repeat-x;
}
.FloatPanel.lying.flush-start::before {
	left: 0;
	border-left: none;
}
.FloatPanel.upright.flush-end::before {
	border-bottom: none;
}
.FloatPanel.lying.flush-end::before {
	border-right: none;
}
/* What is next to it casts nothing onto it, and nothing goes onto the title bar or the wall it starts from. */
.FloatPanel.upright:is(.joined-before, .flush-start)::before {
	--clip-top: 0px;
}
.FloatPanel.upright.joined-after::before {
	--clip-bottom: 0px;
}
.FloatPanel.lying:is(.joined-before, .flush-start)::before {
	--clip-left: 0px;
}
.FloatPanel.lying.joined-after::before {
	--clip-right: 0px;
}
/* Nor onto what is joined to its side, either way out from the wall. */
.FloatPanel.left.joined-in::before,
.FloatPanel.right.joined-out::before {
	--clip-left: 0px;
}
.FloatPanel.left.joined-out::before,
.FloatPanel.right.joined-in::before {
	--clip-right: 0px;
}
.FloatPanel.top.joined-in::before,
.FloatPanel.bottom.joined-out::before {
	--clip-top: 0px;
}
.FloatPanel.top.joined-out::before,
.FloatPanel.bottom.joined-in::before {
	--clip-bottom: 0px;
}
/* Where it is joined to another out from the wall, the line between them is straight too. */
.FloatPanel.left.joined-in,
.FloatPanel.right.joined-out {
	--corner-tl: 0px;
	--corner-bl: 0px;
}
.FloatPanel.left.joined-out,
.FloatPanel.right.joined-in {
	--corner-tr: 0px;
	--corner-br: 0px;
}
.FloatPanel.top.joined-in,
.FloatPanel.bottom.joined-out {
	--corner-tl: 0px;
	--corner-tr: 0px;
}
.FloatPanel.top.joined-out,
.FloatPanel.bottom.joined-in {
	--corner-bl: 0px;
	--corner-br: 0px;
}
/* Where it meets another, or either end of its edge, it goes straight on. */
.FloatPanel.upright:is(.joined-before, .flush-start) {
	--corner-tl: 0px;
	--corner-tr: 0px;
}
.FloatPanel.upright:is(.joined-after, .flush-end) {
	--corner-bl: 0px;
	--corner-br: 0px;
}
.FloatPanel.lying:is(.joined-before, .flush-start) {
	--corner-tl: 0px;
	--corner-bl: 0px;
}
.FloatPanel.lying:is(.joined-after, .flush-end) {
	--corner-tr: 0px;
	--corner-br: 0px;
}
.FloatPanel.open {
	width: var(--panel-width);
	height: var(--panel-height);
}
.FloatPanel.upright.open {
	max-height: var(--panel-most);
}
.FloatPanel.lying.open {
	max-width: var(--panel-most);
}
/* It goes between where it is held from, rather than being of any length of its own. */
.FloatPanel.upright.open.fills {
	height: auto;
	max-height: none;
}
.FloatPanel.lying.open.fills {
	width: auto;
	max-width: none;
}
/* Minimized among others, at a side it is no more than its header, as wide as they are. */
.FloatPanel.upright.folded {
	width: var(--panel-width);
	height: auto;
}
/* And across the top or the bottom, no more than its tab, standing up. */
.FloatPanel.lying.folded {
	width: var(--tab-width);
	height: var(--tab-height);
}
/* What is in it stays in it. */
.clip {
	position: relative;
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	overflow: hidden;
	min-height: 0;
	border-radius: inherit;
}
.left .clip,
.lying .clip {
	align-items: flex-start;
}
.right .clip {
	align-items: flex-end;
}
.fitting .clip {
	flex: 0 1 auto;
}
/* Behind another tab. */
.FloatPanel.behind {
	display: none;
}
/* What it would come to, with nothing holding it. */
.FloatPanel.open.measuring {
	bottom: auto;
	max-height: none;
	height: auto;
	transition: none;
}
.FloatPanel.bottom.open.measuring {
	top: auto;
	bottom: var(--panel-inset);
}
.FloatPanel.measuring .clip,
.FloatPanel.measuring .body,
.FloatPanel.measuring .content {
	flex: none;
}
/* What is being dragged, with what it says about that, is over what it is joined to. */
.FloatPanel.resizing,
.FloatPanel.moving {
	z-index: 60 !important;
}
/* It goes by the pointer, rather than following it, and so does what is joined to it. */
.FloatPanel.resizing,
.FloatPanel.following,
.FloatPanel.moving {
	transition: none;
	user-select: none;
}
.FloatPanel.moving .header,
.FloatPanel.moving .tab {
	cursor: grabbing;
}
/* A boundary that can be dragged lights up, as that of a split view does. */
.edge {
	position: absolute;
	z-index: 2;
	touch-action: none;
}
.edge::before {
	content: '';
	position: absolute;
	background: var(--tq-color-accent);
	opacity: 0;
	pointer-events: none;
	transition: opacity var(--tq-hover-transition-duration) ease;
}
/* An edge that goes up and down, and one that goes across. */
.upright .edge:is(.across, .inner),
.lying .edge:is(.along, .start) {
	top: 0;
	bottom: 0;
	width: 6px;
	cursor: ew-resize;
}
.lying .edge:is(.across, .inner),
.upright .edge:is(.along, .start) {
	right: 0;
	left: 0;
	height: 6px;
	cursor: ns-resize;
}
.upright .edge:is(.across, .inner)::before,
.lying .edge:is(.along, .start)::before {
	top: 0;
	bottom: 0;
	width: 3px;
}
.lying .edge:is(.across, .inner)::before,
.upright .edge:is(.along, .start)::before {
	right: 0;
	left: 0;
	height: 3px;
}
/* How thick it is, at the side away from its wall, and how thick what it is joined to is, at the side toward it. */
.left .edge.across,
.right .edge.inner {
	right: 0;
}
.left .edge.across::before,
.right .edge.inner::before {
	right: -1px;
}
.right .edge.across,
.left .edge.inner {
	left: 0;
}
.right .edge.across::before,
.left .edge.inner::before {
	left: -1px;
}
.top .edge.across,
.bottom .edge.inner {
	bottom: 0;
}
.top .edge.across::before,
.bottom .edge.inner::before {
	bottom: -1px;
}
.bottom .edge.across,
.top .edge.inner {
	top: 0;
}
.bottom .edge.across::before,
.top .edge.inner::before {
	top: -1px;
}
/* How long it is, at the end that it grows from, and where it starts. */
.upright.forward .edge.along {
	bottom: 0;
}
.upright.forward .edge.along::before {
	bottom: -1px;
}
.upright.back .edge.along,
.upright .edge.start {
	top: 0;
}
.upright.back .edge.along::before,
.upright .edge.start::before {
	top: -1px;
}
.lying.forward .edge.along {
	right: 0;
}
.lying.forward .edge.along::before {
	right: -1px;
}
.lying.back .edge.along,
.lying .edge.start {
	left: 0;
}
.lying.back .edge.along::before,
.lying .edge.start::before {
	left: -1px;
}
.edge.corner,
.edge.knob {
	width: 14px;
	height: 14px;
}
/* Over the edges that meet at it, which would otherwise be what is under the pointer there. */
.edge.knob {
	z-index: 3;
}
.left .edge.corner,
.lying.forward .edge.corner {
	right: 0;
}
.right .edge.corner,
.lying.back .edge.corner {
	left: 0;
}
.top .edge.corner,
.upright.forward .edge.corner {
	bottom: 0;
}
.bottom .edge.corner,
.upright.back .edge.corner {
	top: 0;
}
.left.forward .edge.corner,
.right.back .edge.corner,
.top.forward .edge.corner,
.bottom.back .edge.corner {
	cursor: nwse-resize;
}
.right.forward .edge.corner,
.left.back .edge.corner,
.top.back .edge.corner,
.bottom.forward .edge.corner {
	cursor: nesw-resize;
}
.edge:is(.across, .along, .start):hover::before,
.edge:is(.across, .along, .start):active::before,
.FloatPanel:has(.edge.corner:hover, .edge.corner:active) .edge:is(.across, .along)::before {
	opacity: 1;
}
/* Where it would fit is a mark on the way, so it is dashed, and says so. */
.edge.snapped::before {
	background: repeating-linear-gradient(to right, var(--tq-color-accent) 0 6px, transparent 6px 10px);
	opacity: 1;
	transition: none;
}
.edge.snapped::after {
	content: 'Fit';
	position: absolute;
	top: 50%;
	left: 50%;
	translate: -50% -50%;
	padding-inline: 6px;
	border-radius: 9999px;
	background: var(--tq-color-accent);
	color: var(--tq-color-on-accent, white);
	font-size: 10px;
	line-height: 16px;
	pointer-events: none;
}
/* Coming onto a wall of the window is a thing of its own: it glows, from that wall. */
.wall {
	--glow: 16px;
	--wall-tint: color-mix(in srgb, var(--tq-color-accent) 35%, transparent);
	position: absolute;
	z-index: 3;
	box-sizing: border-box;
	pointer-events: none;
	animation: wall-on 120ms ease-out;
}
@keyframes wall-on {
	from {
		opacity: 0;
	}
}
.wall.left,
.wall.right {
	top: -1px;
	bottom: -1px;
	width: var(--glow);
}
.wall.top,
.wall.bottom {
	right: -1px;
	left: -1px;
	height: var(--glow);
}
.wall.left {
	left: 0;
	border-left: 3px solid var(--tq-color-accent);
	background: linear-gradient(to right, var(--wall-tint), transparent);
}
.wall.right {
	right: 0;
	border-right: 3px solid var(--tq-color-accent);
	background: linear-gradient(to left, var(--wall-tint), transparent);
}
.wall.top {
	top: -1px;
	border-top: 3px solid var(--tq-color-accent);
	background: linear-gradient(to bottom, var(--wall-tint), transparent);
}
.wall.bottom {
	bottom: -1px;
	border-bottom: 3px solid var(--tq-color-accent);
	background: linear-gradient(to top, var(--wall-tint), transparent);
}
.tab {
	position: absolute;
	top: 0;
	left: 0;
	display: flex;
	gap: 6px;
	align-items: center;
	border: none;
	background: none;
	color: var(--tq-color-text-mute);
	cursor: pointer;
	transition: opacity var(--ease);
}
/* Standing up along an edge at the side, and among others across the top or the bottom. */
.upright .tab,
.lying.folded .tab {
	flex-direction: column;
	width: var(--tab-width);
	height: var(--tab-height);
	padding-block: 8px;
}
.lying:not(.folded) .tab {
	width: var(--tab-height);
	height: var(--tab-width);
	padding-inline: 8px;
}
.upright.back .tab {
	top: auto;
	bottom: 0;
}
.right .tab,
.lying.back:not(.folded) .tab {
	right: 0;
	left: auto;
}
.bottom .tab {
	top: auto;
	bottom: 0;
}
.tab:hover {
	color: var(--tq-color-text);
}
.tab-icon {
	flex: none;
	font-size: 18px;
}
.tab-label {
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
.upright .tab-label,
.lying.folded .tab-label {
	writing-mode: vertical-rl;
}
.open .tab,
.upright.folded .tab {
	opacity: 0;
	pointer-events: none;
}
/* As wide as it will be, so that nothing inside reflows as it grows. */
.body {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-height: 0;
	width: var(--panel-width);
	opacity: 0;
	scale: 0.96;
	transition:
		opacity var(--ease),
		scale var(--ease);
}
.lying.fills .body {
	width: 100%;
}
/* It goes in toward where it folds away to, the corner that the tab is in. */
.left .body,
.top.forward .body {
	transform-origin: left top;
}
.right .body,
.top.back .body {
	transform-origin: right top;
}
.left.back .body,
.bottom.forward .body {
	transform-origin: left bottom;
}
.right.back .body,
.bottom.back .body {
	transform-origin: right bottom;
}
.fitting .body {
	flex: 0 1 auto;
}
.open .body,
.upright.folded .body {
	opacity: 1;
	scale: 1;
}
/* Folded, there is nothing to it but its header. */
.folded :is(.content, .below-tabs) {
	display: none;
}
.upright.folded .header {
	padding-bottom: 6px;
}
.header {
	display: flex;
	flex-shrink: 0;
	gap: var(--tq-gap-related);
	align-items: center;
	justify-content: space-between;
	padding: 6px 6px 0;
	cursor: grab;
	touch-action: none;
}
/* It is on the side that it folds away to. */
.left .toggle {
	order: -1;
}
.left .header {
	justify-content: flex-start;
}
.strip {
	display: flex;
	gap: 2px;
	min-width: 0;
	overflow: hidden;
}
.strip-tab {
	display: flex;
	flex: none;
	gap: var(--tq-gap-related);
	align-items: center;
	height: 24px;
	padding-inline: 6px;
	border: none;
	background: none;
	color: var(--tq-color-text-mute);
	cursor: pointer;
}
.strip-tab:hover {
	color: var(--tq-color-text);
}
/* As the tabs of files say which one it is, which there is no need for with only the one. */
.strip-tab.active {
	box-shadow: inset 0 -2px 0 currentColor;
	color: var(--tq-color-text);
}
.strip.alone .strip-tab {
	box-shadow: none;
	cursor: inherit;
}
.strip-tab.active .strip-label {
	font-weight: 600;
}
/* What is small is one row: its icon to take it by, what is in it, and what there is to do with it. */
.body.inline {
	flex-direction: row;
	align-items: flex-start;
	/* Within the line around it, for what is in it to be as far from one side as from the other. */
	width: calc(var(--panel-width) - 2px);
	cursor: grab;
	touch-action: none;
}
.body.inline > .header {
	display: contents;
}
.body.inline .strip {
	flex: none;
	order: 0;
	margin: 6px 0 6px 4px;
}
.body.inline .strip-tab {
	/* No wider than the one line of dots it is. */
	width: 12px;
	height: 32px;
	padding-inline: 0;
	justify-content: center;
	cursor: grab;
}
.body.inline > .content {
	flex: 1 1 0;
	order: 1;
	min-width: 0;
	padding: 6px;
}
/* With nothing that scrolls in it, there is no room to keep for a bar at its side. */
.body.inline > .content > :deep(*) {
	margin-right: 0;
}
.body.inline .toggle.close {
	order: 2;
	margin: 10px 4px 6px 0;
}
.body.inline .grip {
	color: var(--tq-color-text-mute);
}
/* Across, where it is above what is in it rather than beside it. */
.body.inline.narrow .grip {
	rotate: 90deg;
}
.body.inline.narrow .strip-tab {
	width: 32px;
	height: 12px;
}
/* Too narrow for that, they go one above another. */
.body.inline.narrow {
	flex-direction: column;
	align-items: center;
}
.body.inline.narrow .strip {
	margin: 4px 0 0;
}
.body.inline.narrow > .content {
	flex: 0 1 auto;
	align-self: stretch;
	padding-block: 2px;
}
.body.inline.narrow .toggle.close {
	margin: 0 0 4px;
}
/* By itself, what is small says what it is by its icon alone. */
.strip.compact .strip-label {
	display: none;
}
/* With no button to fold it away beside it, what there is to do with it is at the far end. */
.header > .strip.compact ~ .toggle.close {
	margin-inline-start: auto;
}
/* As wide as it is when bold, whether it is or not, so that the tabs stay where they are. */
.strip-label {
	display: inline-grid;
}
.strip-label::after {
	content: attr(data-label);
	visibility: hidden;
	overflow: hidden;
	height: 0;
	font-weight: 600;
}
.alert {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--tq-color-error);
}
.toggle {
	flex: none;
}
/* Closing is at the far end, whichever side it folds away to, next to that where it can be. */
.close,
.left .close {
	order: 1;
}
.header > .toggle:not(.close),
.left .close {
	margin-inline-start: auto;
}
.left .header > .toggle:not(.close) {
	margin-inline-start: 0;
}
.fitting .content {
	flex: 0 1 auto;
}
.content {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	overflow: hidden;
	min-height: 0;
	padding: var(--tq-pane-padding);
	/* The bar has the padding on this side for itself, whether it is there or not, and
	stays off the edge. */
	padding-right: 2px;
}
.content > :deep(*) {
	min-height: 0;
}
/*
 * What goes on past the top or the bottom of what scrolls fades away there, and not where it ends:
 * how far each fade goes is by how far it is scrolled, which is nothing where it does not scroll.
 */
@property --fade-top {
	syntax: '<length>';
	inherits: false;
	initial-value: 0px;
}
@property --fade-bottom {
	syntax: '<length>';
	inherits: false;
	initial-value: 0px;
}
.content :deep(.TqScrollArea) {
	scrollbar-gutter: stable;
	mask-image: linear-gradient(
		to bottom,
		transparent,
		#000 var(--fade-top),
		#000 calc(100% - var(--fade-bottom)),
		transparent
	);
	animation:
		fade-top linear both,
		fade-bottom linear both;
	animation-timeline: scroll(self), scroll(self);
	animation-range:
		0px 24px,
		calc(100% - 24px) 100%;
}
@keyframes fade-top {
	from {
		--fade-top: 0px;
	}
	to {
		--fade-top: 20px;
	}
}
@keyframes fade-bottom {
	from {
		--fade-bottom: 20px;
	}
	to {
		--fade-bottom: 0px;
	}
}
.content :deep(.TqScrollArea)::-webkit-scrollbar {
	width: calc(var(--tq-pane-padding) - 2px);
}
.content :deep(.TqScrollArea)::-webkit-scrollbar-thumb {
	border: 2px solid transparent;
	border-radius: 9999px;
	background: var(--tq-color-border) padding-box;
}
.content > :not(:has(.TqScrollArea), .TqScrollArea) {
	margin-right: calc(var(--tq-pane-padding) - 2px);
}
</style>
