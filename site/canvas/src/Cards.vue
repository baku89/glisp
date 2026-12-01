<script setup lang="ts">
/**
 * The cards of a program, over the canvas, each where it says it is: what it is called, to take
 * hold of it by, and what it is, to change there. They are as large on screen however far in or
 * out the canvas is, as a guide is as thin.
 */
import { arrowHead } from '@glisp/tweeq'
import { displayedAs } from '@glisp/tweeq/numberField'
import { Icon } from 'tweeq/Icon'
import { InputBind } from 'tweeq/InputBind'
import { InputButton } from 'tweeq/InputButton'
import { InputCheckbox } from 'tweeq/InputCheckbox'
import { InputColor } from 'tweeq/InputColor'
import { InputDropdown } from 'tweeq/InputDropdown'
import { InputNumber } from 'tweeq/InputNumber'
import { InputString } from 'tweeq/InputString'
import { InputTranslate } from 'tweeq/InputTranslate'
import { InputVec } from 'tweeq/InputVec'

import { useEventListener } from '@vueuse/core'
import { colorOfReference } from '@glisp/tweeq/typeColor'
import { useThemeStore } from 'tweeq/stores/theme'
import { MULTI_SELECT_HOST, useMultiSelectStore } from 'tweeq/stores/multiSelect'
import { nextTick, onBeforeUnmount, provide, ref, useTemplateRef, watch } from 'vue'

import type { IO } from '@glisp/lang'

import { type Card, CARD_WIDEST, CARD_WIDTHS } from './cards'

const props = defineProps<{
	/** Each card, and where on screen it is. */
	cards: readonly { readonly card: Card; readonly left: number; readonly top: number }[]
	selected: readonly string[]
	/** A press on one only chooses it, for something else. */
	picking?: boolean
	/** From a card that is selected to each thing that goes by it, on screen. */
	links: readonly { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[]
	/** Whether what is written at `path` can refer to the card at `row`. */
	canLink: (row: string, path: string) => boolean
	/** Have all that `write` changes be one thing to undo. */
	batch: (write: () => void) => void
	/** Whether the action `id` would be done at once, as what is selected is all it needs. */
	runsNow?: (id: string) => boolean
	/** The rows that have just fired, or been done: each lights up for a moment. */
	firing?: readonly string[]
}>()

/** What something to do is called: an action by its own word for it. */
const labelOf = (card: Card): string =>
	card.asks !== undefined ? ((card.value as { label?: string }).label ?? card.asks) : (card.value as IO).description

const theme = useThemeStore()
const emit = defineEmits<{
	/** The action `id` is to be done, once it has what it needs: asked for, or what is selected. */
	ask: [id: string]
	/** One was pressed, to select it, along with what is selected already with SHIFT. */
	select: [row: string, adding: boolean]
	pick: [row: string]
	/** One is taken to a place on screen, where its corner goes: or a copy of it is, and it stays, with `copy`. */
	move: [row: string, left: number, top: number, copy: boolean]
	set: [row: string, value: number | string | boolean | readonly number[]]
	menu: [x: number, y: number, row: string]
	/** The card at `row` is to be as wide as `width`, on screen. */
	resize: [row: string, width: number]
	/** What is written at `path` is to refer to the card at `row`. */
	link: [row: string, path: string]
	/** The card at `row` is to be called `name`. */
	rename: [row: string, name: string]
	/** What is done from here until `release` is one thing to undo. */
	hold: []
	release: []
}>()

// Several cards selected are several fields selected, to be changed together as fields are: each
// field says which card it is of, by the same thing each time, for it to be found by.
const dataOfRow = new Map<string, { readonly card: string }>()
function dataOf(row: string): { readonly card: string } {
	let data = dataOfRow.get(row)
	if (data === undefined) dataOfRow.set(row, (data = { card: row }))
	return data
}
provide(MULTI_SELECT_HOST, { batch: write => props.batch(write) })
const multiSelect = useMultiSelectStore()
/** Whether the fields selected together are so because their cards are. */
let together = false
watch(
	() => props.selected.filter(row => props.cards.some(({ card }) => card.row === row)).join('\n'),
	async joined => {
		const rows = joined === '' ? [] : joined.split('\n')
		if (rows.length < 2 && !together) return
		together = rows.length >= 2
		await nextTick()
		const chosen = new Set<unknown>(rows.length >= 2 ? rows.map(dataOf) : [])
		multiSelect.selectWhere(data => chosen.has(data))
	}
)

/** The card whose name is being typed, where it is, and the name as it is being typed. */
const renaming = ref<string | null>(null)
const renamed = ref('')
const $name = useTemplateRef<HTMLInputElement[]>('$name')

/** Whether the keyboard is with the canvas, and not with a field or a list of rows somewhere. */
function isWithCanvas(): boolean {
	const active = window.document.activeElement
	if (active === null || active === window.document.body) return true
	if (active.matches('input, textarea, [contenteditable]')) return false
	return active.closest('.CanvasView') !== null
}

/** The card that was pressed last, if nothing else has been pressed since: selected from here, and not from a list. */
let pressedHere: string | null = null
useEventListener(
	window,
	'pointerdown',
	(event: PointerEvent) => {
		const card = (event.target as Element | null)?.closest?.('.Cards .card')
		pressedHere = card?.getAttribute('data-row') ?? null
	},
	{ capture: true }
)
const isTyping = (): boolean => window.document.activeElement?.matches('input, textarea, [contenteditable]') ?? false

// ENTER on the one card that is selected is to call it something else, there on the canvas: before
// a list of rows hears of it, which would have the row of the card renamed where it is listed.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		if (event.key !== 'Enter' || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
		if (renaming.value !== null || props.selected.length !== 1) return
		// A card that was selected by pressing it here is renamed here, wherever the keyboard was before.
		if (!isWithCanvas() && (pressedHere !== props.selected[0] || isTyping())) return
		const found = props.cards.find(({ card }) => card.row === props.selected[0])
		if (found === undefined || found.card.name === null) return
		event.preventDefault()
		event.stopImmediatePropagation()
		renaming.value = found.card.row
		renamed.value = found.card.name
		void nextTick(() => {
			$name.value?.[0]?.focus()
			$name.value?.[0]?.select()
		})
	},
	{ capture: true }
)

/** What was typed is what it is called, unless it is nothing or what it was. */
function commitName(): void {
	const row = renaming.value
	if (row === null) return
	renaming.value = null
	const name = renamed.value.trim()
	const before = props.cards.find(({ card }) => card.row === row)?.card.name
	if (name !== '' && name !== before) emit('rename', row, name)
}

/** How far a press has to go before it is a drag, so that a click moves nothing. */
const DRAG_SLOP = 3

/** The card taken hold of, and how far its corner is from where it was taken. */
let dragged: { row: string; dx: number; dy: number; moved: boolean; fromX: number; fromY: number; at?: readonly [number, number] } | null = null

function onPress(event: PointerEvent, row: string, left: number, top: number, picking: boolean): void {
	if (event.button !== 0) return
	if (picking) {
		emit('pick', row)
		return
	}
	emit('select', row, event.shiftKey)
	dragged = { row, dx: event.clientX - left, dy: event.clientY - top, moved: false, fromX: event.clientX, fromY: event.clientY }
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onDrag(event: PointerEvent): void {
	if (dragged === null) return
	if (!dragged.moved) {
		if (Math.hypot(event.clientX - dragged.fromX, event.clientY - dragged.fromY) < DRAG_SLOP) return
		dragged.moved = true
		emit('hold')
	}
	dragged.at = [event.clientX - dragged.dx, event.clientY - dragged.dy]
	emit('move', dragged.row, dragged.at[0], dragged.at[1], event.altKey)
}

// Option says at once, held or let go of at any time while one is dragged, whether a copy goes instead.
useEventListener(window, ['keydown', 'keyup'], (event: KeyboardEvent) => {
	if (event.key !== 'Alt' || !dragged?.moved || dragged.at === undefined) return
	emit('move', dragged.row, dragged.at[0], dragged.at[1], event.type === 'keydown')
})

function onRelease(): void {
	if (dragged?.moved) emit('release')
	dragged = null
}

/** The card whose edge is taken, to make it as wide as it is pulled, and how far its left side is from the pointer's. */
let widened: { row: string; left: number; moved: boolean; fromX: number } | null = null

function onEdgePress(event: PointerEvent, row: string): void {
	if (event.button !== 0) return
	const card = (event.currentTarget as HTMLElement).closest('.card')
	if (card === null) return
	emit('select', row, event.shiftKey)
	widened = { row, left: card.getBoundingClientRect().left, moved: false, fromX: event.clientX }
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onEdgeDrag(event: PointerEvent, card: Card): void {
	if (widened === null) return
	if (!widened.moved) {
		if (Math.abs(event.clientX - widened.fromX) < DRAG_SLOP) return
		widened.moved = true
		emit('hold')
	}
	const { least } = CARD_WIDTHS[card.kind]
	emit('resize', widened.row, Math.max(least, Math.min(CARD_WIDEST, event.clientX - widened.left)))
}

function onEdgeRelease(): void {
	if (widened?.moved) emit('release')
	widened = null
}

/** A card pulled out to what is to go by it, as After Effects' pick whip is, the other way round. */
const whip = ref<{ x1: number; y1: number; x2: number; y2: number; lands: boolean } | null>(null)
let marked: Element | null = null
/** Which of how something is painted is a color. The rest of what takes a card is a number. */
const COLORS_OF_PAINT: ReadonlySet<string> = new Set(['fill', 'stroke'])

let endWhip: (() => void) | null = null
onBeforeUnmount(() => endWhip?.())

function mark(target: Element | null): void {
	marked?.classList.remove('link-target')
	marked = target
	marked?.classList.add('link-target')
}

/** What is written under the pointer, in an inspector or a list of rows, that can refer to the card. */
function fieldAt(row: string, x: number, y: number): { element: Element; path: string | null } | null {
	const under = window.document.elementFromPoint(x, y)
	// How something is painted is not a field of what is written, and takes a card of its own kind.
	const paint = under?.closest('[data-paint]')
	if (paint) {
		const kind = props.cards.find(({ card }) => card.row === row)?.card.kind
		const asked = COLORS_OF_PAINT.has(paint.getAttribute('data-paint')!) ? 'color' : 'number'
		return kind === asked ? { element: paint, path: null } : null
	}
	const field = under?.closest('.value[data-path]')
	const fieldPath = field?.getAttribute('data-path')
	if (field && fieldPath != null && props.canLink(row, fieldPath)) return { element: field, path: fieldPath }
	const item = under?.closest('.TqParameterTreeItem')
	const path = item?.querySelector('.row .row-path')?.getAttribute('data-path')
	if (!item || path == null || !props.canLink(row, path)) return null
	return { element: item.querySelector(`.value[data-path="${CSS.escape(path)}"]`) ?? item, path }
}

/** The card at `row` is pulled, by the press that `event` is and from where it is, onto what is to go by it. */
function whipFrom(row: string, event: PointerEvent): void {
	// From the middle of the card, whose menu it is pulled out of.
	const box = window.document.querySelector(`.Cards .card[data-row="${CSS.escape(row)}"]`)?.getBoundingClientRect()
	const [x1, y1] = box ? [box.left + box.width / 2, box.top + box.height / 2] : [event.clientX, event.clientY]
	let over: { element: Element; path: string | null } | null = null
	const onMove = (move: PointerEvent): void => {
		over = fieldAt(row, move.clientX, move.clientY)
		mark(over?.element ?? null)
		window.document.body.classList.add('glisp-linking')
		whip.value = { x1, y1, x2: move.clientX, y2: move.clientY, lands: over !== null }
	}
	const onUp = (): void => {
		const landed = over
		endWhip?.()
		if (landed === null) return
		if (landed.path !== null) emit('link', row, landed.path)
		// What has no path says for itself what it does with it.
		else landed.element.dispatchEvent(new CustomEvent('glisp-link', { bubbles: true, detail: { row } }))
	}
	const onKey = (key: KeyboardEvent): void => {
		if (key.key === 'Escape') endWhip?.()
	}
	endWhip = () => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('keydown', onKey)
		mark(null)
		window.document.body.classList.remove('glisp-linking')
		whip.value = null
		endWhip = null
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('keydown', onKey)
}

defineExpose({ whipFrom })
</script>

<template>
	<div class="Cards">
		<svg v-if="links.length > 0" class="links">
			<line v-for="(link, i) in links" :key="i" v-bind="link" />
		</svg>
		<div
			v-for="{ card, left, top } in cards"
			:key="card.row"
			class="card"
			:class="{ selected: selected.includes(card.row), picking, sized: card.width !== null, firing: firing?.includes(card.row) }"
			:style="{ left: `${left}px`, top: `${top}px`, ...(card.width !== null ? { width: `${card.width}px` } : {}) }"
			:data-row="card.row"
			:data-link-row="card.row"
			@contextmenu.prevent.stop="emit('menu', $event.clientX, $event.clientY, card.row)"
			@focusin="emit('hold')"
			@focusout="emit('release')"
		>
			<input
				v-if="renaming === card.row"
				ref="$name"
				v-model="renamed"
				class="name-field"
				:size="Math.max(renamed.length, 3)"
				spellcheck="false"
				@pointerdown.stop
				@keydown.enter.prevent.stop="commitName"
				@keydown.esc.prevent.stop="renaming = null"
				@keydown.stop
				@blur="commitName"
			/>
			<span
				v-else
				class="handle"
				:class="{ titled: card.shows.name && card.name !== null }"
				@pointerdown.stop="onPress($event, card.row, left, top, picking ?? false)"
				@pointermove="onDrag"
				@pointerup="onRelease"
				@pointercancel="onRelease"
			>
				<Icon v-if="!(card.shows.name && card.name !== null)" class="dots" icon="mdi:drag-vertical" />
				<Icon v-if="card.kind === 'other' || (card.icon !== null && card.kind !== 'color')" class="kind" :icon="card.icon ?? 'mdi:tag-outline'" />
				<span v-if="card.shows.name && card.name !== null" class="name">{{ card.name }}</span>
			</span>
			<div v-if="card.kind !== 'other'" class="value" :class="card.kind" @pointerdown.stop="picking || emit('select', card.row, $event.shiftKey)">
				<InputNumber
					v-if="card.kind === 'number'"
					v-bind="displayedAs(card.options)"
					:modelValue="card.value as number"
					:disabled="!card.written"
					:multiSelectData="dataOf(card.row)"
					@update:modelValue="emit('set', card.row, $event)"
				/>
				<InputColor
					v-else-if="card.kind === 'color'"
					alpha
					:modelValue="card.value as string"
					:disabled="!card.written"
					:multiSelectData="dataOf(card.row)"
					@update:modelValue="emit('set', card.row, $event)"
				/>
				<!-- With room for it, a color is there as it is written as well, beside its swatch. -->
				<InputString
					v-if="card.kind === 'color' && card.shows.more"
					class="more"
					:modelValue="card.value as string"
					:disabled="!card.written"
					@update:modelValue="emit('set', card.row, $event)"
				/>
				<InputCheckbox
					v-else-if="card.kind === 'boolean'"
					:modelValue="card.value as boolean"
					:disabled="!card.written"
					:multiSelectData="dataOf(card.row)"
					@update:modelValue="emit('set', card.row, $event)"
				/>
				<!-- A place is a pad to drag, with its numbers side by side only where there is room for them. -->
				<InputTranslate
					v-else-if="card.kind === 'point'"
					:modelValue="card.value as [number, number]"
					:disabled="!card.written"
					:multiSelectData="dataOf(card.row)"
					@update:modelValue="emit('set', card.row, $event)"
				/>
				<InputVec
					v-if="card.kind === 'point' && card.shows.more"
					class="more"
					:modelValue="card.value as [number, number]"
					:disabled="!card.written"
					@update:modelValue="emit('set', card.row, $event as readonly number[])"
				/>
				<InputDropdown
					v-else-if="card.kind === 'choice'"
					:modelValue="card.value"
					:options="[...(card.choices ?? [])]"
					:icons="card.choiceIcons ? [...card.choiceIcons] : undefined"
					:disabled="!card.written"
					:multiSelectData="dataOf(card.row)"
					@update:modelValue="emit('set', card.row, $event as string)"
				/>
				<!--
					Something to do, done from here as often as it is pressed. One that still needs
					something is asked for it first, in a form, unless what is selected is what it
					needs: it says which by its icon and by going on with `…`, as a menu does.
				-->
				<span v-else-if="card.kind === 'action'" class="action">
					<InputButton
						v-if="card.asks !== undefined"
						:icon="runsNow?.(card.asks) ? 'mdi:play' : 'mdi:play-outline'"
						:label="runsNow?.(card.asks) ? labelOf(card) : `${labelOf(card)}…`"
						:subtle="!runsNow?.(card.asks)"
						:tooltip="runsNow?.(card.asks) ? 'Do it with what is selected' : 'Asks for what it needs first'"
						@click="emit('ask', card.asks)"
					/>
					<InputButton v-else icon="mdi:play" :label="labelOf(card)" tooltip="Do it" @click="(card.value as IO).run()" />
				</span>
				<!-- When something happens, by a key or a button: pressed again here to be another. -->
				<InputBind
					v-else-if="card.kind === 'emitter'"
					:modelValue="card.bind ?? ''"
					placeholder="Press to set"
					@update:modelValue="emit('set', card.row, $event)"
				/>
				<InputString
					v-else-if="card.kind === 'text'"
					:modelValue="card.value as string"
					:disabled="!card.written"
					:multiSelectData="dataOf(card.row)"
					@update:modelValue="emit('set', card.row, $event)"
				/>
			</div>
			<!-- Its edge, pulled to make it wider or narrower: which is how much of what it is it shows. -->
			<span
				v-if="!picking"
				class="edge"
				@pointerdown.stop="onEdgePress($event, card.row)"
				@pointermove="onEdgeDrag($event, card)"
				@pointerup="onEdgeRelease"
				@pointercancel="onEdgeRelease"
			/>
		</div>
		<Teleport to="body">
			<svg v-if="whip !== null" class="card-whip" :class="{ lands: whip.lands }" :style="{ '--whip-color': colorOfReference(theme.monacoTheme.rules) }">
				<line :x1="whip.x1" :y1="whip.y1" :x2="whip.x2" :y2="whip.y2" />
				<polygon :points="arrowHead(whip.x1, whip.y1, whip.x2, whip.y2, whip.lands)" />
			</svg>
		</Teleport>
	</div>
</template>

<style scoped>
.Cards {
	position: absolute;
	inset: 0;
	overflow: hidden;
	pointer-events: none;
}
.card {
	position: absolute;
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 3px;
	border: 1px solid var(--tq-color-border);
	border-radius: 6px;
	background: var(--tq-color-background);
	box-shadow: 0 1px 4px var(--tq-color-shadow);
	pointer-events: auto;
	white-space: nowrap;
}
.card.selected {
	border-color: var(--tq-color-accent);
	box-shadow: 0 0 0 1px var(--tq-color-accent);
}
.links {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
}
.links line {
	stroke: var(--tq-color-info);
	stroke-width: 1;
	stroke-dasharray: 3 3;
}
/* What a card is taken hold of by: a strip down its side, with what it is called on it if it shows that. */
.handle {
	align-self: stretch;
	display: flex;
	align-items: center;
	color: var(--tq-color-text-mute);
	font-size: 11px;
	cursor: grab;
	user-select: none;
}
.handle {
	gap: 3px;
}
.handle.titled {
	padding: 0 3px;
}
/* What it is called gives way to what it is, where there is not room for all of it. */
.handle .name {
	overflow: hidden;
	text-overflow: ellipsis;
}
.card.sized {
	box-sizing: border-box;
}
.card.sized .handle {
	flex: 0 1 auto;
	min-width: 0;
}
.card.sized .handle > :not(.name) {
	flex: none;
}
/* What changes it has the room that is left, and fills it, however wide the card is. */
.card.sized .value {
	flex: 1 1 0;
	width: auto;
	min-width: 0;
	display: flex;
	gap: 4px;
	align-items: center;
	justify-content: flex-end;
}
.card.sized .value > *,
.card.sized .value .action > * {
	flex: 1 1 0;
	min-width: 0;
}
/* A swatch, a pad and a tick are as large as they are, at the far side, with what more there is to show beside them. */
.card.sized .value.color > :first-child,
.card.sized .value.point > :first-child,
.card.sized .value.boolean > :first-child {
	flex: none;
}
/* The edge a card is made wider by: nothing to see, over its right side. */
.edge {
	position: absolute;
	top: 0;
	right: -3px;
	bottom: 0;
	width: 7px;
	cursor: ew-resize;
}
/* A card is taken by dots down its side, as what can be dragged is. */
.handle .dots {
	margin: 0 -5px 0 -4px;
	opacity: 0.5;
}
.handle .kind {
	font-size: 14px;
}
/* What a card is called, while it is being typed. */
.name-field {
	/* Only a line under it, as a name is renamed in a list of rows: the name stays where it was, as it was. */
	box-sizing: border-box;
	height: var(--tq-input-height);
	padding: 0 4px;
	border: none;
	border-bottom: 1px solid var(--tq-color-accent);
	border-radius: 0;
	outline: none;
	background: none;
	color: var(--tq-color-text);
	font: inherit;
	font-family: var(--tq-font-code, monospace);
	font-size: 11px;
}
.picking .handle {
	cursor: crosshair;
}
/* A field is as wide as it is given room, so each is given as much as it is read in. */
.value.number,
.value.text,
.value.choice {
	width: 76px;
}
/* A color is a square of it, as a swatch is. */
.card:not(.sized) .value.color {
	width: var(--tq-input-height);
}
.card.sized .value.color > :first-child {
	width: var(--tq-input-height);
}
</style>

<style>
/* Fired just now: it lights up, and fades back as it was. */
.card.firing {
	animation: card-fired 0.4s ease-out;
}
@keyframes card-fired {
	from {
		border-color: var(--tq-color-accent);
		box-shadow:
			0 0 0 2px var(--tq-color-accent),
			0 0 12px 2px var(--tq-color-accent);
	}
}

/* Something to do: its button. */
.value.action,
.action {
	display: flex;
	gap: 2px;
	align-items: center;
}

/* On the page, over the panels a card is pulled onto. */
.card-whip {
	position: fixed;
	inset: 0;
	z-index: 200;
	width: 100%;
	height: 100%;
	pointer-events: none;
}
.card-whip line {
	stroke: var(--whip-color, var(--tq-color-info));
	stroke-width: 1.5;
}
.card-whip polygon {
	fill: var(--whip-color, var(--tq-color-info));
}
/* What a card would be referred to by, if let go there, where it has no look of its own for that. */
[data-paint].link-target {
	border-radius: var(--tq-radius-input);
	box-shadow: 0 0 0 1px var(--tq-color-accent);
}
</style>
