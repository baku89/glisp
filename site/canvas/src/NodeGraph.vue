<script setup lang="ts">
import type { TypeValue } from '@glisp/lang'
import { colorOfType, markOfType, type TypeMark } from '@glisp/tweeq/typeColor'
import { useElementSize, useEventListener } from '@vueuse/core'
import { displayedAs } from '@glisp/tweeq/numberField'
import { Icon } from 'tweeq/Icon'
import { InputCheckbox } from 'tweeq/InputCheckbox'
import { InputColor } from 'tweeq/InputColor'
import { InputNumber } from 'tweeq/InputNumber'
import { InputBind } from 'tweeq/InputBind'
import { InputString } from 'tweeq/InputString'
import { InputVec } from 'tweeq/InputVec'
import { useThemeStore } from 'tweeq/stores/theme'
import { type TooltipValue, vTooltip } from 'tweeq/Tooltip'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'

import {
	type Graph,
	type GraphEdge,
	type GraphNode,
	HEADER_HEIGHT,
	HEAD,
	heightOf,
	inputPort,
	linesOf,
	MORE,
	NODE_WIDTH,
	outputPort,
	ROW_HEIGHT,
	type Vec,
	widthOf,
} from './nodeGraph'

/**
 * A let-block drawn as nodes and the wires between them. What is here is only how it looks
 * and what the pointer means: every change is said to what holds this, which has the program.
 */
const props = defineProps<{
	graph: Graph
	/** The nodes that are selected, by key. */
	selected: readonly string[]
	/** An icon for a node, over what it says of itself. */
	iconOf?: (node: GraphNode) => string | null
	/** What to say of a type where the pointer rests on a port or a wire of it. */
	tipOf?: (type: TypeValue | null) => TooltipValue
	/** Something is being chosen to add, as `add` asked: a wire that it is to go at the end of stays where it is until then. */
	adding?: boolean
}>()

const emit = defineEmits<{
	select: [keys: readonly string[]]
	/** Nodes have been let go of at these places. */
	move: [places: ReadonlyMap<string, Vec>]
	/** Copies of nodes have been let go of at these places, and the nodes are where they were. */
	copy: [places: ReadonlyMap<string, Vec>]
	/** A wire now goes from `from` into `to`, in place of `was` if it was picked up from there. */
	wire: [from: string, to: { key: string; input: string | null } | null, was: { key: string; input: string | null } | null]
	remove: [keys: readonly string[]]
	/**
	 * Something is to be added at a place in the graph, asked for at a place on screen: onto a wire,
	 * if one is selected, or at the end of one that is being pulled, out of a node or back out of an input.
	 */
	add: [at: Vec, screen: Vec, onto: GraphEdge | null, wire: WireEnd | null]
	/** A menu is asked for on a node, or on one of what goes into it. */
	menu: [key: string, screen: Vec, input: string | null]
	/** What is written in an input of a node, or as the node itself with null, is to be this. */
	set: [key: string, input: string | null, value: number | string | boolean | readonly number[]]
	/** The node is to be called this. */
	rename: [key: string, name: string]
	/** One more of what the node takes any number of, as it starts. */
	grow: [key: string]
}>()

/** The end of a wire that is being pulled: the node it comes out of, or the input it goes into. */
export type WireEnd = { readonly from: string } | { readonly to: { readonly key: string; readonly input: string | null } }

const theme = useThemeStore()
/** A port or a wire of `type`, in the color its values have in code. Without one, it is as plain as before. */
const tinted = (type: TypeValue | null): { '--type'?: string } => {
	const color = colorOfType(type, theme.monacoTheme.rules)
	return color === undefined ? {} : { '--type': color }
}
/** What kind of thing goes through a port or along a wire of `type`: a value, many, a function, or what holds another. */
const markOf = (type: TypeValue | null): TypeMark => markOfType(type, theme.monacoTheme.rules)
/** The colors of a port or a wire, by what kind of thing goes through it: what a function takes and gives, or else its one color. */
function marked(type: TypeValue | null): Record<string, string> {
	const mark = markOf(type)
	if (mark.kind === 'function') {
		return { ...(mark.takes === undefined ? {} : { '--takes': mark.takes }), ...(mark.gives === undefined ? {} : { '--gives': mark.gives }) }
	}
	return mark.color === undefined ? {} : { '--type': mark.color }
}
/** The class of a port or a wire, by what kind of thing goes through it. */
const kindOf = (type: TypeValue | null): string => `kind-${markOf(type).kind}`

const MIN_ZOOM = 0.15
const MAX_ZOOM = 2.5
const FIT_MARGIN = 40
/** A press does nothing but press, until it has gone this far. */
const DRAG_FROM = 3

const $root = useTemplateRef<HTMLElement>('$root')
const { width, height } = useElementSize($root)
const pan = ref<Vec>([FIT_MARGIN, FIT_MARGIN])
const zoom = ref(1)

/** How far apart the dots behind the nodes are, in the graph. */
const GRID = 20
/** On screen they are no nearer than this: further out, only every other one is left, and so on. */
const GRID_NEAREST = 12
/** The dots, which go with the graph as it is moved and are as far apart as it is near. */
const grid = computed(() => {
	const step = GRID * zoom.value * 2 ** Math.max(0, Math.ceil(Math.log2(GRID_NEAREST / (GRID * zoom.value))))
	return {
		backgroundSize: `${step}px ${step}px`,
		backgroundPosition: `${pan.value[0] - step / 2}px ${pan.value[1] - step / 2}px`,
	}
})

/** Where nodes being dragged are for now, which the program only hears of when they are let go of. */
const held = ref<ReadonlyMap<string, Vec>>(new Map())
/** While nodes are dragged with Option held, they stay where they are, and copies of them go instead. */
const copying = ref(false)
/** What a copy being dragged goes by, until it is let go of and has a name of its own. */
const COPY = ' copy'
/** A node that there can be another of: one that has a name, which what a block comes to has none of. */
const canCopy = (key: string): boolean => key.startsWith('binding:')
const nodes = computed(() => {
	const moved = held.value
	if (!copying.value) return props.graph.nodes.map(node => ({ ...node, at: moved.get(node.key) ?? node.at }))
	const copies = props.graph.nodes.flatMap(node => {
		const at = moved.get(node.key)
		return at !== undefined && canCopy(node.key) ? [{ ...node, key: `${node.key}${COPY}`, at }] : []
	})
	return [...props.graph.nodes, ...copies]
})
const byKey = computed(() => new Map(nodes.value.map(node => [node.key, node])))

/** A wire being pulled, from a node to wherever the pointer is. */
const pulling = ref<{ readonly from: string; readonly to: Vec; readonly was: { key: string; input: string | null } | null } | null>(null)
/** Where a wire being pulled would go in, if it were let go of now. */
const over = ref<{ readonly key: string; readonly input: string | null } | null>(null)

/** A wire being pulled the other way, out of an input, to a node for it to come from. */
const pullingBack = ref<{ readonly key: string; readonly input: string | null; readonly from: Vec } | null>(null)
/** The node that wire would come from, if it were let go of now. */
const overNode = ref<string | null>(null)

const toGraph = (clientX: number, clientY: number): Vec => {
	const rect = $root.value!.getBoundingClientRect()
	return [(clientX - rect.left - pan.value[0]) / zoom.value, (clientY - rect.top - pan.value[1]) / zoom.value]
}

/** A wire as a curve that leaves and arrives going across. */
function curve([x1, y1]: Vec, [x2, y2]: Vec): string {
	const reach = Math.max(30, Math.abs(x2 - x1) / 2)
	return `M${x1} ${y1} C${x1 + reach} ${y1} ${x2 - reach} ${y2} ${x2} ${y2}`
}

const wires = computed(() =>
	props.graph.edges.flatMap(edge => {
		const [from, to] = [byKey.value.get(edge.from), byKey.value.get(edge.to)]
		if (from === undefined || to === undefined) return []
		// The one being pulled away shows where the pointer has it, and not where it was.
		const was = pulling.value?.was
		if (was && was.key === edge.to && was.input === edge.input && pulling.value!.from === edge.from) return []
		const [start, end] = [outputPort(from), inputPort(to, edge.input)]
		return [{ edge, type: from.type, comes: from.comes, start, end, d: curve(start, end) }]
	})
)
const pulled = computed(() => {
	const back = pullingBack.value
	const into = back === null ? undefined : byKey.value.get(back.key)
	if (back !== null && into !== undefined) {
		const from = overNode.value === null ? undefined : byKey.value.get(overNode.value)
		const type = into.inputs.find(({ key }) => key === back.input)?.type ?? into.type
		return { type, d: curve(from === undefined ? back.from : outputPort(from), inputPort(into, back.input)) }
	}
	const from = pulling.value === null ? undefined : byKey.value.get(pulling.value.from)
	return from === undefined ? null : { type: from.type, d: curve(outputPort(from), pulling.value!.to) }
})

/**
 * What is said of a port or a wire that is pointed at: what kind of thing goes there, and what
 * is there now, where that is something written, in place of what the kind is for.
 */
function tip(type: TypeValue | null, comes: string | null): TooltipValue {
	const of = props.tipOf?.(type)
	if (comes === null) return of
	if (of === undefined) return comes
	return typeof of === 'string' ? { title: of, description: comes } : { ...of, description: comes }
}

/** What each of what is spread into an input is called: on from its number, where it goes by one, or else its name and which of it. */
const spreadLabel = (label: string, i: number): string => (/^\d+$/.test(label) ? String(Number(label) + i) : `${label} ${i + 1}`)

/** A name for the gradient of a wire, that no other has. */
const gradientId = (edge: GraphEdge): string => `wire-${idOf(edge)}`.replace(/[^\w-]/g, '_')

const idOf = (edge: GraphEdge): string => `${edge.from}>${edge.to}>${edge.input}`
/** The wire that is selected, which is not a row of the program, so is only known of here. */
const chosenWire = ref<string | null>(null)
const chosenEdge = computed(() => props.graph.edges.find(edge => idOf(edge) === chosenWire.value) ?? null)
// A node selected is what is selected, and not a wire as well.
watch(
	() => props.selected,
	selected => {
		if (selected.length > 0) chosenWire.value = null
	}
)
function pressWire(event: PointerEvent, edge: GraphEdge): void {
	if (event.button !== 0) return
	event.stopPropagation()
	$root.value?.focus()
	emit('select', [])
	chosenWire.value = idOf(edge)
}

/** How long the view takes to go to where all of the graph is in it. */
const FIT_FOR = 260
let fitting = 0

/** The view with all of the graph in it: at once, or going there, for it to be seen where it went. */
function fit(animated = false): void {
	const all = props.graph.nodes
	if (all.length === 0 || width.value === 0) return
	const left = Math.min(...all.map(({ at }) => at[0]))
	const top = Math.min(...all.map(({ at }) => at[1]))
	const right = Math.max(...all.map(node => node.at[0] + widthOf(node)))
	const bottom = Math.max(...all.map(node => node.at[1] + heightOf(node)))
	const scale = Math.min(1, (width.value - FIT_MARGIN * 2) / (right - left), (height.value - FIT_MARGIN * 2) / (bottom - top))
	const toZoom = Math.max(MIN_ZOOM, scale)
	const toPan: Vec = [
		(width.value - (right - left) * toZoom) / 2 - left * toZoom,
		(height.value - (bottom - top) * toZoom) / 2 - top * toZoom,
	]
	cancelAnimationFrame(fitting)
	if (!animated) {
		zoom.value = toZoom
		pan.value = toPan
		return
	}
	const [fromZoom, fromPan, began] = [zoom.value, pan.value, performance.now()]
	const step = (now: number): void => {
		const t = Math.min(1, (now - began) / FIT_FOR)
		// Fast at first and slowing into place.
		const k = 1 - (1 - t) ** 3
		// By how many times nearer, so that it is as fast to the eye all the way.
		zoom.value = fromZoom * (toZoom / fromZoom) ** k
		pan.value = [fromPan[0] + (toPan[0] - fromPan[0]) * k, fromPan[1] + (toPan[1] - fromPan[1]) * k]
		if (t < 1) fitting = requestAnimationFrame(step)
	}
	fitting = requestAnimationFrame(step)
}
defineExpose({ fit })

// Once there is room to show it in, and not again, as where it is looked at from is then the user's.
let fitted = false
watch([width, () => props.graph.nodes.length], () => {
	if (fitted || width.value === 0 || props.graph.nodes.length === 0) return
	fitted = true
	fit()
})

function onWheel(event: WheelEvent): void {
	// Where it is looked at from is the user's again, wherever it was going.
	cancelAnimationFrame(fitting)
	if (!event.ctrlKey && !event.metaKey) {
		pan.value = [pan.value[0] - event.deltaX, pan.value[1] - event.deltaY]
		return
	}
	const rect = $root.value!.getBoundingClientRect()
	const [x, y] = [event.clientX - rect.left, event.clientY - rect.top]
	const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom.value * Math.exp(-event.deltaY * 0.01)))
	const by = next / zoom.value
	pan.value = [x - (x - pan.value[0]) * by, y - (y - pan.value[1]) * by]
	zoom.value = next
}

/** Follows the pointer from a press until it is let go of, wherever it goes. */
function follow(event: PointerEvent, move: (move: PointerEvent) => void, up: (up: PointerEvent, dragged: boolean) => void): void {
	const { clientX, clientY, pointerId } = event
	let dragged = false
	const onMove = (moved: PointerEvent) => {
		if (moved.pointerId !== pointerId) return
		if (!dragged && Math.hypot(moved.clientX - clientX, moved.clientY - clientY) < DRAG_FROM) return
		dragged = true
		move(moved)
	}
	const onUp = (ended: PointerEvent) => {
		if (ended.pointerId !== pointerId) return
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onUp)
		up(ended, dragged && ended.type === 'pointerup')
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onUp)
}

function pressBackground(event: PointerEvent): void {
	if (event.button !== 0 && event.button !== 1) return
	$root.value?.focus()
	const from = pan.value
	follow(
		event,
		move => (pan.value = [from[0] + move.clientX - event.clientX, from[1] + move.clientY - event.clientY]),
		(_, dragged) => {
			if (dragged || event.button !== 0) return
			chosenWire.value = null
			emit('select', [])
		}
	)
}

function pressNode(event: PointerEvent, node: GraphNode): void {
	if (event.button !== 0) return
	$root.value?.focus()
	const already = props.selected.includes(node.key)
	const picked = event.shiftKey
		? already
			? props.selected.filter(key => key !== node.key)
			: [...props.selected, node.key]
		: already
			? props.selected
			: [node.key]
	if (picked !== props.selected) emit('select', picked)
	const moving = props.graph.nodes.filter(({ key }) => picked.includes(key))
	// Option says at once, held or let go of at any time while they are dragged, whether copies go instead.
	const onOption = (key: KeyboardEvent): void => {
		if (key.key === 'Alt' && held.value.size > 0) copying.value = key.type === 'keydown'
	}
	window.addEventListener('keydown', onOption)
	window.addEventListener('keyup', onOption)
	follow(
		event,
		move => {
			const by: Vec = [(move.clientX - event.clientX) / zoom.value, (move.clientY - event.clientY) / zoom.value]
			held.value = new Map(moving.map(({ key, at }) => [key, [at[0] + by[0], at[1] + by[1]]]))
			copying.value = move.altKey
		},
		(_, dragged) => {
			window.removeEventListener('keydown', onOption)
			window.removeEventListener('keyup', onOption)
			const places = held.value
			const copies = new Map([...places].filter(([key]) => canCopy(key)))
			if (dragged && copying.value && copies.size > 0) emit('copy', copies)
			else if (dragged && !copying.value && places.size > 0) emit('move', places)
			else if (!dragged && !event.shiftKey && already && props.selected.length > 1) emit('select', [node.key])
			// Until the program says the same, so that they do not go back for a moment.
			requestAnimationFrame(() => {
				held.value = new Map()
				copying.value = false
			})
		}
	)
}

/** Where a wire would go in at a place on screen: an input that shows, or a node that has none. */
function inputAt(clientX: number, clientY: number): { key: string; input: string | null } | null {
	const under = document.elementFromPoint(clientX, clientY)
	const at = under?.closest<HTMLElement>('[data-node]')
	if (!at || !$root.value?.contains(at)) return null
	const key = at.dataset.node!
	const input = under?.closest<HTMLElement>('[data-input]')?.dataset.input ?? null
	if (input !== null) return { key, input }
	const node = byKey.value.get(key)
	// Where the graph ends takes the one thing it takes, wherever on it a wire is let go of.
	if (node?.result) return { key, input: node.inputs[0]!.key }
	return node?.inputs.length === 0 ? { key, input: null } : null
}

/** A wire being pulled: out of a node, perhaps off of the input it went into, or back out of an input. */
type Pull =
	| { readonly kind: 'out'; readonly from: string; readonly was: { key: string; input: string | null } | null }
	| { readonly kind: 'in'; readonly key: string; readonly input: string | null }

/** The wire that is being pulled now, by a press that is held or after a click that let go of it. */
let current: Pull | null = null
/** What a wire that follows the pointer with nothing held is listening by, to stop. */
let unstick: (() => void) | null = null

/** The wire being pulled has its end at a place on screen, and what is there is what it would go into. */
function pullTo(wire: Pull, clientX: number, clientY: number): void {
	if (wire.kind === 'out') {
		pulling.value = { from: wire.from, to: toGraph(clientX, clientY), was: wire.was }
		const target = inputAt(clientX, clientY)
		over.value = target !== null && target.key !== wire.from ? target : null
		return
	}
	pullingBack.value = { key: wire.key, input: wire.input, from: toGraph(clientX, clientY) }
	const source = sourceAt(clientX, clientY)
	overNode.value = source !== wire.key ? source : null
}

/** No wire is being pulled any more, and nothing came of it. */
function endPull(): void {
	unstick?.()
	unstick = current = null
	parked = false
	pulling.value = over.value = pullingBack.value = overNode.value = null
}

/** The wire being pulled is left where it is, following nothing, while what goes at its end is chosen. */
let parked = false
function park(): void {
	unstick?.()
	unstick = current = null
	over.value = overNode.value = null
	parked = true
}
// Once that is chosen, or given up, the wire is what the program says, or gone.
watch(
	() => props.adding,
	adding => {
		if (!adding && parked) endPull()
	}
)

/**
 * The wire is let go of where it is: wired to what is there. One that was dragged off of an input
 * and dropped on nothing is taken off, and one that was only clicked stays as it was.
 */
function letGo(wire: Pull, dropped: boolean): void {
	const [target, source] = [over.value, overNode.value]
	endPull()
	if (wire.kind === 'in') {
		if (source !== null) emit('wire', source, { key: wire.key, input: wire.input }, null)
		return
	}
	const { from, was } = wire
	if (target !== null && was !== null && target.key === was.key && target.input === was.input) return
	if (target !== null || (dropped && was !== null)) emit('wire', from, target, was)
}

/**
 * The wire goes on following the pointer with nothing held, as its port was clicked and not
 * dragged from: until a click on what it is to be wired to, or anywhere else, or ESC, which ends it.
 */
function stick(wire: Pull, clientX: number, clientY: number): void {
	pullTo(wire, clientX, clientY)
	const onMove = (move: PointerEvent): void => pullTo(wire, move.clientX, move.clientY)
	const onDown = (down: PointerEvent): void => {
		// A click in a list of what to add, which TAB brings up, is not a click on the graph.
		if (!$root.value?.contains(down.target as Node)) return endPull()
		down.preventDefault()
		down.stopPropagation()
		// What the click would have meant to what it was on, it does not mean.
		window.addEventListener('click', click => click.stopPropagation(), { capture: true, once: true })
		pullTo(wire, down.clientX, down.clientY)
		letGo(wire, false)
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerdown', onDown, { capture: true })
	unstick = () => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerdown', onDown, { capture: true })
	}
}

/** A press on a port: a wire is pulled from it for as long as it is held, or, if it is only clicked, until the next click. */
function begin(event: PointerEvent, wire: Pull): void {
	if (event.button !== 0) return
	event.stopPropagation()
	$root.value?.focus()
	endPull()
	current = wire
	follow(
		event,
		move => {
			if (current === wire) pullTo(wire, move.clientX, move.clientY)
		},
		(up, dragged) => {
			// Something else has become of it since, as TAB asks for a node to go at its end.
			if (current !== wire) return
			if (dragged) letGo(wire, true)
			else if (up.type === 'pointerup') stick(wire, up.clientX, up.clientY)
			else endPull()
		}
	)
}

const pull = (event: PointerEvent, from: string, was: { key: string; input: string | null } | null): void => begin(event, { kind: 'out', from, was })

/** The wire into an input, to take hold of by its end there. */
const wireInto = (key: string, input: string | null): GraphEdge | undefined =>
	props.graph.edges.find(edge => edge.to === key && edge.input === input)

/** A node that has a name, to be referred to by, under a place on screen. */
function sourceAt(clientX: number, clientY: number): string | null {
	const at = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-node]')
	if (!at || !$root.value?.contains(at)) return null
	const node = byKey.value.get(at.dataset.node!)
	return node === undefined || node.name === null ? null : node.key
}

/** From an input with nothing wired into it, to the node it is to come from. */
const pullBack = (event: PointerEvent, key: string, input: string | null): void => begin(event, { kind: 'in', key, input })

function pressInput(event: PointerEvent, key: string, input: string | null): void {
	const edge = wireInto(key, input)
	if (edge !== undefined) pull(event, edge.from, { key, input })
	else pullBack(event, key, input)
}

/** Whether a wire goes out of a node to anything. */
const isSource = (key: string): boolean => props.graph.edges.some(edge => edge.from === key)

/** Where the pointer is over this, for what a key adds to go there. */
let pointer: Vec | null = null
function track(event: PointerEvent | null): void {
	pointer = event === null ? null : [event.clientX, event.clientY]
}
function onKey(event: KeyboardEvent): void {
	if ((event.target as Element).closest('input, textarea, [contenteditable]')) return
	if (event.key === 'Escape' && current !== null) {
		event.preventDefault()
		event.stopPropagation()
		endPull()
		return
	}
	if (event.key === 'Tab' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
		event.preventDefault()
		event.stopPropagation()
		const rect = $root.value!.getBoundingClientRect()
		const screen: Vec = pointer ?? [rect.left + rect.width / 2, rect.top + rect.height / 2]
		// While a wire is pulled, what is added goes at the end of it: only what it can be wired to is asked for.
		if (current !== null) {
			const end: WireEnd = current.kind === 'out' ? { from: current.from } : { to: { key: current.key, input: current.input } }
			// Its end is where the pointer is, which is where what is added goes.
			pullTo(current, screen[0], screen[1])
			park()
			emit('add', toGraph(screen[0], screen[1]), screen, null, end)
			return
		}
		const onto = chosenEdge.value
		const [from, to] = onto === null ? [] : [byKey.value.get(onto.from), byKey.value.get(onto.to)]
		// What goes on a wire goes halfway along it.
		if (onto !== null && from && to) {
			const [[x1, y1], [x2, y2]] = [outputPort(from), inputPort(to, onto.input)]
			const rect = $root.value!.getBoundingClientRect()
			const middle: Vec = [(x1 + x2) / 2, (y1 + y2) / 2]
			emit('add', [middle[0] - NODE_WIDTH / 2, middle[1]], [rect.left + pan.value[0] + middle[0] * zoom.value, rect.top + pan.value[1] + middle[1] * zoom.value], onto, null)
			return
		}
		emit('add', toGraph(screen[0], screen[1]), screen, null, null)
		return
	}
	if ((event.key === 'Delete' || event.key === 'Backspace') && chosenEdge.value !== null) {
		event.preventDefault()
		event.stopPropagation()
		const { from, to, input } = chosenEdge.value
		chosenWire.value = null
		emit('wire', from, null, { key: to, input })
		return
	}
	if ((event.key === 'Delete' || event.key === 'Backspace') && props.selected.length > 0) {
		event.preventDefault()
		event.stopPropagation()
		emit('remove', props.selected)
	}
}

/** The node whose name is being written, and what has been written of it so far. */
const naming = ref<{ readonly key: string; readonly text: string } | null>(null)
const $naming = useTemplateRef<HTMLInputElement[]>('$naming')
function startNaming(node: GraphNode): void {
	if (node.result) return
	naming.value = { key: node.key, text: node.name ?? '' }
	void nextTick(() => {
		$naming.value?.[0]?.focus()
		$naming.value?.[0]?.select()
	})
}
/** What was written is what it is called, unless that is nothing or what it was. */
function endNaming(keep: boolean): void {
	const now = naming.value
	if (now === null) return
	naming.value = null
	const [name, was] = [now.text.trim(), byKey.value.get(now.key)?.name]
	if (keep && name !== '' && name !== was) emit('rename', now.key, name)
	$root.value?.focus()
}

onBeforeUnmount(endPull)

// ENTER on the one node that is selected is to call it something else, here where it is: before a
// list of rows hears of it, which would have the row of the node renamed where it is listed.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		if (event.key !== 'Enter' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.isComposing) return
		const active = document.activeElement
		if (naming.value !== null || active === null || !$root.value?.contains(active) || active.matches('input, textarea, [contenteditable]')) return
		const [key, ...more] = props.selected
		const node = key === undefined || more.length > 0 ? undefined : byKey.value.get(key)
		if (node === undefined || node.result) return
		event.preventDefault()
		event.stopImmediatePropagation()
		startNaming(node)
	},
	{ capture: true }
)

const iconFor = (node: GraphNode): string =>
	node.result ? 'ph:flag-fill' : (props.iconOf?.(node) ?? node.icon ?? (node.fn === null ? 'ph:circle-dashed' : 'mdi:function-variant'))
const isOver = (key: string, input: string | null): boolean => over.value?.key === key && over.value.input === input
</script>

<template>
	<div
		ref="$root"
		class="NodeGraph"
		:class="{ pulling: pulling !== null || pullingBack !== null }"
		:style="grid"
		tabindex="0"
		@wheel.prevent="onWheel"
		@pointerdown.self="pressBackground"
		@pointermove="track($event)"
		@pointerleave="track(null)"
		@keydown="onKey"
		@contextmenu.prevent
	>
		<svg class="wires" @pointerdown="pressBackground">
			<g :transform="`translate(${pan[0]} ${pan[1]}) scale(${zoom})`">
				<g
					v-for="{ edge, type, comes, start, end, d } in wires"
					:key="idOf(edge)"
					class="wire"
					:class="[kindOf(type), { selected: selected.includes(edge.from) || selected.includes(edge.to), chosen: chosenWire === idOf(edge) }]"
					:style="marked(type)"
				>
					<!-- A function's goes from the color of what it takes to that of what it gives, along it. -->
					<defs v-if="markOf(type).kind === 'function'">
						<linearGradient :id="gradientId(edge)" gradientUnits="userSpaceOnUse" :x1="start[0]" :y1="start[1]" :x2="end[0]" :y2="end[1]">
							<stop offset="0" class="takes" />
							<stop offset="1" class="gives" />
						</linearGradient>
					</defs>
					<!-- Wider than it looks, to be pressed. -->
					<path v-tooltip="tip(type, comes)" class="hit" :d="d" @pointerdown="pressWire($event, edge)" />
					<!-- What holds another is that one's line, in a casing of its own. -->
					<path v-if="markOf(type).kind === 'holds'" class="casing" :d="d" />
					<path class="line" :d="d" :style="markOf(type).kind === 'function' ? { stroke: `url(#${gradientId(edge)})` } : undefined" />
					<path v-if="markOf(type).kind === 'many'" class="between" :d="d" />
				</g>
				<g v-if="pulled" class="wire pulled" :class="kindOf(pulled.type)" :style="marked(pulled.type)">
					<path v-if="markOf(pulled.type).kind === 'holds'" class="casing" :d="pulled.d" />
					<path class="line" :d="pulled.d" />
					<path v-if="markOf(pulled.type).kind === 'many'" class="between" :d="pulled.d" />
				</g>
			</g>
		</svg>
		<div class="nodes" :style="{ transform: `translate(${pan[0]}px, ${pan[1]}px) scale(${zoom})` }">
			<div
				v-for="node in nodes"
				:key="node.key"
				class="node"
				:class="{
					selected: selected.includes(node.key),
					result: node.result,
					over: isOver(node.key, null),
					source: overNode === node.key,
					alias: node.alias,
					unwired: node.alias && wireInto(node.key, null) === undefined,
					vector: node.vector,
				}"
				:style="{
					left: `${node.at[0]}px`,
					top: `${node.at[1]}px`,
					width: `${widthOf(node)}px`,
					height: `${heightOf(node)}px`,
					...(node.alias ? tinted(node.type) : {}),
				}"
				:data-node="node.key"
				@pointerdown="pressNode($event, node)"
				@contextmenu.prevent="emit('menu', node.key, [$event.clientX, $event.clientY], ($event.target as Element).closest<HTMLElement>('[data-input]')?.dataset.input ?? null)"
			>
				<!-- What it is called is outside of it, above: what is in it is what it is. -->
				<input
					v-if="naming?.key === node.key"
					ref="$naming"
					class="name naming"
					:value="naming.text"
					spellcheck="false"
					aria-label="Name"
					@input="naming = { key: node.key, text: ($event.target as HTMLInputElement).value }"
					@pointerdown.stop
					@keydown.stop
					@keydown.enter.prevent="endNaming(true)"
					@keydown.esc.prevent="endNaming(false)"
					@blur="endNaming(true)"
				/>
				<button
					v-else-if="!node.result"
					v-tooltip="node.name === null ? 'Give it a name' : 'Rename'"
					class="name"
					:class="{ unnamed: node.name === null }"
					@pointerdown.stop
					@click="startNaming(node)"
				>
					{{ node.name ?? 'unnamed' }}
				</button>
				<!-- What is only another name is a dot, with nothing in it: the wire goes through. -->
				<template v-if="!node.alias">
				<header class="head" :style="{ height: `${HEADER_HEIGHT}px` }" :data-input="node.head === null ? undefined : HEAD">
					<!-- What it calls: a function, which another node can be wired into. -->
					<span
						v-if="node.head !== null"
						v-tooltip="tip(node.head.type, null)"
						class="port in callee kind-function"
						:class="{ wired: node.head.from !== null }"
						:style="marked(node.head.type)"
						@pointerdown.stop="pressInput($event, node.key, HEAD)"
					/>
					<Icon class="icon" :icon="iconFor(node)" />
					<span class="title">{{ node.title ?? (node.name === null ? 'Result' : 'Value') }}</span>
				</header>
				<div
					v-for="(input, index) in node.inputs"
					:key="input.key"
					class="row"
					:class="{
						over: isOver(node.key, input.key),
						wired: input.from !== null,
						grows: input.grows,
						'grows-first': input.grows && !node.inputs[index - 1]?.grows,
						'grows-on': input.grows && (node.inputs[index + 1]?.grows || (index === node.inputs.length - 1 && node.more !== null)),
					}"
					:style="{ height: `${ROW_HEIGHT * linesOf(input)}px` }"
					:data-input="input.key"
				>
					<!-- What is spread into it is a capsule as long as all that it spreads, with a dot for each. -->
					<span
						v-if="input.spread !== null"
						v-tooltip="tip(input.type, input.comes)"
						class="port in spread"
						:class="{ wired: wireInto(node.key, input.key) !== undefined }"
						:style="{ ...marked(input.type), height: `${ROW_HEIGHT * (linesOf(input) - 1) + 12}px` }"
						@pointerdown.stop="pressInput($event, node.key, input.key)"
					>
						<span v-for="(_, i) in input.spread" :key="i" class="spread-dot" :style="{ top: `${ROW_HEIGHT * i + 6}px` }" />
					</span>
					<span
						v-else
						v-tooltip="tip(input.type, input.comes)"
						class="port in"
						:class="[kindOf(input.type), { wired: wireInto(node.key, input.key) !== undefined, nested: input.nested }]"
						:style="marked(input.type)"
						@pointerdown.stop="pressInput($event, node.key, input.key)"
					/>
					<template v-if="input.spread !== null">
						<span class="label spread-lines">
							<span v-for="(_, i) in input.spread" :key="i" :style="{ height: `${ROW_HEIGHT}px` }">{{ spreadLabel(input.label, i) }}</span>
						</span>
						<span class="value spread-lines">
							<span v-for="(each, i) in input.spread" :key="i" :style="{ height: `${ROW_HEIGHT}px` }">{{ each }}</span>
						</span>
					</template>
					<span v-else class="label">{{ input.label }}</span>
					<!-- What is written out is changed where it is. -->
					<span v-if="input.spread === null && input.from === null && input.field !== null" class="value field" :class="input.field.kind" @pointerdown.stop>
						<InputNumber
							v-if="input.field.kind === 'number'"
							v-bind="displayedAs(input.field.options)"
							:modelValue="input.field.value as number"
							@update:modelValue="emit('set', node.key, input.key, $event)"
						/>
						<InputColor
							v-else-if="input.field.kind === 'color'"
							alpha
							:modelValue="input.field.value as string"
							@update:modelValue="emit('set', node.key, input.key, $event)"
						/>
						<InputCheckbox
							v-else-if="input.field.kind === 'boolean'"
							:modelValue="input.field.value as boolean"
							@update:modelValue="emit('set', node.key, input.key, $event)"
						/>
						<InputVec
							v-else-if="input.field.kind === 'vec'"
							:modelValue="input.field.value as number[]"
							@update:modelValue="emit('set', node.key, input.key, $event)"
						/>
						<InputBind
							v-else-if="input.field.kind === 'bind'"
							:modelValue="input.field.value as string"
							@update:modelValue="emit('set', node.key, input.key, $event)"
						/>
						<InputString
							v-else
							:modelValue="input.field.value as string"
							@update:modelValue="emit('set', node.key, input.key, $event)"
						/>
					</span>
					<!-- Anything else is said by what it is, as an inspector says it, and not by how it is written. -->
					<span v-else-if="input.spread === null && input.chip !== null" class="value chip">
						<Icon v-if="input.chip.icon" class="chip-icon" :icon="input.chip.icon" />
						<span class="chip-label">{{ input.chip.label }}</span>
					</span>
				</div>
				<div v-if="node.text !== null" class="row" :style="{ height: `${ROW_HEIGHT}px` }">
					<span v-if="node.field !== null" class="value field" :class="node.field.kind" @pointerdown.stop>
						<InputNumber
							v-if="node.field.kind === 'number'"
							v-bind="displayedAs(node.field.options)"
							:modelValue="node.field.value as number"
							@update:modelValue="emit('set', node.key, null, $event)"
						/>
						<InputColor
							v-else-if="node.field.kind === 'color'"
							alpha
							:modelValue="node.field.value as string"
							@update:modelValue="emit('set', node.key, null, $event)"
						/>
						<InputCheckbox
							v-else-if="node.field.kind === 'boolean'"
							:modelValue="node.field.value as boolean"
							@update:modelValue="emit('set', node.key, null, $event)"
						/>
						<InputVec
							v-else-if="node.field.kind === 'vec'"
							:modelValue="node.field.value as number[]"
							@update:modelValue="emit('set', node.key, null, $event)"
						/>
						<InputBind
							v-else-if="node.field.kind === 'bind'"
							:modelValue="node.field.value as string"
							@update:modelValue="emit('set', node.key, null, $event)"
						/>
						<InputString
							v-else
							:modelValue="node.field.value as string"
							@update:modelValue="emit('set', node.key, null, $event)"
						/>
					</span>
					<span v-else-if="node.chip !== null" class="value whole chip">
						<Icon v-if="node.chip.icon" class="chip-icon" :icon="node.chip.icon" />
						<span class="chip-label">{{ node.chip.label }}</span>
					</span>
				</div>
				<!-- Where one more goes: a wire let go of here is one more, and a press adds one as it starts. -->
				<div
					v-if="node.more !== null"
					class="row more"
					:class="{ over: isOver(node.key, MORE), 'grows-last': node.inputs.at(-1)?.grows }"
					:style="{ height: `${ROW_HEIGHT}px` }"
					:data-input="MORE"
				>
					<!-- A wire is pulled back out of it, as out of any input, to what is to be one more. -->
					<span class="port in more-port" @pointerdown.stop="pressInput($event, node.key, MORE)" />
					<button class="label more-add" type="button" @pointerdown.stop @click="emit('grow', node.key)">Add {{ node.more }}</button>
				</div>
				</template>
				<span
					v-if="node.alias || wireInto(node.key, null) !== undefined"
					v-tooltip="tip(node.type, node.comes)"
					class="port in whole"
					:class="[kindOf(node.type), { wired: wireInto(node.key, null) !== undefined }]"
					:style="marked(node.type)"
					@pointerdown.stop="pressInput($event, node.key, null)"
				/>
				<span v-if="!node.result" v-tooltip="tip(node.type, node.comes)" class="port out" :class="[kindOf(node.type), { wired: isSource(node.key), fixed: node.name === null }]" :style="marked(node.type)" @pointerdown="pull($event, node.key, null)" />
			</div>
		</div>
		<p v-if="nodes.length === 0" class="empty">Nothing in this block yet. Press TAB to add a node.</p>
	</div>
</template>

<style scoped>
.NodeGraph {
	position: relative;
	flex: 1 1 auto;
	overflow: hidden;
	min-height: 160px;
	border-radius: var(--tq-radius-input);
	outline: none;
	/* Only its dots, over the glass of the panel it is in, which goes on behind it. */
	background-image: radial-gradient(circle, var(--tq-color-border) 1px, transparent 1.5px);
	cursor: default;
	user-select: none;
	touch-action: none;
}
.wires {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}
.wire {
	--width: 1.5px;
	fill: none;
	stroke: var(--type, var(--tq-color-text-mute));
	pointer-events: none;
}
.wire path {
	stroke-width: var(--width);
	vector-effect: non-scaling-stroke;
}
/* A vector's is two lines: one wide enough for both, and what is between them over it, thin
   enough that the two are not far apart. */
.wire.kind-many .line {
	stroke-width: calc(var(--width) * 2.4);
}
.wire.kind-many .between {
	stroke-width: calc(var(--width) * 0.6);
}
/* A function's is thick, from the color of what it takes to the color of what it gives. */
.wire.kind-function .line {
	stroke-width: calc(var(--width) * 2.2);
}
.wire.kind-function .takes {
	stop-color: var(--takes, var(--tq-color-text-mute));
}
.wire.kind-function .gives {
	stop-color: var(--gives, var(--tq-color-text-mute));
}
.wire.pulled.kind-function {
	stroke: var(--gives, var(--tq-color-accent));
}
/* What holds another is that one's line, in a gray casing. */
.wire.kind-holds .casing {
	stroke: var(--tq-color-text-mute);
	stroke-opacity: 0.5;
	stroke-width: calc(var(--width) * 3.2);
}
.wire .between {
	stroke: var(--tq-color-background);
}
.wire .hit {
	stroke: transparent;
	stroke-width: 12px;
	pointer-events: stroke;
	cursor: pointer;
}
/* Thicker, and still the color of what it carries. */
.wire.chosen {
	--width: 3.5px;
	stroke: var(--type, var(--tq-color-accent));
}
.wire.selected {
	--width: 2.5px;
	stroke: var(--type, var(--tq-color-accent));
}
.wire.pulled {
	stroke: var(--type, var(--tq-color-accent));
}
.wire.pulled .line {
	stroke-dasharray: 4 3;
}
.nodes {
	position: absolute;
	top: 0;
	left: 0;
	transform-origin: 0 0;
	pointer-events: none;
}
.node {
	/* The labels of a node are one column, as wide as the longest, so that what they are of lines up. */
	display: grid;
	position: absolute;
	box-sizing: border-box;
	grid-template-columns: fit-content(50%) minmax(0, 1fr);
	align-content: start;
	/* As Tweeq's `pane-style` and `popup-style` have a pane that floats, like the panels here. */
	border: 1px solid var(--tq-color-border);
	border-radius: 6px;
	background: var(--tq-color-surface);
	backdrop-filter: blur(var(--tq-popup-blur));
	box-shadow: var(--tq-shadow-popup);
	pointer-events: auto;
	cursor: grab;
}
/* A vector is square at its corners, as its port is. */
.node.vector {
	border-radius: 0;
}
.node.selected {
	border-color: var(--tq-color-accent);
	box-shadow:
		0 0 0 1px var(--tq-color-accent),
		var(--tq-shadow-popup);
}
.node.over,
.node.source,
.row.over {
	background: var(--tq-color-info-soft);
}
.head {
	display: flex;
	box-sizing: border-box;
	grid-column: 1 / -1;
	gap: 6px;
	align-items: center;
	padding-inline: 8px 4px;
}
.icon {
	flex: none;
	font-size: 14px;
	color: var(--tq-color-text-mute);
}
.name {
	position: absolute;
	bottom: 100%;
	left: 0;
	box-sizing: border-box;
	overflow: hidden;
	max-width: 100%;
	height: 18px;
	margin: 0 0 2px;
	padding: 0 3px;
	border: none;
	border-radius: 3px;
	background: none;
	color: var(--tq-color-text-mute);
	font: inherit;
	font-size: 0.9em;
	line-height: 18px;
	text-align: start;
	text-overflow: ellipsis;
	white-space: nowrap;
	cursor: text;
}
.name.unnamed {
	font-style: italic;
	opacity: 0.6;
}
/* Another name for a node: a dot on the wire, filled with the color of what goes through it, with its name over it. */
.node.alias {
	display: block;
	border: 1.5px solid var(--type, var(--tq-color-text-mute));
	border-radius: 50%;
	background: var(--type, var(--tq-color-text-mute));
	backdrop-filter: none;
	box-shadow: none;
}
/* With nothing wired into it yet, it is hollow. */
.node.alias.unwired {
	background: var(--tq-color-background);
	border-style: dashed;
}
.node.alias.selected {
	box-shadow: 0 0 0 2px var(--tq-color-accent);
}
.node.alias.over,
.node.alias.source {
	background: var(--type, var(--tq-color-accent));
}
.node.alias .name {
	left: 50%;
	max-width: none;
	translate: -50% 0;
}
.node.alias .name.naming {
	width: 90px;
}
/* Its ports are at either side of it, and show only when it is pointed at, or a wire is looking for one. */
.node.alias .port {
	top: 50%;
	opacity: 0;
}
.node.alias .port.in,
.node.alias .port.in.whole {
	/* Level with the middle of the dot, where a node's own is level with its head. */
	top: 50%;
	left: -8px;
}
.node.alias .port.out {
	top: 50%;
	right: -8px;
}
.node.alias:hover .port,
.pulling .node.alias .port {
	opacity: 1;
}
/* What has no name cannot be referred to: its wire is the one it has, into where the graph ends. */
.port.out.fixed {
	cursor: default;
}
button.name:hover {
	background: var(--tq-color-input-hover);
	color: var(--tq-color-text);
}
.name.naming {
	/* Only a line under it, as a name is renamed anywhere else. */
	width: 100%;
	border-bottom: 1px solid var(--tq-color-accent);
	border-radius: 0;
	outline: none;
	background: none;
	color: var(--tq-color-text);
	user-select: text;
}
.title {
	overflow: hidden;
	flex: 1 1 0;
	min-width: 0;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.node.result .icon {
	color: var(--tq-color-accent);
}
.row {
	--bus: -1px;
	display: grid;
	position: relative;
	box-sizing: border-box;
	grid-template-columns: subgrid;
	grid-column: 1 / -1;
	column-gap: 8px;
	align-items: center;
	padding-inline: 10px 8px;
}
/*
 * Of what there can be any number of, the ports are on one line down the side of the node, which
 * goes on to where one more goes.
 */
.row.grows::before,
.row.more.grows-last::before {
	content: '';
	position: absolute;
	top: 0;
	bottom: 0;
	left: var(--bus);
	width: 1.5px;
	background: var(--tq-color-text-mute);
	opacity: 0.45;
	pointer-events: none;
}
.row.grows-first::before {
	top: 50%;
}
.row.grows:not(.grows-on)::before {
	bottom: 50%;
}
.row.grows-first:not(.grows-on)::before {
	display: none;
}
.row.more.grows-last::before {
	bottom: 50%;
}
.row.more {
	color: var(--tq-color-text-mute);
}
/* What is spread in: a capsule down the lines it takes, filled once it is wired, with a dot for each of it. */
.port.in.spread {
	top: 6px;
	left: -6px;
	width: 11px;
	border-radius: 6px;
	translate: none;
	border-color: var(--type, var(--tq-color-text-mute));
	background: color-mix(in srgb, var(--type, var(--tq-color-text-mute)) 25%, var(--tq-color-surface));
}
.port.in.spread.wired .spread-dot {
	background: var(--tq-color-surface);
}
.spread-dot {
	position: absolute;
	left: 50%;
	width: 5px;
	height: 5px;
	margin: -2.5px 0 0 -2.5px;
	border-radius: 50%;
	background: var(--type, var(--tq-color-text-mute));
}
.row:has(> .port.spread) {
	align-items: start;
}
.spread-lines {
	display: flex;
	flex-direction: column;
}
.spread-lines > span {
	display: flex;
	align-items: center;
}
.value.spread-lines {
	align-items: flex-end;
	justify-self: end;
	color: var(--tq-color-text-mute);
	font-variant-numeric: tabular-nums;
}
/* Nothing yet: a broken ring, for a wire to be let go of on. */
.port.more-port {
	border-style: dashed;
	border-color: var(--tq-color-text-mute);
	/*
	 * Over the edge of the node and the line down to it, so filled with what the node is filled with,
	 * and with nothing showing through that: the node's own color is see-through, as glass is.
	 */
	z-index: 1;
	background: linear-gradient(var(--tq-color-surface), var(--tq-color-surface)), var(--tq-color-background);
	cursor: crosshair;
}
.row.more.over .port.more-port {
	border-style: solid;
	border-color: var(--tq-color-accent);
	background: var(--tq-color-accent);
}
.more-add {
	grid-column: 1 / -1;
	justify-self: start;
	padding: 0 4px;
	border: none;
	border-radius: 3px;
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;
}
.more-add:hover {
	background: var(--tq-color-input-hover);
	color: var(--tq-color-text);
}
/* What a node is by itself has no label beside it. */
.row > .value:first-child {
	grid-column: 1 / -1;
}
.label {
	min-width: 0;
	overflow: hidden;
	color: var(--tq-color-text-mute);
	text-overflow: ellipsis;
	white-space: nowrap;
}
.value {
	overflow: hidden;
	flex: 1 1 0;
	min-width: 0;
	font-family: var(--tq-font-code);
	text-align: end;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.value.whole {
	text-align: start;
}
.value.chip {
	display: flex;
	gap: 4px;
	align-items: center;
	justify-content: flex-end;
	font-family: inherit;
	color: var(--tq-color-text-mute);
}
.value.chip.whole {
	justify-content: flex-start;
}
.chip-icon {
	flex: none;
	font-size: 13px;
}
.chip-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.value.field {
	--tq-input-height: 20px;
	display: flex;
	overflow: visible;
	justify-content: flex-end;
	font-family: inherit;
	/* What is typed starts where the field does, as a number's own field puts it where it would. */
	text-align: start;
	cursor: default;
}
.value.field > * {
	flex: 1 1 0;
	min-width: 0;
}
.value.field.boolean > * {
	flex: none;
}
.port {
	position: absolute;
	box-sizing: border-box;
	width: 9px;
	height: 9px;
	border: 1.5px solid var(--type, var(--tq-color-text-mute));
	border-radius: 50%;
	background: var(--tq-color-surface);
}
/* A vector's is a square, as many are. */
.port.kind-many {
	border-radius: 1px;
}
/* A function's is a diamond: the color of what it takes on the side it comes from, and of what it gives on the other. */
.port.kind-function {
	width: 8px;
	height: 8px;
	border-radius: 1px;
	border-color: var(--gives, var(--tq-color-text-mute));
	border-bottom-color: var(--takes, var(--tq-color-text-mute));
	border-left-color: var(--takes, var(--tq-color-text-mute));
	rotate: 45deg;
}
.port.kind-function.wired,
.port.out.kind-function:hover,
.node.source .port.out.kind-function {
	background: linear-gradient(45deg, var(--takes, var(--tq-color-text-mute)) 50%, var(--gives, var(--tq-color-text-mute)) 50%);
}
/* What a call calls is a diamond at its head, as a function's port is, whatever is known of it. */
/* Called `callee` and not `head`, which is the header's, and would lay it out as one. */
.port.in.callee {
	top: 15px;
}
/* What it calls, written where it is and not wired from anything, is still there: only faint. */
.port.in.callee:not(.wired) {
	opacity: 0.6;
}
/* What holds another is that one's, in a gray ring. */
.port.kind-holds {
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--tq-color-text-mute) 50%, transparent);
}
/* Something worked out is written where it goes in: a ring around it, as it is more than a value. */
.port.nested {
	outline: 1px solid var(--type, var(--tq-color-text-mute));
	outline-offset: 1px;
}
.port.in {
	top: 50%;
	left: -5px;
	translate: 0 -50%;
	/* A wire is pulled from it, into it or out of it, and the node is not moved by it. */
	cursor: crosshair;
}
.port.in.whole {
	top: 15px;
}
.port.in.wired {
	border-color: var(--type, var(--tq-color-accent));
	background: var(--type, var(--tq-color-accent));
	cursor: crosshair;
}
.port.out {
	top: 15px;
	right: -5px;
	translate: 0 -50%;
	cursor: crosshair;
}
.port.out.wired,
.port.out:hover,
.node.source .port.out,
.pulling .row.over .port.in {
	border-color: var(--type, var(--tq-color-accent));
	background: var(--type, var(--tq-color-accent));
}
/* A function's, filled or not, keeps the two colors it has, over what fills any other with one. */
.node .port.kind-function.wired,
.node .port.out.kind-function:hover,
.node.source .port.out.kind-function {
	border-color: var(--gives, var(--tq-color-text-mute));
	border-bottom-color: var(--takes, var(--tq-color-text-mute));
	border-left-color: var(--takes, var(--tq-color-text-mute));
	background: linear-gradient(45deg, var(--takes, var(--tq-color-text-mute)) 50%, var(--gives, var(--tq-color-text-mute)) 50%);
}
.empty {
	position: absolute;
	inset: 0;
	display: grid;
	place-items: center;
	margin: 0;
	color: var(--tq-color-text-mute);
	pointer-events: none;
}
</style>
