<script setup lang="ts">
import type { AST } from '@glisp/lang'
import { useEventListener } from '@vueuse/core'
import { InputButton } from 'tweeq/InputButton'
import { InputColor } from 'tweeq/InputColor'
import { InputDropdown } from 'tweeq/InputDropdown'
import { InputEnum } from 'tweeq/InputEnum'
import { InputNumberList } from 'tweeq/InputNumberList'
import { Menu, type MenuItem } from 'tweeq/Menu'
import { ParameterTree, ParameterTreeItem } from 'tweeq/ParameterGrid'
import { Popover } from 'tweeq/Popover'
import { useAppConfigStore } from 'tweeq/stores/appConfig'
import { computed, inject, nextTick, ref, useTemplateRef, watch } from 'vue'

import { type GlispDocument, LINKER, MixedNumber, SELECTION } from '@glisp/tweeq'
import { isMixed } from '@glisp/tweeq/multiRows'
import { capitalCase, enumIconsOf, parseSource } from '@glisp/tweeq/structure'

import { DASH_ICONS, DASH_KINDS, type DashKind, dashKindOf, dashOf } from './dashes'
import { LINE_CAPS, LINE_JOINS, lineCapType, lineJoinType, NO_PAINT, type Paint } from './graphics'
import PaintRowEnd from './PaintRowEnd.vue'
import PaintSwatches from './PaintSwatches.vue'
import { paintArgument, paintExtracted, paintMarked, paintReferringTo, paintSaid, paintSource, paintWholeExtracted, paintWritten, strokeWithWidth, withPaintsSwapped, withPaintThrough } from './paintArguments'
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

const paintsOf = (key: keyof Paint) =>
	key === 'fill' || key === 'stroke' || unlined.value ? paints.value : lined.value

const valuesOf = <K extends keyof Paint>(key: K): Array<Paint[K]> =>
	paintsOf(key).map(({ paint }) => paint[key])

const mixed = (key: keyof Paint): boolean =>
	isMixed(valuesOf(key).map(value => (Array.isArray(value) ? value.join() : value)))

/** Each color there is among them, once, where they differ, for all of them to be seen side by side. */
const mixedColors = (key: 'fill' | 'stroke'): string[] | undefined => (mixed(key) ? [...new Set(valuesOf(key))] : undefined)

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
	if (next?.kind !== 'let') return false
	if (next !== props.document.root.value) props.document.setRoot(next)
	return true
}

function set(part: Partial<Paint>): void {
	const [key] = Object.keys(part) as Array<keyof Paint>
	setEach(paintsOf(key!).map(({ row }) => row), () => part)
}

/** Each of those with a line, to its own value. */
const setNumbers = (key: 'width' | 'miterLimit' | 'dashOffset', values: readonly number[]): void =>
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

const capIcons = enumIconsOf(lineCapType) ?? undefined
const joinIcons = enumIconsOf(lineJoinType) ?? undefined

/**
 * Whether all there is to a line is out. Most of the time its color and width will do. It is the
 * app's rather than a row's, so the inspector and Tool Options show the same, and it is kept.
 */
const lineOpen = useAppConfigStore().ref('glisp.canvas.paint.lineOpen', false)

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
const referenceMenuOf = (key: keyof Paint): MenuItem[] => [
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
const extracted = (key: keyof Paint) =>
	paintExtracted(props.document.root.value, props.document.env.value, props.rows, key)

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
	<div class="PaintControls" data-selects-rows>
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
				:fill="paint.fill"
				:stroke="paint.stroke"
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
		<ParameterTree :name="treeName" :labelWidth="labelWidth">
			<ParameterTreeItem
				v-if="!swatches"
				label="Fill"
				:selected="isSelected('fill')"
				:menuItems="() => menuOf('fill')"
				@select="select('fill')"
			>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('fill')" @pin="mark('fill', 'pin')" @hide="mark('fill', 'hide')" @expression="editExpression('fill')" />
				</template>
				<div class="color" data-takes-reference @focusin="select('fill')">
					<InputColor alpha :modelValue="paint.fill" :mixed="mixedColors('fill')" :menuItems="() => menuOf('fill')" @update:modelValue="set({ fill: $event })" />
					<InputButton
						v-if="paint.fill !== 'none'"
						ghost
						narrow
						icon="mdi:minus"
						tooltip="No Fill"
						@click="set({ fill: 'none' })"
					/>
				</div>
			</ParameterTreeItem>
			<ParameterTreeItem
				v-model:open="lineOpen"
				label="Stroke"
				:icon="swatches ? 'ph:sliders-horizontal' : undefined"
				expandable
				:selected="!swatches && isSelected('stroke')"
				:menuItems="() => menuOf(swatches ? 'width' : 'stroke')"
				@select="swatches ? addBy($event, () => (lineOpen = !lineOpen)) : select('stroke')"
			>
				<template v-if="only !== null && !swatches" #labelEnd>
					<PaintRowEnd v-bind="saidOf('stroke')" @pin="mark('stroke', 'pin')" @hide="mark('stroke', 'hide')" @expression="editExpression('stroke')" />
				</template>
				<!-- Its color, where the two are not squares above, and how wide it is beside that. -->
				<div class="line">
				<div v-if="!swatches" class="color" data-takes-reference @focusin="select('stroke')">
					<InputColor alpha :modelValue="paint.stroke" :mixed="mixedColors('stroke')" :menuItems="() => menuOf('stroke')" @update:modelValue="setStroke" />
				</div>
				<div class="width" :class="{ beside: !swatches }" data-takes-reference @focusin="select('width')">
					<MixedNumber
						leftIcon="mdi:format-line-weight"
						:values="valuesOf('width')"
						:items="menuOf('width')"
						:min="0"
						:disabled="unlined"
						@update:values="setNumbers('width', $event)"
					/>
				</div>
				<InputButton
					v-if="!swatches && paint.stroke !== 'none'"
					ghost
					narrow
					icon="mdi:minus"
					tooltip="No Stroke"
					@click="setStroke('none')"
				/>
				</div>
				<template #children>
					<ParameterTreeItem
						label="Cap"
						:selected="isSelected('cap')"
						:menuItems="() => menuOf('cap')"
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
						@select="select('miterLimit')"
					>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('miterLimit')" @pin="mark('miterLimit', 'pin')" @hide="mark('miterLimit', 'hide')" @expression="editExpression('miterLimit')" />
				</template>
						<div data-takes-reference @focusin="select('miterLimit')">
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
							@select="select('dashOffset')"
						>
				<template v-if="only !== null" #labelEnd>
					<PaintRowEnd v-bind="saidOf('dashOffset')" @pin="mark('dashOffset', 'pin')" @hide="mark('dashOffset', 'hide')" @expression="editExpression('dashOffset')" />
				</template>
							<div data-takes-reference @focusin="select('dashOffset')">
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
.color > :deep(.TqInputColor) {
	flex: 1;
	min-width: 0;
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
