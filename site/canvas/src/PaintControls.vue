<script setup lang="ts">
import { isProgram } from '@glisp/tweeq/structure'
import type { AST } from '@glisp/lang'
import { useEventListener } from '@vueuse/core'
import { InputButton } from 'tweeq/InputButton'
import { InputClear } from 'tweeq/InputClear'
import { InputColor } from 'tweeq/InputColor'
import { InputDropdown } from 'tweeq/InputDropdown'
import { InputEnum } from 'tweeq/InputEnum'
import { InputGradient } from 'tweeq/InputGradient'
import { InputPosition } from 'tweeq/InputPosition'
import { scaledBy } from 'tweeq/InputNumber/display'
import { colors } from 'tweeq/InputGradient/space'
import { cssOf } from 'tweeq/InputGradient/view'
import { InputNumberList } from 'tweeq/InputNumberList'
import { Menu, type MenuItem } from 'tweeq/Menu'
import { ParameterTree, ParameterTreeItem } from 'tweeq/ParameterGrid'
import { Popover } from 'tweeq/Popover'
import { useAppConfigStore } from 'tweeq/stores/appConfig'
import { computed, inject, nextTick, ref, useTemplateRef, watch } from 'vue'

import { type GlispDocument, LINKER, MixedNumber, pullLink, referenceMenuItems, SELECTION } from '@glisp/tweeq'
import { isMixed } from '@glisp/tweeq/multiRows'
import { reach } from '@glisp/tweeq/rowsClipboard'
import { extractedValueAt } from '@glisp/tweeq/multiRows'
import { capitalCase, enumIconsOf, parseSource } from '@glisp/tweeq/structure'

import { DASH_ICONS, DASH_KINDS, type DashKind, dashKindOf, dashOf } from './dashes'
import { flatFill, rampOf } from './gradient'
import { BLEND_MODES, GRADIENT_ENDS, type GradientStop, GradientValue, isGradient, LINE_CAPS, LINE_JOINS, lineCapType, lineJoinType, NO_PAINT, type Paint, RATIO_DIGITS, type Vec } from './graphics'
import PaintRowEnd from './PaintRowEnd.vue'
import PaintSwatches from './PaintSwatches.vue'
import { paintArgument, paintExtracted, paintMarked, paintReferringTo, paintSaid, paintSource, paintWholeExtracted, paintWritten, strokeWithWidth, withPaintsSwapped, withPaintThrough, writtenAt } from './paintArguments'
import { paintAt, withPaint } from './scene'

const props = withDefaults(
	defineProps<{
		document: GlispDocument
		/** What it paints, all of them at once, saying so where they differ. */
		rows: readonly string[]
		/** The tree it lines up with, in the panel it is in. */
		treeName?: string
		labelWidth?: number
		/**
		 * The two colors as squares one over the other, as a toolbox has them, for a tool in hand.
		 * Without it they are rows like any other, each with its color, as an inspector has what
		 * it is about.
		 */
		swatches?: boolean
	}>(),
	{ treeName: 'glisp.inspector', labelWidth: 110, swatches: false }
)

const paints = computed<ReadonlyArray<{ row: string; paint: Paint }>>(() =>
	props.rows.map(row => ({
		row,
		paint: paintAt(props.document.root.value, props.document.env.value, row) ?? NO_PAINT,
	}))
)

/** Only those with a line have anything to say of how it goes. */
const lined = computed(() => paints.value.filter(({ paint }) => paint.stroke !== 'none'))
/**
 * With no line, how one would go is still there to see, as what it would be, and has no part in
 * anything: its fields are as one that has no part is, and not as one left as it is by default.
 */
const unlined = computed(() => lined.value.length === 0)

/** What to show of them: the first, and the first color of any that has one. */
const paint = computed<Paint>(() => ({
	...(lined.value[0]?.paint ?? paints.value[0]?.paint ?? NO_PAINT),
	fill: paints.value.find(({ paint }) => paint.fill !== 'none')?.paint.fill ?? 'none',
}))

/** What is said of the whole of a shape, whether it has a line or not. */
const OF_WHOLE: ReadonlySet<keyof Paint> = new Set<keyof Paint>(['fill', 'stroke', 'opacity', 'blend'])

const paintsOf = (key: keyof Paint) => (OF_WHOLE.has(key) || unlined.value ? paints.value : lined.value)

const valuesOf = <K extends keyof Paint>(key: K): Array<Paint[K]> =>
	paintsOf(key).map(({ paint }) => paint[key])

const mixed = (key: keyof Paint): boolean =>
	isMixed(valuesOf(key).map(value => (Array.isArray(value) ? value.join() : value)))

/** Each color there is among them, once, where they differ, for all of them to be seen side by side. */
const mixedColors = (key: 'fill' | 'stroke'): string[] | undefined =>
	mixed(key) ? [...new Set(valuesOf(key).map(value => flatFill(value as Paint['fill'])))] : undefined

/**
 * What `part` says of each row, with `partOf` having what differs from one to the next.
 * What an argument refers to comes to it, unless it is being told otherwise by `write`.
 */
function setEach(
	rows: readonly string[],
	partOf: (i: number) => Partial<Paint>,
	write: typeof withPaint = withPaintThrough
): void {
	const { root, env } = props.document
	const next = rows.reduce(
		(program, row, i) => {
			const part = partOf(i)
			// What is locked stays as it is, whatever is asked of it from here.
			const locked = (Object.keys(part) as Array<keyof Paint>).some(key => paintSaid(program, env.value, row, key).pinned)
			return locked ? program : write(program, env.value, row, part)
		},
		root.value as Parameters<typeof withPaint>[0]
	)
	setProgram(next)
}

function setProgram(next: AST | null): boolean {
	if (!isProgram(next)) return false
	if (next !== props.document.root.value) props.document.setRoot(next)
	return true
}

function set(part: Partial<Paint>): void {
	const [key] = Object.keys(part) as Array<keyof Paint>
	setEach(paintsOf(key!).map(({ row }) => row), () => part)
}

/** The gradient they are filled with, if that is what fills them. */
const gradient = computed(() => (isGradient(paint.value.fill) ? paint.value.fill : null))

/** Whether its stops are shown, below its row and across the panel, where there is room for them. */
const gradientOpen = useAppConfigStore().ref('glisp.canvas.paint.gradientOpen', false)
/** Whether what edits the stops of a gradient is showing, under the row that has them as they look. */
const stopsOpen = useAppConfigStore().ref('glisp.canvas.paint.stopsOpen', false)

const rampSpace = colors()
/** The gradient as it looks, for its row to show while its stops are not. */
const rampCss = computed(() => (gradient.value === null ? 'none' : cssOf(rampOf(gradient.value), rampSpace)))

/** The stops of the gradient, as they are after being moved, recolored, added or removed. */
function setStops(keys: ReadonlyArray<GradientStop>): void {
	const now = gradient.value
	if (now !== null) set({ fill: now.withStops(keys) })
}

/** What a shape is filled with, by kind, with how each is shown where one is chosen. */
type FillKind = 'solid' | 'linear' | 'radial' | 'none'

const FILL_KINDS: Readonly<Record<FillKind, { readonly label: string; readonly icon: string }>> = {
	solid: { label: 'Solid Fill', icon: 'mdi:format-color-fill' },
	linear: { label: 'Linear Gradient', icon: 'mdi:gradient-horizontal' },
	radial: { label: 'Radial Gradient', icon: 'mdi:blur-radial' },
	none: { label: 'None', icon: 'mdi:square-off-outline' },
}

const fillKind = computed<FillKind>(() => (gradient.value !== null ? gradient.value.kind : paint.value.fill === 'none' ? 'none' : 'solid'))

/**
 * Fill with another kind, keeping what there is to keep: a gradient its stops, from one kind
 * to the other, a color as the first of a gradient, and a gradient's first color as one color.
 */
function setFillKind(kind: FillKind): void {
	const { fill } = paint.value
	if (kind === fillKind.value) return
	if (kind === 'none') return set({ fill: 'none' })
	if (kind === 'solid') return set({ fill: fill === 'none' ? '#000000' : flatFill(fill) })
	const stops = isGradient(fill)
		? fill.stops
		: [
				{ t: 0, v: fill === 'none' ? '#000000' : fill },
				{ t: 1, v: '#ffffff' },
			]
	set({ fill: new GradientValue(kind, stops, ...GRADIENT_ENDS[kind]) })
}

const FILL_KIND_NAMES = Object.keys(FILL_KINDS) as FillKind[]

const asVec = (numbers: readonly number[]): Vec => [numbers[0] ?? 0, numbers[1] ?? 0]
/** As fine as where a gradient starts and ends is written, by a handle as much as here. */
const RATIO_STEP = 10 ** -RATIO_DIGITS

/** Where the gradient starts and ends, as they are after one of them is moved. */
function setEnds(from: Vec, to: Vec): void {
	const now = gradient.value
	if (now !== null) set({ fill: new GradientValue(now.kind, now.stops, from, to) })
}

/**
 * Where one of what a gradient is made of is written, for the one row: its stops, then where it
 * starts and where it ends. Null if it is not written there, as ends left as they are by default
 * are not, or the fill is not written as a gradient where it is said, as one referred to by name.
 */
function fillPartAt(index: number): string | null {
	const at = argumentOf('fill')
	if (!at) return null
	const path = `${at}/arg${index}`
	return reach(props.document.root.value, props.document.env.value, path) === null ? null : path
}

/** What can be done with one of what a gradient is made of, as with any argument: to link it, and to give it a name. */
const fillPartMenu = (index: number): MenuItem[] => {
	const path = fillPartAt(index)
	if (path === null || linker === null) return []
	const { root, env } = props.document
	return referenceMenuItems(linker, path, code => void setProgram(writtenAt(root.value, env.value, path, code)))
}

const $fillKind = useTemplateRef<HTMLElement>('$fillKind')
const fillKindOpen = ref(false)
/**
 * A kind is being chosen from the list that no fill has across its row. Each one passed over is
 * tried, which would have the row be what that kind has, and take the list away from under the
 * pointer: so the row stays the list until one is settled on, or it is left.
 */
const choosingFillKind = ref(false)
const fillKindItems = computed<MenuItem[]>(() =>
	(Object.keys(FILL_KINDS) as FillKind[]).map(kind => ({ ...FILL_KINDS[kind], perform: () => setFillKind(kind) }))
)

/** Each of those with a line, to its own value. */
const setNumbers = (key: 'width' | 'miterLimit' | 'dashOffset' | 'opacity', values: readonly number[]): void =>
	setEach(lined.value.map(({ row }) => row), i => ({ [key]: values[i]! }))

const setStroke = (stroke: string): void =>
	setEach(paints.value.map(({ row }) => row), i => strokeWithWidth(stroke, paints.value[i]!.paint.width))

const swap = (): void => {
	const { root, env } = props.document
	setProgram(withPaintsSwapped(root.value, env.value, props.rows))
}

/** Pressing what is not there adds it, while opening its menu is only that. */
const addBy = (event: MouseEvent, add: () => void): void => {
	if (event.type !== 'contextmenu') add()
}

/** As a percentage, which is how it is thought of: the value itself is from 0 to 1. */
const PERCENT = scaledBy(100)
const capIcons = enumIconsOf(lineCapType) ?? undefined
const joinIcons = enumIconsOf(lineJoinType) ?? undefined

/**
 * Whether all there is to a line is out. Most of the time its color and width will do. It is the
 * app's rather than a row's, so the inspector and Tool Options show the same, and it is kept.
 */
const lineOpen = useAppConfigStore().ref('glisp.canvas.paint.lineOpen', false)
/** Open, a line's color and width are each on a row of its own, where its own row would have them side by side. */
const linesApart = computed(() => lineOpen.value && !props.swatches)

/**
 * Whether the lengths of the dash, and where it begins, are out. They are a dash's own, under
 * it, and come out with it: choosing a kind of dash opens them, as there is then something there.
 */
const dashOpen = ref(false)

/** The width a dash is seen against, which is what its kinds are in terms of. */
const dashWidth = computed(() => Math.max(1, ...valuesOf('width')))

/** The kind of dash the lines have, if they have one kind, each at its own width. */
const dashKind = computed<DashKind | null>(() => {
	const kinds = new Set(paintsOf('dash').map(({ paint }) => dashKindOf(paint.dash, Math.max(1, paint.width))))
	return kinds.size === 1 ? [...kinds][0]! : null
})

const dashIcons = DASH_KINDS.map(kind => DASH_ICONS[kind])

function setDashKind(kind: DashKind): void {
	set({ dash: dashOf(kind, dashWidth.value, mixed('dash') ? [] : paint.value.dash) })
	if (kind !== 'solid') dashOpen.value = true
}

/** One selection with the rows of what holds these, so that only one row is ever selected. */
const selection = inject(SELECTION)!

const PATH = 'paint:'
const pathOf = (key: keyof Paint): string => `${PATH}${key}`
const isSelected = (key: keyof Paint): boolean => selection.value?.path === pathOf(key)
const ownSelection = (): boolean => selection.value?.path.startsWith(PATH) ?? false

/**
 * Deleting one is having none of it, or as much as a line has without being told. What it
 * may refer to stays as it was.
 */
const remove = (key: keyof Paint): void =>
	setEach(paintsOf(key).map(({ row }) => row), () => ({ [key]: NO_PAINT[key] }), withPaint)

const linker = inject(LINKER, null)

/** One at a time: a reference is to one place, and these can be saying it of several. */
const only = computed(() => (linker !== null && props.rows.length === 1 ? props.rows[0]! : null))

/** How the one row says `key`, as the end of a parameter's row shows: locked, hidden, worked out. */
const saidOf = (key: keyof Paint) =>
	paintSaid(props.document.root.value, props.document.env.value, only.value ?? '', key)

/** Locked or hidden, or no longer, which says it first where it is not said. */
const mark = (key: keyof Paint, as: 'pin' | 'hide'): void => {
	if (only.value === null) return
	setProgram(paintMarked(props.document.root.value, props.document.env.value, only.value, key, as))
}

/** Which of them is being written as code, and the code as it is being typed. */
const expressionOf = ref<keyof Paint | null>(null)
const expressionText = ref('')
const $expression = useTemplateRef<HTMLInputElement>('$expression')

function editExpression(key: keyof Paint): void {
	if (only.value === null || saidOf(key).pinned) return
	expressionText.value = sourceOf(key) ?? ''
	expressionOf.value = key
	void nextTick(() => {
		$expression.value?.focus()
		$expression.value?.select()
	})
}

/** What was typed is what it says, if it reads as code: anything else leaves it as it was. */
function commitExpression(): void {
	const key = expressionOf.value
	expressionOf.value = null
	const code = parseSource(expressionText.value)
	if (key === null || code === null || only.value === null) return
	if (expressionText.value === sourceOf(key)) return
	setProgram(paintWritten(props.document.root.value, props.document.env.value, only.value, key, code))
}

const argumentOf = (key: keyof Paint): string | null =>
	only.value && paintArgument(props.document.root.value, props.document.env.value, only.value, key)

const copyReference = (key: keyof Paint): boolean => {
	const at = argumentOf(key)
	return at !== null && linker!.copy(at)
}

const pasteReference = (key: keyof Paint, target: string): boolean =>
	only.value !== null &&
	setProgram(
		paintReferringTo(props.document.root.value, props.document.env.value, only.value, key, target)
	)

/** A card was pulled onto one of these, which is to refer to it: said by the page, as it is from the canvas. */
function onLinked(event: Event): void {
	const key = (event.target as Element | null)?.closest('[data-paint]')?.getAttribute('data-paint')
	const row = (event as CustomEvent<{ row?: string }>).detail?.row
	if (key != null && typeof row === 'string') pasteReference(key as keyof Paint, row)
}

/** What it says of the first of them, as code, to go on the clipboard. */
const sourceOf = (key: keyof Paint): string | null => {
	const row = paintsOf(key)[0]?.row ?? props.rows[0]
	return row === undefined
		? null
		: paintSource(props.document.root.value, props.document.env.value, row, key)
}

/** What is on the clipboard said of this by all of them, a reference being one from each. */
function pasteText(key: keyof Paint, text: string): boolean {
	const { root, env, copiedReference } = props.document
	const target = copiedReference.value?.written === text ? copiedReference.value.path : null
	const code = target === null ? parseSource(text) : null
	if (target === null && code === null) return false
	let program: AST | null = root.value
	for (const row of props.rows) {
		if (program === null) return false
		program =
			target === null
				? paintWritten(program, env.value, row, key, code!)
				: paintReferringTo(program, env.value, row, key, target)
	}
	return setProgram(program)
}

const pasteFromClipboard = async (key: keyof Paint): Promise<void> =>
	void pasteText(key, await navigator.clipboard.readText())

function select(key: keyof Paint): void {
	selection.value = {
		path: pathOf(key),
		remove: () => remove(key),
		...(only.value === null
			? {}
			: {
					reference: {
						copy: () => copyReference(key),
						paste: (target: string) => pasteReference(key, target),
					},
				}),
	}
}

/** What can be done of one, which being said or not has a say in. */
/** What takes a card or a row pulled onto it, of how something is painted: the rest is chosen from what there is. */
const LINKED: ReadonlySet<keyof Paint> = new Set<keyof Paint>(['fill', 'stroke', 'width', 'miterLimit', 'dashOffset', 'opacity'])

const $root = useTemplateRef<HTMLElement>('$root')

/** `key` is pulled, from the middle of its field, onto what it is to refer to. */
function pullFrom(key: keyof Paint, event: PointerEvent): void {
	pullLink(event, {
		from: $root.value?.querySelector(`[data-paint="${key}"]`) ?? null,
		can: target =>
			only.value !== null &&
			paintReferringTo(props.document.root.value, props.document.env.value, only.value, key, target) !== null,
		link: target => void pasteReference(key, target),
	})
}

const referenceMenuOf = (key: keyof Paint): MenuItem[] => [
	...(only.value !== null && LINKED.has(key)
		? [
				{
					label: 'Link',
					icon: 'mdi:link-variant',
					// Only its end is pulled, onto what this is to be.
					perform: () => {},
					drag: { icon: 'ph:spiral', start: (event: PointerEvent) => pullFrom(key, event) },
				},
			]
		: []),
	{
		label: 'Paste',
		icon: 'mdi:clipboard-text-outline',
		bindIcon: ['⌘', 'V'],
		perform: () => void pasteFromClipboard(key),
	},
	...(argumentOf(key) === null
		? []
		: [
				{
					label: 'Copy Reference',
					icon: 'mdi:link-variant',
					bindIcon: ['⌘', '⌥', 'C'],
					perform: () => void copyReference(key),
				},
			]),
]

const copySource = (key: keyof Paint): void => {
	const source = sourceOf(key)
	if (source !== null) void navigator.clipboard.writeText(source)
}

/** What they all say of one, given a name of its own that they refer to, if it can be. */
const extracted = (key: keyof Paint) => {
	const { root, env } = props.document
	const said = paintExtracted(root.value, env.value, props.rows, key)
	if (said !== null) return said
	// What is not said is as it is by default, and is said first, to have something to give a name.
	const saying = [...new Set(props.rows)].reduce<AST>((program, row) => {
		const now = paintAt(program, env.value, row)
		return now === null || paintArgument(program, env.value, row, key) !== null ? program : withPaintThrough(program, env.value, row, { [key]: now[key] })
	}, root.value)
	return saying === root.value ? null : paintExtracted(saying, env.value, props.rows, key)
}

const emit = defineEmits<{
	/** A row was pulled out of the panel and let go of at a place on screen: what it says, given a name of its own. */
	extractOut: [extracted: { ast: AST; name: string }, x: number, y: number]
}>()

/** What a row is pulled by, out onto a canvas: only where what is painted is in a program of its own, and not a tool's. */
const dragIdOf = (key: keyof Paint): string | undefined => (props.swatches ? undefined : key)

function dragOut(key: string, x: number, y: number): void {
	// What a gradient is made of is pulled by where it is written, as an argument is.
	const { root, env } = props.document
	const found = key.includes('/') ? extractedValueAt(root.value, env.value, key) : extracted(key as keyof Paint)
	if (found !== null) emit('extractOut', found, x, y)
}

const menuOf = (key: keyof Paint): MenuItem[] => [
	{
		label: 'Copy',
		icon: 'mdi:content-copy',
		bindIcon: ['⌘', 'C'],
		perform: () => copySource(key),
	},
	...referenceMenuOf(key),
	...(only.value === null
		? []
		: [
				{ label: 'Edit Expression', icon: 'mdi:code-parentheses', perform: () => editExpression(key) },
				{ label: saidOf(key).pinned ? 'Unlock' : 'Lock', icon: 'mdi:lock', perform: () => mark(key, 'pin') },
				{ label: saidOf(key).hidden ? 'Show' : 'Hide', icon: 'mdi:eye-off-outline', perform: () => mark(key, 'hide') },
			]),
	...(extracted(key) === null
		? []
		: [{ label: 'Extract Parameter', icon: 'mdi:variable', perform: () => void setProgram(extracted(key)?.ast ?? null) }]),
	{ label: 'Delete', icon: 'mdi:delete-outline', bindIcon: ['⌫'], perform: () => remove(key) },
]

/** All that they say of how they are drawn, given a name of its own that they refer to, if it can be. */
const extractedWhole = () => paintWholeExtracted(props.document.root.value, props.document.env.value, props.rows)

/** What can be done of the style as a whole, from what it is headed by. */
const headingMenu = (): MenuItem[] =>
	extractedWhole() === null
		? []
		: [{ label: 'Extract Parameter', icon: 'mdi:variable', perform: () => void setProgram(extractedWhole()?.ast ?? null) }]

const $heading = useTemplateRef<HTMLElement>('$heading')
const headingMenuAt = ref<[number, number] | null>(null)
// What the menu has in it, made once it is opened.
const headingItems = ref<MenuItem[]>([])

function onHeadingMenu(event: MouseEvent): void {
	const items = headingMenu()
	if (items.length === 0) return
	event.preventDefault()
	headingItems.value = items
	headingMenuAt.value = [event.clientX, event.clientY]
}

function deselect(): void {
	if (ownSelection()) selection.value = null
}

watch(() => props.rows, deselect)

// Reaching for anything else is no longer being at the row, as a color's popup would have it.
useEventListener(window, 'pointerdown', (event: PointerEvent) => {
	const target = event.target as Element | null
	if (!target?.closest('.TqParameterTreeItem .row, [popover]')) deselect()
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.key === 'Escape') deselect()
})

/** The row of one that is selected, while a key is for it and not for text being typed. */
function keyOfSelected(event: Event): keyof Paint | null {
	if (!ownSelection()) return null
	const target = event.target as Element | null
	if (target?.closest?.('input, textarea, [contenteditable], .monaco-editor')) return null
	return selection.value!.path.slice(PATH.length) as keyof Paint
}

// Of the row selected here, and not of the shape it is the style of, which stays selected.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		const letter = event.key.toLowerCase()
		if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
		if (letter !== 'c' && letter !== 'x') return
		const key = keyOfSelected(event)
		if (key === null || !getSelection()?.isCollapsed) return
		event.preventDefault()
		event.stopPropagation()
		copySource(key)
		if (letter === 'x') remove(key)
	},
	{ capture: true }
)

useEventListener(
	window,
	'paste',
	(event: ClipboardEvent) => {
		const key = keyOfSelected(event)
		if (key === null || event.defaultPrevented) return
		event.preventDefault()
		event.stopPropagation()
		pasteText(key, event.clipboardData?.getData('text') ?? '')
	},
	{ capture: true }
)
</script>

<template>
	<div ref="$root" class="PaintControls" data-selects-rows @glisp-link="onLinked">
		<div class="head">
			<h3 ref="$heading" class="heading" @contextmenu="onHeadingMenu">Style</h3>
			<Popover
				v-if="headingMenuAt"
				:reference="$heading"
				:placement="headingMenuAt"
				:open="true"
				teleport=".TqViewport"
				@update:open="$event || (headingMenuAt = null)"
			>
				<Menu :items="headingItems" @close="headingMenuAt = null" />
			</Popover>
			<PaintSwatches
				v-if="swatches"
				:fill="flatFill(paint.fill)"
				:stroke="flatFill(paint.stroke)"
				:mixedFill="mixed('fill')"
				:mixedStroke="mixed('stroke')"
				@update:fill="set({ fill: $event })"
				@update:stroke="setStroke"
				@swap="swap"
			/>
		</div>
		<!-- What one of them says, written as code, in place of the value it would be given below. -->
		<label v-if="expressionOf !== null" class="expression">
			<span class="of">{{ capitalCase(expressionOf) }}</span>
			<input
				ref="$expression"
				v-model="expressionText"
				spellcheck="false"
				@keydown.enter.prevent="commitExpression"
				@keydown.esc.prevent.stop="expressionOf = null"
				@blur="commitExpression"
			/>
		</label>
		<ParameterTree :name="treeName" :labelWidth="labelWidth" pullOnly @moveOut="dragOut">
			<ParameterTreeItem
				v-if="!swatches"
				v-model:open="gradientOpen"
				label="Fill"
				expandable
				:selected="isSelected('fill') && !(gradientOpen && fillKind === 'solid')"
				:menuItems="() => menuOf('fill')"
				:dragId="dragIdOf('fill')"
				@select="select('fill')"
			>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('fill')" @pin="mark('fill', 'pin')" @hide="mark('fill', 'hide')" @expression="editExpression('fill')" />
				</template>
				<!--
					What it is filled with, by kind, before what that is: what matters most of it, on one
					row. Open, the kind and each of what that kind is made of is on a row of its own under it.
				-->
				<div v-if="!gradientOpen" class="color" data-takes-reference data-paint="fill" @focusin="select('fill')">
					<!-- With no fill there is nothing beside its kind, which then has all of the row, as a list that says what it is. -->
					<!-- Going down its list tries each kind as it is passed, so it stays as it is until one is settled on. -->
					<span
						v-if="fillKind === 'none' || choosingFillKind"
						class="fill-kind-whole"
						@pointerdown.capture="choosingFillKind = true"
						@keydown.capture="choosingFillKind = true"
					>
						<InputDropdown
							:modelValue="fillKind"
							:options="FILL_KIND_NAMES"
							:icons="FILL_KIND_NAMES.map(kind => FILL_KINDS[kind].icon)"
							:labelizer="(kind: FillKind) => FILL_KINDS[kind].label"
							@update:modelValue="setFillKind"
							@confirm="choosingFillKind = false"
							@blur="choosingFillKind = false"
						/>
					</span>
					<span v-else ref="$fillKind" class="fill-kind">
						<InputButton chevron theme="minimal" :icon="FILL_KINDS[fillKind].icon" :tooltip="FILL_KINDS[fillKind].label" @click="fillKindOpen = !fillKindOpen" />
					</span>
					<Popover :open="fillKindOpen" :reference="$fillKind" placement="bottom-start" teleport=".TqViewport" @update:open="fillKindOpen = $event">
						<Menu :items="fillKindItems" @close="fillKindOpen = false" />
					</Popover>
					<button
						v-if="gradient && !choosingFillKind"
						class="ramp"
						type="button"
						title="Show Stops"
						@click="gradientOpen = true"
					>
						<span :style="{ background: rampCss }" />
					</button>
					<InputColor
						v-else-if="fillKind === 'solid' && !choosingFillKind"
						alpha
						:modelValue="flatFill(paint.fill)"
						:mixed="mixedColors('fill')"
						:menuItems="() => menuOf('fill')"
						@update:modelValue="set({ fill: $event })"
					/>
				</div>
				<div v-else />
				<template #children>
					<ParameterTreeItem label="Type" @select="select('fill')">
						<div @focusin="select('fill')">
							<InputDropdown
								:modelValue="fillKind"
								:options="FILL_KIND_NAMES"
								:icons="FILL_KIND_NAMES.map(kind => FILL_KINDS[kind].icon)"
								:labelizer="(kind: FillKind) => FILL_KINDS[kind].label"
								@update:modelValue="setFillKind"
							/>
						</div>
					</ParameterTreeItem>
					<ParameterTreeItem
						v-if="fillKind === 'solid'"
						label="Color"
						:selected="isSelected('fill')"
						:menuItems="() => menuOf('fill')"
						@select="select('fill')"
					>
						<div class="color" data-takes-reference data-paint="fill" @focusin="select('fill')">
							<InputColor
								alpha
								:modelValue="flatFill(paint.fill)"
								:mixed="mixedColors('fill')"
								:menuItems="() => menuOf('fill')"
								@update:modelValue="set({ fill: $event })"
							/>
						</div>
					</ParameterTreeItem>
					<template v-if="gradient">
						<!--
							Its stops as they look, beside their name and no wider than a value. Open, what moves
							and colors them is under that, across the name as well, as it needs the room.
						-->
						<ParameterTreeItem
							v-model:open="stopsOpen"
							label="Stops"
							expandable
							:menuItems="() => fillPartMenu(0)"
							:dragId="fillPartAt(0) ?? undefined"
						>
							<div class="color">
								<button class="ramp" type="button" :title="stopsOpen ? 'Hide Stops' : 'Edit Stops'" @click="stopsOpen = !stopsOpen">
									<span :style="{ background: rampCss }" />
								</button>
							</div>
							<template #children>
								<ParameterTreeItem label="Stops">
									<template #wide>
										<InputGradient
											class="stops"
											:modelValue="rampOf(gradient)"
											@update:modelValue="setStops($event.keys)"
										/>
									</template>
								</ParameterTreeItem>
							</template>
						</ParameterTreeItem>
						<!-- Where it starts and ends, in the box of what it fills: a radial one starts at its middle. -->
						<ParameterTreeItem :label="gradient.kind === 'radial' ? 'Center' : 'From'" :menuItems="() => fillPartMenu(1)" :dragId="fillPartAt(1) ?? undefined">
							<div :data-path="fillPartAt(1) ?? undefined" class="value">
								<InputPosition :modelValue="[gradient.from[0], gradient.from[1]]" :step="RATIO_STEP" @update:modelValue="setEnds(asVec($event), gradient.to)" />
							</div>
						</ParameterTreeItem>
						<ParameterTreeItem :label="gradient.kind === 'radial' ? 'Edge' : 'To'" :menuItems="() => fillPartMenu(2)" :dragId="fillPartAt(2) ?? undefined">
							<div :data-path="fillPartAt(2) ?? undefined" class="value">
								<InputPosition :modelValue="[gradient.to[0], gradient.to[1]]" :step="RATIO_STEP" @update:modelValue="setEnds(gradient.from, asVec($event))" />
							</div>
						</ParameterTreeItem>
					</template>
				</template>
			</ParameterTreeItem>
			<ParameterTreeItem
				v-model:open="lineOpen"
				label="Stroke"
				:icon="swatches ? 'ph:sliders-horizontal' : undefined"
				expandable
				:selected="!swatches && !linesApart && isSelected('stroke')"
				:menuItems="() => menuOf(swatches ? 'width' : 'stroke')"
				:dragId="dragIdOf('stroke')"
				@select="swatches ? addBy($event, () => (lineOpen = !lineOpen)) : select('stroke')"
			>
				<template v-if="only !== null && !swatches" #labelEnd>
					<PaintRowEnd v-bind="saidOf('stroke')" @pin="mark('stroke', 'pin')" @hide="mark('stroke', 'hide')" @expression="editExpression('stroke')" />
				</template>
				<!--
					Its color, where the two are not squares above, and how wide it is beside that: what
					matters most of it, on one row. Open, each is on a row of its own under it, with the rest.
				-->
				<div class="line" :class="{ apart: linesApart }">
				<div v-if="!swatches && !linesApart" class="color" data-takes-reference data-paint="stroke" @focusin="select('stroke')">
					<InputColor alpha :modelValue="flatFill(paint.stroke)" :mixed="mixedColors('stroke')" :menuItems="() => menuOf('stroke')" @update:modelValue="setStroke" />
				</div>
				<div v-if="!linesApart" class="width" :class="{ beside: !swatches }" data-takes-reference data-paint="width" @focusin="select('width')">
					<MixedNumber
						leftIcon="mdi:format-line-weight"
						:values="valuesOf('width')"
						:items="menuOf('width')"
						:min="0"
						:disabled="unlined"
						@update:values="setNumbers('width', $event)"
					/>
				</div>
				<InputClear
					v-if="!swatches && paint.stroke !== 'none'"
					tooltip="No Stroke"
					@click="setStroke('none')"
				/>
				</div>
				<template #children>
					<ParameterTreeItem
						v-if="linesApart"
						label="Color"
						:selected="isSelected('stroke')"
						:menuItems="() => menuOf('stroke')"
						:dragId="dragIdOf('stroke')"
						@select="select('stroke')"
					>
						<div class="color" data-takes-reference data-paint="stroke" @focusin="select('stroke')">
							<InputColor alpha :modelValue="flatFill(paint.stroke)" :mixed="mixedColors('stroke')" :menuItems="() => menuOf('stroke')" @update:modelValue="setStroke" />
						</div>
					</ParameterTreeItem>
					<ParameterTreeItem
						v-if="linesApart"
						label="Width"
						:selected="isSelected('width')"
						:menuItems="() => menuOf('width')"
						:dragId="dragIdOf('width')"
						@select="select('width')"
					>
						<template v-if="only !== null" #labelEnd>
							<PaintRowEnd v-bind="saidOf('width')" @pin="mark('width', 'pin')" @hide="mark('width', 'hide')" @expression="editExpression('width')" />
						</template>
						<div class="width" data-takes-reference data-paint="width" @focusin="select('width')">
							<MixedNumber
								leftIcon="mdi:format-line-weight"
								:values="valuesOf('width')"
								:items="menuOf('width')"
								:min="0"
								:disabled="unlined"
								@update:values="setNumbers('width', $event)"
							/>
						</div>
					</ParameterTreeItem>
					<ParameterTreeItem
						label="Cap"
						:selected="isSelected('cap')"
						:menuItems="() => menuOf('cap')"
						:dragId="dragIdOf('cap')"
						@select="select('cap')"
					>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('cap')" @pin="mark('cap', 'pin')" @hide="mark('cap', 'hide')" @expression="editExpression('cap')" />
				</template>
						<div data-takes-reference @focusin="select('cap')">
							<InputEnum
								:modelValue="(mixed('cap') ? null : paint.cap) as Paint['cap']"
								:options="[...LINE_CAPS]"
								:icons="capIcons"
								:disabled="unlined"
								:labelizer="capitalCase"
								@update:modelValue="set({ cap: $event })"
							/>
						</div>
					</ParameterTreeItem>
					<ParameterTreeItem
						label="Join"
						:selected="isSelected('join')"
						:menuItems="() => menuOf('join')"
						:dragId="dragIdOf('join')"
						@select="select('join')"
					>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('join')" @pin="mark('join', 'pin')" @hide="mark('join', 'hide')" @expression="editExpression('join')" />
				</template>
						<div data-takes-reference @focusin="select('join')">
							<InputEnum
								:modelValue="(mixed('join') ? null : paint.join) as Paint['join']"
								:options="[...LINE_JOINS]"
								:icons="joinIcons"
								:disabled="unlined"
								:labelizer="capitalCase"
								@update:modelValue="set({ join: $event })"
							/>
						</div>
					</ParameterTreeItem>
					<!-- As many times the width a mitered corner may reach before it is cut off, which only a miter join goes by. -->
					<ParameterTreeItem
						label="Miter"
						:selected="isSelected('miterLimit')"
						:menuItems="() => menuOf('miterLimit')"
						:dragId="dragIdOf('miterLimit')"
						@select="select('miterLimit')"
					>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('miterLimit')" @pin="mark('miterLimit', 'pin')" @hide="mark('miterLimit', 'hide')" @expression="editExpression('miterLimit')" />
				</template>
						<div data-takes-reference data-paint="miterLimit" @focusin="select('miterLimit')">
							<MixedNumber
								:values="valuesOf('miterLimit')"
								:min="1"
								:disabled="unlined || !valuesOf('join').includes('miter')"
								@update:values="setNumbers('miterLimit', $event)"
							/>
						</div>
					</ParameterTreeItem>
					<ParameterTreeItem
						v-model:open="dashOpen"
						label="Dash"
						expandable
						:selected="isSelected('dash')"
						:menuItems="() => menuOf('dash')"
						:dragId="dragIdOf('dash')"
						@select="select('dash')"
					>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('dash')" @pin="mark('dash', 'pin')" @hide="mark('dash', 'hide')" @expression="editExpression('dash')" />
				</template>
						<div data-takes-reference @focusin="select('dash')">
							<!-- A list, since five kinds with their pictures do not fit in a row. -->
							<InputDropdown
								:modelValue="dashKind as DashKind"
								:options="[...DASH_KINDS]"
								:icons="dashIcons"
								:disabled="unlined"
								:labelizer="capitalCase"
								@update:modelValue="setDashKind"
							/>
						</div>
						<template #children>
						<!--
							The lengths themselves: a dash, then a gap, and so on in turn. Changing them makes
							the dash its own. The rows stay whatever the dash is, so that nothing moves as it
							changes, and only say when they have no part in it: a solid line has no lengths
							and nothing to begin along.
						-->
						<ParameterTreeItem
							label="Pattern"
							:hint="{ title: 'Pattern', description: 'How long a dash is, then a gap, and so on in turn.' }"
							:selected="isSelected('dash')"
							:menuItems="() => menuOf('dash')"
							:dragId="dragIdOf('dash')"
							@select="select('dash')"
						>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('dash')" @pin="mark('dash', 'pin')" @hide="mark('dash', 'hide')" @expression="editExpression('dash')" />
				</template>
							<div data-takes-reference @focusin="select('dash')">
								<InputNumberList
									:modelValue="mixed('dash') ? [] : paint.dash"
									:min="0"
									:atLeast="1"
									:disabled="unlined || mixed('dash') || paint.dash.length === 0"
									@update:modelValue="set({ dash: $event })"
								/>
							</div>
						</ParameterTreeItem>
						<ParameterTreeItem
							label="Offset"
							:selected="isSelected('dashOffset')"
							:menuItems="() => menuOf('dashOffset')"
							:dragId="dragIdOf('dashOffset')"
							@select="select('dashOffset')"
						>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('dashOffset')" @pin="mark('dashOffset', 'pin')" @hide="mark('dashOffset', 'hide')" @expression="editExpression('dashOffset')" />
				</template>
							<div data-takes-reference data-paint="dashOffset" @focusin="select('dashOffset')">
								<MixedNumber
									:values="valuesOf('dashOffset')"
									:disabled="unlined || valuesOf('dash').every(dash => dash.length === 0)"
									@update:values="setNumbers('dashOffset', $event)"
								/>
							</div>
						</ParameterTreeItem>
						</template>
					</ParameterTreeItem>
				</template>
			</ParameterTreeItem>
			<!-- Of the whole of it: its fill and its line as one, over what is under them. -->
			<ParameterTreeItem
				label="Opacity"
				:selected="isSelected('opacity')"
				:menuItems="() => menuOf('opacity')"
				:dragId="dragIdOf('opacity')"
				@select="select('opacity')"
			>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('opacity')" @pin="mark('opacity', 'pin')" @hide="mark('opacity', 'hide')" @expression="editExpression('opacity')" />
				</template>
				<div data-takes-reference data-paint="opacity" @focusin="select('opacity')">
					<MixedNumber
						:values="valuesOf('opacity')"
						:min="0"
						:max="1"
						:step="0.01"
						:display="PERCENT"
						suffix="%"
						:bar="true"
						@update:values="setNumbers('opacity', $event)"
					/>
				</div>
			</ParameterTreeItem>
			<ParameterTreeItem
				label="Blend"
				:selected="isSelected('blend')"
				:menuItems="() => menuOf('blend')"
				:dragId="dragIdOf('blend')"
				@select="select('blend')"
			>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('blend')" @pin="mark('blend', 'pin')" @hide="mark('blend', 'hide')" @expression="editExpression('blend')" />
				</template>
				<div data-takes-reference @focusin="select('blend')">
					<InputDropdown
						:modelValue="(mixed('blend') ? null : valuesOf('blend')[0]) as Paint['blend']"
						:options="[...BLEND_MODES]"
						:labelizer="capitalCase"
						@update:modelValue="set({ blend: $event })"
					/>
				</div>
			</ParameterTreeItem>
		</ParameterTree>
	</div>
</template>

<style scoped>
/* After what it is a style of, if there is anything to say of that. */
.PaintControls:not(:first-child) {
	margin-top: var(--tq-gap-control);
	padding-top: var(--tq-gap-control);
	border-top: 1px solid var(--tq-color-border);
}
.head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	margin-bottom: var(--tq-gap-related);
}
.heading {
	margin: 0;
	padding-inline: 3px;
	font: inherit;
	/* A part of what is in the panel, as its parameters are, and not a title of the panel. */
	color: var(--tq-color-text-mute);
}
/* A color, or that there is none, and what takes it away at the end. */
.color {
	display: flex;
	flex: 1;
	gap: var(--tq-gap-related);
	align-items: center;
	min-width: 0;
}
.color > :deep(.TqInputColor),
.color > .ramp {
	flex: 1;
	min-width: 0;
}
/* A gradient as it looks, over what shows through where it is clear. Pressing it shows its stops. */
.ramp {
	height: var(--tq-input-height);
	padding: 0;
	border: 0;
	border-radius: var(--tq-radius-input);
	overflow: hidden;
	cursor: pointer;
	background-color: #fff;
	background-image:
		linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%),
		linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%);
	background-position:
		0 0,
		4px 4px;
	background-size: 8px 8px;
}
.ramp > span {
	display: block;
	width: 100%;
	height: 100%;
}
.stops {
	padding-block: var(--tq-gap-related);
}
.fill-kind-whole {
	display: flex;
	flex: 1 1 0;
	min-width: 0;
}
.fill-kind-whole > * {
	flex: 1 1 0;
	min-width: 0;
}
.fill-kind {
	display: flex;
	flex: none;
}
/* Code for what one of them says, across the panel, as it is longer than a value. */
.expression {
	display: flex;
	gap: var(--tq-gap-related);
	align-items: center;
	margin-bottom: var(--tq-gap-related);
}
.expression > .of {
	flex: none;
	padding-inline: 3px;
	color: var(--tq-color-text-mute);
}
.expression > input {
	flex: 1;
	min-width: 0;
	height: var(--tq-input-height);
	padding-inline: 0.5em;
	border: 0;
	border-radius: var(--tq-radius-input);
	outline: 1px solid var(--tq-color-accent);
	background: var(--tq-color-input);
	color: var(--tq-color-text);
	font-family: var(--tq-font-code);
	font-size: inherit;
}
/* What is said of a line on its row, side by side. */
.line {
	display: flex;
	gap: var(--tq-gap-related);
	align-items: center;
	min-width: 0;
}
/* With its color and width under it, only what takes it away, at the end. */
.line.apart {
	justify-content: flex-end;
}
.width {
	flex: 1;
	min-width: 0;
}
/* Beside the color of the line, no wider than a width needs. */
.width.beside {
	flex: none;
	width: 5.5em;
}
</style>
