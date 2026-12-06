<script lang="ts">
import type { InjectionKey } from 'vue'

/** That what a row holds is numbers opened, each a row of its own, for each to say no more than its row. */
const NUMBERS_OPEN: InjectionKey<() => boolean> = Symbol('glisp-numbers-open')
</script>

<script setup lang="ts">
import type { SlotCommand } from './structure'
import { arrowHead, nearestTo } from './linkPull'
import { type AST, type Diagnostic, type Env, infer, isHidden, isPinned, LitAST, MetaAST, nameOf, readByName, toAst, type TypeValue, UNIT } from '@glisp/lang'
import { Icon } from 'tweeq/Icon'
import { InputButton } from 'tweeq/InputButton'
import { InputClear } from 'tweeq/InputClear'
import { InputDropdown } from 'tweeq/InputDropdown'
import { InputRotary } from 'tweeq/InputRotary'
import { InputTranslate } from 'tweeq/InputTranslate'
import { Menu, type MenuItem } from 'tweeq/Menu'
import { Popover } from 'tweeq/Popover'
import { ParameterTreeContextKey, ParameterTreeItem } from 'tweeq/ParameterGrid'
import { useMultiSelectStore } from 'tweeq/stores/multiSelect'
import { useThemeStore } from 'tweeq/stores/theme'
import { type TooltipValue, vTooltip } from 'tweeq/Tooltip'

import { colorOfReference, colorOfType, markOfType } from './typeColor'

import { typeTip } from './typeTip'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useTemplateRef, watch } from 'vue'

import AstCodePopup from './AstCodePopup.vue'
import AstGapAdd from './AstGapAdd.vue'
import AstInline from './AstInline.vue'
import AstSlots from './AstSlots.vue'
import AstValue from './AstValue.vue'
import { iconOf, iconOfType } from './icons'
import { editMenuItems, missingMenuItems, referenceMenuItems, slotMenuItems, withCopyItems } from './menu'
import {
	COMMANDS_FOR,
	MORE_COMMANDS_FOR,
	ROW_MENUS,
	HOST_KEY, ALSO_SELECTED, BLOCK_OPENER, ISOLATED, LAYERS, LINKER, STEPPER, LOCKED, VALUE_PICKER, ROW_PICKER, ROW_DIVER, ROW_MARK, ROW_FAINT, OPEN_ROW, led, QUIETLY, RATIO_KEEPER, RENAMER, REVEALER, SELECTION, SHOWN_WHOLE, SOLVER, TITLED, VALUE_ICON } from './selection'
import {
	actionsOf,
	slotAlong,
	canSolve,
	elementAt,
	canStack,
	holdsRows,
	numbersFit,
	type NumbersFit,
	isOpenListed,
	isOpenRow,
	isProportional,
	layerLabelOf,
	listedSlots,
	isSizeInput,
	keepingRatio,
	type KeptRatio,
	problemOf,
	titleOf,
	isAngleInput,
	isTranslatable,
	kindIconOf,
	memberChoicesOf,
	memberOf,
	type Slot,
	kindLabelOf,
	referenceAbout,
	referredOf,
	sourceOf,
	viewOf,
	withOpenListed,
	withOpenRow,
	withProportional,
	parameterAt,
} from './structure'

const props = defineProps<{
	entry: Slot
	path: string
	/** Adds a new one in the gap above this row, among those that can grow. */
	insertBefore?: () => void
	read: (
		ast: AST,
		env: Env
	) => { value: unknown; diagnostics: readonly Diagnostic[] }
	show: (value: unknown, env: Env) => string
}>()

/** A new parent: what this slot's edit makes of the node holding it. */
const emit = defineEmits<{ change: [parent: AST] }>()

const ast = computed(() => props.entry.ast)
const update = (next: AST): void => emit('change', props.entry.replace(next))

const selection = inject(SELECTION)!

const view = computed(() =>
	viewOf(ast.value, props.entry.env, props.entry.expected)
)
/** What it is wanted as, of what it could be, by what it is: a point, of a point or one with handles. */
const member = computed(() => memberOf(props.entry.expected, ast.value, props.entry.env) ?? props.entry.expected)

const iconOfValue = inject(VALUE_ICON, null)
const icon = computed(() =>
	props.entry.role === 'step'
		? 'mdi:arrow-down-thin'
		: (props.entry.icon ??
			iconOfValue?.(props.read(readByName(ast.value), props.entry.env).value) ??
			iconOf(ast.value, props.entry.env, member.value) ??
			undefined)
)

// A row listed from further in, as what is on an artboard is, goes by the last of its keys.
const isBinding = computed(() => props.entry.key.split('/').at(-1)!.startsWith('binding:'))
/** A parameter of a function, whose name is what it is called in the body and by each call. */
const isParameter = computed(() => parameterAt(props.entry.key.split('/').at(-1)!) !== null)
const isFunction = computed(() => props.entry.role === 'function')

// A function says what it does; anything else, what it is expected to be.
/** What is wrong with what it comes to, which shows on the row as well as on its value. */
const problem = computed(() =>
	isFunction.value
		? null
		: problemOf(ast.value, props.entry.env, props.entry.expected, props.read)
)
// What is wrong with it comes first. Otherwise it is what is wanted there, by its icon and what
// that is called, with what the place is for under it.
/**
 * What the row says of itself where the pointer rests on its name: its type, and under that how it
 * comes about, as a reference or a call does, which no mark on the row says any more.
 */
const hint = computed((): TooltipValue => {
	if (problem.value !== null) return problem.value
	if (isFunction.value) return props.entry.doc ?? undefined
	const type = typeTip(member.value, props.entry.env, props.entry.doc ?? null)
	const kind = kindSaid.value
	if (kind === null) return type
	if (type == null) return kind
	if (typeof type === 'string') return { title: kind, description: type }
	return { ...type, description: [kind, type.description].filter(Boolean).join('\n') }
})

// A binding's name is edited on its label. What a call calls is an expression, so its
// code opens from the row. In the project, a row is what is drawn, and what is in another is
// given a name, or another, on its label as well.
const renamable = computed(
	() => isBinding.value || isParameter.value || (layers && !isFunction.value && !props.entry.absent)
)
// A row with no field of its own for it, such as these, opens it from itself.
const editingCode = ref(false)
const $anchor = useTemplateRef<HTMLElement>('$anchor')
// A row of the project shows no value to open from, so its label is what it opens from.
const $labelEnd = useTemplateRef<HTMLElement>('$labelEnd')
/** Where its menu was opened from, if not from here: what is then written opens from there. */
const menuFrom = shallowRef<HTMLElement | null>(null)
function editExpression(): void {
	if (locked.value) return
	if (menuFrom.value !== null) return void (editingCode.value = true)
	// What a row of the project holds is out of view, and is nowhere to open from.
	if ($value.value === null || layers) editingCode.value = true
	else $value.value.editExpression()
}
function canRename(name: string): boolean {
	return renamer?.can(props.path, name) ?? false
}
function rename(name: string): void {
	renamer?.apply(props.path, name)
}

const revealer = inject(REVEALER, null)
const $item = useTemplateRef<{ scrollIntoView(): void }>('$item')
const $value = useTemplateRef<{
	editValue: (() => void) | null
	editExpression(): void
	headInField: Slot | null
}>('$value')

const bareKind = computed(() =>
	ast.value.kind === 'meta' ? ast.value.expr.kind : ast.value.kind
)
/** A pipe, whose steps go down one after another rather than being held as the parts of a call are. */
const isPipe = computed(() => {
	const bare = ast.value.kind === 'meta' ? ast.value.expr : ast.value
	return bare.kind === 'call' && bare.head.kind === 'sym' && bare.head.name === '|>'
})
/**
 * How the guide along what is under it ends, which says what holds them as its brackets do in
 * code: a call round, a vector square, a record a brace. The steps of a pipe have arrows instead.
 */
const guide = computed(() =>
	isPipe.value ? 'none' : bareKind.value === 'call' ? 'round' : bareKind.value === 'record' ? 'brace' : 'square'
)
const layers = inject(LAYERS, false)

const renamer = inject(RENAMER, null)
const renaming = ref(false)

/**
 * Whether the row is open, which the program says, so that it stays so. What is not written yet has
 * nowhere to say it, and the row that an inspector is of is open only there.
 */
const openRow = inject(OPEN_ROW, null)
const openHere = ref(openRow?.() === props.path)
// The row an inspector is of may come to be another, with the same row here to show it.
watch(
	() => openRow?.() === props.path,
	is => {
		if (is) openHere.value = true
	}
)
/** Opened or closed, until the program says so, which is after what else this did, as adding to it. */
const opening = ref<boolean | null>(null)
const quietly = inject(QUIETLY, (write: () => void) => write())
const diver = inject(ROW_DIVER, null)
const marker = inject(ROW_MARK, null)
const fainter = inject(ROW_FAINT, null)
/** What the host has no use for, as what is among layers and is not drawn. */
const faint = computed(() => !props.entry.absent && (fainter?.(props.path) ?? false))
/** What the host says of this row, such as that it is the one being worked on. */
const mark = computed(() => (props.entry.absent ? null : (marker?.(props.path) ?? null)))
/** A double click goes into what the row is, as it does on what it draws, but for what is not written yet. */
const dive = (): boolean => !props.entry.absent && (diver?.(props.path) ?? false)
/** Among layers, a row lists what it holds at last, as a style does the path in it, which is what says it is open. */
const saysOpen = (): boolean => (layers ? isOpenListed(ast.value, props.entry.env) : isOpenRow(ast.value))
const open = computed({
	get: () => opening.value ?? (openHere.value || (!props.entry.absent && saysOpen())),
	set: next => {
		if (next === open.value) return
		// Opened on the way to something, as what is pulled is held over it: nobody opened it to stay so.
		if (led.on) {
			openHere.value = next
			return
		}
		if (!next) openHere.value = false
		if (props.entry.absent) {
			openHere.value = next
			return
		}
		opening.value = next
		void nextTick(() => {
			const wanted = opening.value
			opening.value = null
			if (wanted === null || saysOpen() === wanted) return
			quietly(() => update(layers ? withOpenListed(ast.value, props.entry.env, wanted) : withOpenRow(ast.value, wanted)))
		})
	},
})
const shownWhole = inject(SHOWN_WHOLE, [])

/** A short vector shows its elements on its own row, until it is opened. */
const tree = inject(ParameterTreeContextKey, null)
/** A point's pad, to take it by, and what is left beside it for its numbers. */
const translatable = computed(
	() => isTranslatable(member.value) && Array.isArray(placeValue.value)
)
const placeValue = computed(
	() => props.read(readByName(ast.value), props.entry.env).value
)
/** An angle's dial, to turn it by, with its number beside it. */
const turnable = computed(
	() => isAngleInput(member.value) && typeof placeValue.value === 'number'
)
const PAD_WIDTH = 26

/**
 * Which of a union's members it is, chosen beside the member's own editor: a value or
 * nothing has nothing more to it, and stands alone.
 */
// Among layers a row is only listed, with nothing to choose on it.
const memberChoices = computed(() => (layers ? null : memberChoicesOf(props.entry)))
/** The icon of each of them that is a type, as its rows have it: none at all if none of them has one. */
const memberIcons = computed(() => {
	const icons = (memberChoices.value?.choices ?? []).map(({ member }) => (member === undefined ? null : iconOfType(member, props.entry.env)) ?? '')
	return icons.some(icon => icon !== '') ? icons : undefined
})
/**
 * Beside what it is as that member, which has most of the row, which member it is is only its icon,
 * and the rest of them are a menu from there, as how something is filled is: where every one of
 * them has an icon to tell it by.
 */
const memberAsIcon = computed(() => {
	const choices = memberChoices.value
	const icons = memberIcons.value
	if (choices === null || icons === undefined || choices.current === null || memberWhole.value) return null
	if (!showsMember.value || icons.some(icon => icon === '')) return null
	const current = choices.choices[choices.current]!
	return { icon: icons[choices.current]!, label: current.label }
})
const memberMenuOpen = ref(false)
const $memberIcon = useTemplateRef<HTMLElement>('$memberIcon')
const memberMenu = computed((): MenuItem[] =>
	(memberChoices.value?.choices ?? []).map((choice, i) => ({
		label: choice.label,
		icon: memberIcons.value?.[i] || undefined,
		perform: () => choose(i),
	}))
)
const showsMember = computed(() => {
	const choices = memberChoices.value
	if (choices === null) return true
	return choices.current !== null && choices.choices[choices.current]!.kind === 'type'
})
/**
 * A union of something and nothing, as a handle that may not be said: shown as that something, with
 * a way to clear it, and, cleared, with a way back to it as it starts, rather than going away.
 */
const optional = computed(() => {
	const choices = memberChoices.value
	if (choices === null || choices.choices.length !== 2) return null
	const none = choices.choices.findIndex(({ kind }) => kind === 'none')
	const some = choices.choices.findIndex(({ kind }) => kind === 'type')
	if (none < 0 || some < 0) return null
	return { none, some, label: choices.choices[some]!.label, cleared: choices.current === none }
})
const choose = (index: number): void => {
	const choice = memberChoices.value?.choices[index]
	if (choice !== undefined && !locked.value) emit('change', choice.apply())
}
/** Moving a pad or a dial. What is not said yet comes to be said, as there is nothing to solve for. */
const moveTo = (value: number | readonly [number, number]): void => {
	if (props.entry.absent) update(toAst(value, null))
	else solver?.solve(ast.value, value)
}
const valuePicker = inject(VALUE_PICKER, null)
/** What can be chosen by pointing at it has a way to start doing that. */
const pointable = computed(
	() => !isFunction.value && !props.entry.absent && !locked.value && (valuePicker?.wants(member.value) ?? false)
)
/**
 * What can be chosen by pointing at it, however it is written: its mark is pulled onto what it
 * is to be, as After Effects' pick whip is, or pressed to start choosing.
 */
const whippable = computed(
	() =>
		!props.entry.absent &&
		!locked.value &&
		valuePicker !== null &&
		// Any parameter, written as a value or worked out: what it is to be is chosen by what it is pulled onto.
		(props.entry.parameter !== undefined || valuePicker.wants(member.value))
)
const PICK_WHIP_ICON = 'ph:spiral'
const solver = inject(SOLVER, null)
const titled = inject(TITLED, false)
const roomFor = (count: number): NumbersFit =>
	numbersFit(count, Math.max(0, (tree?.valueWidth.value ?? 0) - (translatable.value ? PAD_WIDTH : 0)))
const fit = computed(() => roomFor(view.value.slots.length))
/** Whether its numbers are there to read as they change, on its row or the rows of them. */
const numbersInView = computed(() => inline.value || open.value || roomFor(2) !== 'stacked')
// Numbers have ways of making room, where anything else goes by how much it needs.
/**
 * Numbers that are opened are each a row of their own, to be locked, hidden or referred to one by
 * one, and what they are together is not written out again above them: as a point is its X and its
 * Y, under the pad that moves both.
 */
const numbersOpen = computed(
	() => open.value && bareKind.value === 'vec' && !holdsRows(placeValue.value) && canStack(placeValue.value)
)
/** Whether this is one of the numbers of what is opened, whose row already says which one it is. */
const isOpenNumber = inject(NUMBERS_OPEN, () => false)
provide(NUMBERS_OPEN, () => numbersOpen.value)
const inline = computed(
	() =>
		bareKind.value === 'vec' &&
		!open.value &&
		!holdsRows(placeValue.value) &&
		(fit.value === 'side' || canStack(placeValue.value))
)

// A size has a chain across its width and height, to have them go together.
const sized = computed(() => {
	const value = placeValue.value
	return (
		isSizeInput(member.value) &&
		!isFunction.value &&
		Array.isArray(value) &&
		value.length === 2 &&
		(inline.value || (solver !== null && canSolve(props.entry, value) && roomFor(2) !== 'stacked'))
	)
})
const proportional = computed(() => isProportional(ast.value, props.entry.env))
let kept: KeptRatio | null = null
const outerKeeper = inject(RATIO_KEEPER, null)
provide(RATIO_KEEPER, (path, value) => {
	const index = proportional.value && isSizeInput(member.value) ? elementAt(props.path, path) : null
	const now = placeValue.value
	if (index === null || !Array.isArray(now)) return outerKeeper?.(path, value) ?? false
	kept = keepingRatio(kept, now as number[], index, value)
	solver?.solve(ast.value, kept.wrote, props.path)
	return true
})

const referenceTarget = computed(() => {
	const bare = ast.value.kind === 'meta' ? ast.value.expr : ast.value
	return bare.kind === 'sym' ? (revealer?.targetOf(props.path) ?? null) : null
})
const referred = computed(() => {
	const bare = ast.value.kind === 'meta' ? ast.value.expr : ast.value
	return bare.kind === 'sym' || bare.kind === 'path' ? bare : null
})
// What kind of expression the row holds, as a mark at its end: a reference, a call, a pipe and so
// on each have their own, so that how a value comes about is seen without its being written out.
// What only holds others, as a vector does, is no kind of its own. Among layers a row is what is
// drawn, and how it comes about is for where it is edited.
const expressionIcon = computed(() =>
	layers || isFunction.value || props.entry.display !== undefined || bareKind.value === 'vec' || bareKind.value === 'record'
		? null
		: kindIconOf(ast.value)
)
// A reference says what it is to and how it gets there, and never how that is written.
const kindAbout = computed(() => (referred.value === null ? null : referenceAbout(referred.value)))
/** How the row comes about, in words, for where its type is said. */
const kindSaid = computed((): string | null => {
	const about = kindAbout.value
	if (about !== null) return `${about.title}. ${about.description}`
	return expressionIcon.value === null ? null : kindLabelOf(ast.value)
})
const expandable = computed(
	() =>
		!opensAsNodes.value &&
		(children.value.length > 0 ||
			(!layers && (view.value.append !== null || view.value.missing.length > 0)))
)
/**
 * What a row that does not open has in the place of a chevron: what kind of expression it is, or a
 * dot where it is none but can be chosen by pointing. It is pulled from, as a chevron is too.
 */
const markIcon = computed((): string | undefined =>
	expandable.value ? undefined : (expressionIcon.value ?? (whippable.value || isReference.value ? '' : undefined))
)
const markHint = computed(() =>
	whippable.value || isReference.value ? 'Pull onto what it is to be, or click to select it' : (kindSaid.value ?? undefined)
)
const theme = useThemeStore()
/**
 * The color of the chevron or the mark: that of the row's type, which is the color its values have
 * in code, and the color of its ports and wires where it is a node. What it is wanted as, or else
 * what it is found to be without working it out. None for a function, which is no value of a row.
 */
const markType = computed((): TypeValue | null => {
	if (isFunction.value || props.entry.absent) return null
	let type = member.value
	if (type === null) {
		try {
			type = infer(ast.value, props.entry.env)
		} catch {
			type = null
		}
	}
	return type
})
const markColor = computed((): string | undefined => (markType.value === null ? undefined : colorOfType(markType.value, theme.monacoTheme.rules)))
/** What kind of thing the mark stands for, as the ports and wires of a node of it say: a value, many, a function or what holds another. */
const markShape = computed(() => (markType.value === null ? undefined : markOfType(markType.value, theme.monacoTheme.rules)))
/** The chevron of the row, or the mark in its place: what choosing by pointing is shown beside. */
const markEl = (): HTMLElement | null => $labelEnd.value?.closest('.row')?.querySelector<HTMLElement>('[data-tq-mark]') ?? null

// A reference can be pulled out to another row, like After Effects' pick whip.
const linker = inject(LINKER, null)
const isReference = computed(() => {
	const bare = ast.value.kind === 'meta' ? ast.value.expr : ast.value
	return (bare.kind === 'sym' || bare.kind === 'path') && linker !== null
})
const whip = ref<{ x1: number; y1: number; x2: number; y2: number; lands?: boolean } | null>(null)
let whipped = false
let hovered: Element | null = null
let hoveredField: Element | null = null
let endWhip: (() => void) | null = null
onBeforeUnmount(() => endWhip?.())

// Stopping on a closed row opens it, so that what is inside can be reached.
const OPEN_ON_HOVER_MS = 500
let hoveredRow: Element | null = null
let openTimer: ReturnType<typeof setTimeout> | undefined

function openOnHover(row: Element | null): void {
	if (row === hoveredRow) return
	hoveredRow = row
	clearTimeout(openTimer)
	const toggle = row?.querySelector<HTMLElement>('.row:not(.open) > button.toggle')
	if (toggle)
		openTimer = setTimeout(() => {
			led.on = true
			try {
				toggle.click()
			} finally {
				led.on = false
			}
		}, OPEN_ON_HOVER_MS)
}

function setHovered(target: Element | null): void {
	hovered?.classList.remove('drop-target', 'link-target')
	hoveredField?.classList.remove('link-target')
	hovered = target
	const isRow = hovered?.classList.contains('TqParameterTreeItem') ?? false
	hovered?.classList.add(isRow ? 'drop-target' : 'link-target')
	// A row's own field says so as well, as the elements beside others do.
	const path = isRow ? hovered?.querySelector('.row .row-path')?.getAttribute('data-path') : null
	hoveredField =
		path == null
			? null
			: (hovered?.querySelector(`.value[data-path="${CSS.escape(path)}"]`) ?? null)
	hoveredField?.classList.add('link-target')
}

/**
 * What is under the pointer that this could refer to, and where it is: an element
 * side by side with others in its row, if on one, or else the row.
 */
function linkableAt(x: number, y: number): { row: Element; path: string } | null {
	const under = window.document.elementFromPoint(x, y)
	const row = under?.closest('.TqParameterTreeItem')
	const rowPath = row?.querySelector('.row .row-path')?.getAttribute('data-path')
	const field = under?.closest('.value[data-path]')
	const fieldPath = field?.getAttribute('data-path')
	if (field && fieldPath != null && fieldPath !== rowPath && linker?.can(props.path, fieldPath)) {
		return { row: field, path: fieldPath }
	}
	if (!row || rowPath == null || !linker?.can(props.path, rowPath)) return null
	return { row, path: rowPath }
}

function onKindPress(event: PointerEvent): void {
	if ((!isReference.value && !whippable.value) || event.button !== 0) return
	event.preventDefault()
	// Not the row as well, which is dragged by its label to another place among the rows.
	event.stopPropagation()
	const icon = (event.currentTarget as Element).getBoundingClientRect()
	pullWhip(event, [icon.left + icon.width / 2, icon.top + icon.height / 2])
}

/** The whip is pulled from `from` on screen, by the press that `event` is, onto what this is to be. */
function pullWhip(event: PointerEvent, [x1, y1]: readonly [number, number]): void {
	const [startX, startY] = [event.clientX, event.clientY]
	whipped = false
	// What can be pointed at is whatever it lands on, in a list of rows or drawn, that the host takes.
	const byHost = whippable.value && valuePicker !== null
	let over: string | null = null
	// Another parameter in the inspector is referred to as it is, before anything the host has.
	let overParameter = false

	const onMove = (move: PointerEvent) => {
		if (!whipped && Math.hypot(move.clientX - startX, move.clientY - startY) < 4) return
		whipped = true
		window.document.body.classList.add('glisp-linking')
		const item =
			window.document.elementFromPoint(move.clientX, move.clientY)?.closest('.TqParameterTreeItem') ?? null
		const linkable = linkableAt(move.clientX, move.clientY)
		overParameter = byHost && linkable !== null
		if (byHost && linkable === null) {
			over = valuePicker.over?.(props.path, [move.clientX, move.clientY]) ?? null
			setHovered(over === null ? null : item)
		} else {
			if (byHost) valuePicker.over?.(props.path, null)
			over = linkable?.path ?? null
			setHovered(linkable?.row ?? null)
		}
		whip.value = { x1, y1, x2: move.clientX, y2: move.clientY, lands: over !== null }
		openOnHover(item)
	}
	const onUp = () => {
		const pulled = whipped
		const landed = pulled ? over : null
		endWhip?.()
		// Letting go of a pull is a click too, on what it was pulled from: which is not to open the
		// row, or to start choosing, as a click that pulled nothing is.
		if (whipped) {
			const swallow = (click: MouseEvent): void => {
				click.stopPropagation()
				click.preventDefault()
			}
			window.addEventListener('click', swallow, { capture: true, once: true })
			setTimeout(() => window.removeEventListener('click', swallow, { capture: true }))
			whipped = false
		}
		// Let go of where there is nothing for it to be, it comes to nothing: a whip only points, and
		// neither moves the row among the others nor puts it anywhere, as dragging it by its name does.
		if (landed === null) return
		// All that is selected along with it comes to be the same thing, as one thing to undo.
		const paths = linker?.together?.(props.path) ?? [props.path]
		const act = (): void =>
			paths.forEach(path => {
				if (byHost && !overParameter) valuePicker.pick?.(path, landed)
				else linker?.link(path, landed)
			})
		if (linker?.batch) linker.batch(act)
		else act()
	}
	const onKey = (key: KeyboardEvent) => {
		if (key.key === 'Escape') endWhip?.()
	}
	endWhip = () => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('keydown', onKey)
		if (byHost) valuePicker.over?.(props.path, null)
		setHovered(null)
		openOnHover(null)
		window.document.body.classList.remove('glisp-linking')
		whip.value = null
		endWhip = null
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('keydown', onKey)
}

function onKind(): void {
	if (whippable.value) {
		// Nothing referred to yet: choosing starts. A reference has that and more to choose from.
		const mark = markEl()
		if (referred.value === null) mark && valuePicker?.toggle(props.path, mark)
		else kindMenuOpen.value = true
		return
	}
	const target = referenceTarget.value
	if (target !== null && revealer) revealer.target.value = { path: target }
	else if (expandable.value) open.value = !open.value
}

const kindMenuOpen = ref(false)
const BLANK = new LitAST(UNIT)
const kindMenu = computed((): MenuItem[] => {
	const target = referenceTarget.value
	return [
		{
			label: 'Select',
			icon: PICK_WHIP_ICON,
			perform: () => {
				const mark = markEl()
				if (mark) valuePicker?.toggle(props.path, mark)
			},
		},
		{
			label: 'Clear',
			icon: 'mdi:close',
			perform: () => update(ast.value.kind === 'meta' ? new MetaAST(ast.value.metadata, BLANK) : BLANK),
		},
		...(target !== null && revealer
			? [
					{ separator: true as const },
					{ label: `Go to ${referred.value === null ? 'it' : referredOf(referred.value)}`, icon: 'mdi:arrow-top-right', perform: () => (revealer.target.value = { path: target }) },
				]
			: []),
	]
})

const pinned = computed(() => isPinned(ast.value))
const lockedAround = inject(LOCKED, null)
/** Not to be changed from here or from the canvas, until it is unlocked. */
const locked = computed(() => pinned.value || (lockedAround?.() ?? false))
provide(LOCKED, () => locked.value)
const hidden = computed(() => isHidden(ast.value))
const canLock = computed(() => actionsOf(props.entry).some(action => action.id === 'pin'))
const canHide = computed(() => actionsOf(props.entry).some(action => action.id === 'hide'))
function toggle(id: 'pin' | 'hide'): void {
	const action = actionsOf(props.entry).find(a => a.id === id)
	if (action !== undefined && 'apply' in action) emit('change', action.apply())
}

/** An edit, which is seen to by what holds the whole program if it works something out a step or all the way. */
const stepper = inject(STEPPER, null)
function changed(run: () => void, id: string | undefined): void {
	if (stepper !== null && (id === 'step' || id === 'all')) stepper(run)
	else run()
}

/** A block where a host shows blocks as nodes: it is opened there, and nothing of it is listed here. */
const blockOpener = inject(BLOCK_OPENER, null)
const opensAsNodes = computed(() => !layers && blockOpener !== null && bareKind.value === 'let')
const children = computed(() => {
	if (opensAsNodes.value) return []
	if (layers) return listedSlots(ast.value, props.entry.env, shownWhole)
	// What it is a call of is said on its own row, if its field does not say.
	return view.value.head === null || $value.value?.headInField
		? view.value.slots
		: [view.value.head, ...view.value.slots]
})

const multiSelect = useMultiSelectStore()
/** The row as a whole, as what is selected with others: a parameter is its value, not each number in it. */
const $row = shallowRef<HTMLElement | null>(null)
onMounted(() => {
	$row.value = ($labelEnd.value?.closest('.TqParameterTreeItem') as HTMLElement | null) ?? null
})
const whole = layers
	? null
	: multiSelect.register({
			type: 'opaque',
			whole: true,
			el: $row,
			focusing: ref(false),
			data: computed(() => ({ path: props.path, element: null })),
			getValue: () => '',
			setValue: () => {},
			confirm: () => {},
		})
const alsoSelected = inject(ALSO_SELECTED, null)
// What is selected inside of a row that is closed has nowhere else to be seen.
const selected = computed(() => {
	const also = alsoSelected?.() ?? []
	return (
		selection.value?.path === props.path ||
		(whole !== null && whole.selected && whole.multiSelected) ||
		also.includes(props.path) ||
		(!open.value && also.some(row => row.startsWith(`${props.path}/`)))
	)
})

// All the way to what has been gone into, which may be a part of a row that is not listed.
const isolatedRows = inject(ISOLATED, null)
const isIsolated = computed(() =>
	(isolatedRows?.() ?? []).some(row => row === props.path || row.startsWith(`${props.path}/`))
)

const picker = inject(ROW_PICKER, null)
function pick(event: MouseEvent): void {
	const label = event.target as Element
	const item = layers || label.closest?.('.value') ? null : label.closest?.('.TqParameterTreeItem')
	const along = event.metaKey || event.ctrlKey
	// Picked out from among those selected, it is no longer selected.
	if (item && whole && along && whole.selected) {
		whole.select('along')
		if (selection.value?.path === props.path) selection.value = null
		return
	}
	if (picker?.(props.path, event) !== false) select()
	// A parameter is selected as a whole, its value being one thing however many numbers are in it.
	if (item && whole) whole.select(event.shiftKey ? 'through' : along ? 'along' : 'only')
}

function select(): void {
	const remove = props.entry.remove
	selection.value = {
		path: props.path,
		...(remove === undefined ? {} : { remove: () => emit('change', remove()) }),
		...(renamable.value
			? { rename: () => (renaming.value = true) }
			: isFunction.value
				? { rename: () => (editingCode.value = true) }
				: $value.value?.headInField
					? { rename: editExpression }
					: {}),
		editValue: () => $value.value?.editValue?.(),
		editExpression,
		paste,
		evaluate(id) {
			const action = actionsOf(props.entry).find(a => a.id === id)
			if (action === undefined) return
			if ('apply' in action) changed(() => emit('change', action.apply()), id)
			else void navigator.clipboard.writeText(action.written?.() ?? action.copy())
		},
	}
}

/** Put `next` in place of what is here, leaving what is said about it. */
function paste(next: AST): void {
	update(ast.value.kind === 'meta' ? new MetaAST(ast.value.metadata, next) : next)
}

const hostKey = inject(HOST_KEY, undefined)
const commandsFor = inject(COMMANDS_FOR, undefined)
const moreCommandsFor = inject(MORE_COMMANDS_FOR, undefined)

const referenceItems = computed<MenuItem[]>(() =>
	linker === null || isFunction.value || locked.value
		? []
		: props.entry.absent
			? missingMenuItems(linker, props.path.slice(0, Math.max(0, props.path.lastIndexOf('/'))), props.entry.parameter!)
			: [...linkItems.value, ...referenceMenuItems(linker, props.path, paste, linkItems.value.length === 0)]
)

/**
 * Having it be something else, by pointing: chosen, it starts choosing, and the mark at its end
 * is pulled straight onto what it is to be, from the menu.
 */
const linkItems = computed<MenuItem[]>(() =>
	!isReference.value && !whippable.value
		? []
		: [
				{
					label: 'Link',
					icon: 'mdi:link-variant',
					perform: () => {
						const mark = markEl()
						if (whippable.value && mark) valuePicker?.toggle(props.path, mark)
					},
					drag: {
						icon: PICK_WHIP_ICON,
						start: event => {
							// From the middle of the field the menu was opened on.
							const box = nearestTo(`.value[data-path="${CSS.escape(props.path)}"]`, event)?.getBoundingClientRect()
							pullWhip(event, box ? [box.left + box.width / 2, box.top + box.height / 2] : [event.clientX, event.clientY])
						},
					},
				},
			]
)

const slotMenu = computed(() => {
	const items = withCopyItems(
		slotMenuItems(
			props.entry,
			(parent, action) => {
				if (action.opens) open.value = true
				changed(() => emit('change', parent), action.id)
			},
			commandsFor?.(props.path),
			(paths => (command: SlotCommand) => linker?.commandTogether?.(paths, command) ?? false)(linker?.together?.(props.path) ?? [props.path])
		),
		referenceItems.value
	)
	const more = props.entry.absent || isFunction.value ? [] : (moreCommandsFor?.(props.path) ?? [])
	return more.length === 0 ? items : [...items, ...(items.length > 0 ? [{ separator: true as const }] : []), ...more]
})

// What a menu offers is made once it is opened, as working it out for each row as it is drawn
// would come to more than drawing it.
const slotMenuLater = (): MenuItem[] => slotMenu.value
const menuItemsLater = (from?: HTMLElement): MenuItem[] => {
	menuFrom.value = from ?? null
	return menuItems.value
}

// What the value's own field offers by itself, and the row offers on its behalf.
const menuItems = computed<MenuItem[]>(() => [
	...(isFunction.value || locked.value
		? []
		: editMenuItems($value.value?.editValue ?? null, editExpression, hostKey)),
	...(renamable.value || isFunction.value
		? [
				{
					label: isFunction.value ? 'Change Function' : 'Rename',
					icon: 'mdi:rename-outline',
					bindIcon: ['↵'],
					perform: () =>
						isFunction.value
							? (editingCode.value = true)
							: (renaming.value = true),
				},
				{ separator: true as const },
			]
		: []),
	...slotMenu.value,
])

// What it offers is there to be asked for by its path, for as long as it is there.
const rowMenus = inject(ROW_MENUS, null)
if (rowMenus !== null) {
	watch(
		() => (props.entry.absent ? null : props.path),
		(path, _, onCleanup) => {
			if (path === null) return
			rowMenus.set(path, menuItemsLater)
			onCleanup(() => rowMenus.get(path) === menuItemsLater && rowMenus.delete(path))
		},
		{ immediate: true }
	)
}

// A reference leads to what it refers to: rows on the way open, and it is selected.
watch(
	() => revealer?.target.value ?? null,
	target => {
		if (target === null) return
		// Open here only, as the row an inspector is of is: it was led to, and nobody opened it.
		if (target.path.startsWith(`${props.path}/`)) openHere.value = true
		if (target.path !== props.path) return
		select()
		if (target.rename) renaming.value = true
		revealer!.target.value = null
		if (!target.quiet) void nextTick(() => $item.value?.scrollIntoView())
	},
	{ immediate: true }
)
</script>

<template>
	<ParameterTreeItem
		ref="$item"
		v-model:open="open"
		:activate="dive"
		:label="(layers && !isBinding ? layerLabelOf(ast, entry.env) : null) ?? view.label ?? (titled ? titleOf(entry) : entry.label)"
		:icon="icon"
		:hint="hint"
		:expandable="expandable"
		:mark="markIcon"
		:markActive="valuePicker?.isFor(path) ?? false"
		:markHint="markHint"
		:markColor="markShape?.kind === 'function' ? undefined : (markShape?.color ?? markColor)"
		:markShape="markShape?.kind"
		:markTakes="markShape?.kind === 'function' ? markShape.takes : undefined"
		:markGives="markShape?.kind === 'function' ? markShape.gives : undefined"
		:markAs="whip !== null ? PICK_WHIP_ICON : undefined"
		@markPress="onKindPress"
		@markClick="onKind"
		:renamable="renamable"
		:emphasized="isFunction"
		:sortHandle="entry.sort !== undefined"
		:dragId="isBinding || !entry.absent ? path : undefined"
		v-model:renaming="renaming"
		:labelSource="isBinding ? entry.label : (nameOf(ast) ?? (isParameter ? (entry.parameter ?? entry.label) : ''))"
		:canRename="canRename"
		@rename="rename"
		:selected="selected"
		:guide="guide"
		:joined="numbersOpen"
		:arrow="entry.role === 'step' ? 'solid' : undefined"
		:menuItems="menuItemsLater"
		@select="pick"
	>
		<div
			class="value-row"
			:class="{ stacked: inline && fit === 'stacked', locked, isolated: isIsolated }"
			:data-row-path="entry.absent || isFunction ? undefined : path"
			:data-takes-drop="pointable ? path : undefined"
			:data-tq-takes-drag="pointable ? '' : undefined"
		>
			<!-- Cleared, it is there to be said again, as what it starts as. -->
			<button
				v-if="optional?.cleared"
				v-tooltip="`Add ${optional.label}`"
				class="optional-add"
				type="button"
				:inert="locked"
				@click.stop="choose(optional.some)"
				@dblclick.stop
			>
				<Icon icon="mdi:plus" />None
			</button>
			<span v-else-if="memberAsIcon !== null && optional === null" ref="$memberIcon" class="member-icon">
				<InputButton chevron :icon="memberAsIcon.icon" :tooltip="memberAsIcon.label" :inert="locked" @click.stop="memberMenuOpen = !memberMenuOpen" />
			</span>
			<InputDropdown
				v-else-if="memberChoices !== null && optional === null"
				class="member"
				:class="{ alone: !showsMember }"
				:modelValue="memberChoices.current ?? -1"
				:options="memberChoices.choices.map((_, i) => i)"
				:labelizer="(i: number) => memberChoices?.choices[i]?.label ?? ''"
				:icons="memberIcons"
				@update:modelValue="choose"
			/>
			<InputTranslate
				v-if="translatable && showsMember"
				:modelValue="placeValue as [number, number]"
				:showOverlayLabel="!numbersInView"
				@update:modelValue="moveTo($event)"
			/>
			<!-- 0 is along X, as it is on a canvas, rather than up. -->
			<InputRotary
				v-if="turnable && showsMember"
				:modelValue="placeValue as number"
				:angleOffset="0"
				:menuItems="slotMenuLater"
				@update:modelValue="moveTo($event)"
			/>
			<div v-if="!showsMember" ref="$anchor" />
			<div v-else-if="inline" ref="$anchor" class="inline-anchor">
				<AstInline
					:slots="view.slots"
					:parentPath="path"
					:read="read"
					:show="show"
					:fit="canStack(placeValue) ? fit : undefined"
					@change="update"
				/>
			</div>
			<!-- Its numbers are the rows under it, and the pad is all there is of it here. -->
			<div v-else-if="numbersOpen" ref="$anchor" class="numbers-open" />
			<AstValue
				v-else-if="!isFunction"
				ref="$value"
				:bare="isOpenNumber()"
				:entry="entry"
				:beside="translatable ? PAD_WIDTH : 0"
				:path="path"
				:menuItems="slotMenuLater"
				:read="read"
				:show="show"
				@change="emit('change', $event)"
				@select="pick"
			/>
			<div v-else ref="$anchor" />
			<InputClear
				v-if="optional !== null && !optional.cleared"
				:inert="locked"
				@click="choose(optional.none)"
			/>
			<button
				v-if="sized"
				class="chain"
				:inert="locked"
				:class="{ proportional }"
				type="button"
				aria-label="Keep Proportions"
				:aria-pressed="proportional"
				@click.stop="update(withProportional(ast, entry.env, !proportional))"
				@dblclick.stop
			>
				<Icon :icon="proportional ? 'ph:link-simple-horizontal' : 'ph:link-simple-horizontal-break'" />
			</button>
		</div>
		<AstCodePopup
			v-if="editingCode"
			:reference="menuFrom ?? (layers || isFunction ? $labelEnd : ($anchor ?? $labelEnd))"
			:ast="ast"
			@change="update"
			@close="(editingCode = false), (menuFrom = null)"
		/>

		<template #labelEnd>
			<span ref="$labelEnd" class="label-end" />
			<span v-if="isFunction" class="row-function" hidden />
			<span v-if="entry.absent" class="row-absent" hidden />
			<span v-if="faint" class="row-faint" hidden />
			<span v-if="entry.apart" class="row-apart" hidden />
			<span v-if="hidden" class="row-hidden" hidden />
			<span v-else class="row-path" :data-path="path" hidden />
			<span v-if="problem !== null" class="row-problem" hidden />
			<AstGapAdd v-if="insertBefore" @add="insertBefore" />
			<button
				v-if="mark !== null"
				v-tooltip="mark.label"
				class="end pin mark"
				:class="mark.on ? 'on' : 'off'"
				type="button"
				:aria-label="mark.label"
				@click.stop="mark.perform()"
				@dblclick.stop
			>
				<Icon :icon="mark.icon" />
			</button>
			<button
				v-if="pinned || canLock"
				v-tooltip="pinned ? 'Unlock' : 'Lock'"
				class="end pin"
				:class="pinned ? 'locked' : 'reveals'"
				type="button"
				:aria-label="pinned ? 'Unlock' : 'Lock'"
				@click.stop="toggle('pin')"
				@dblclick.stop
			>
				<Icon :icon="pinned ? 'mdi:lock' : 'mdi:lock-open-variant'" />
			</button>
			<button
				v-if="hidden || canHide"
				v-tooltip="hidden ? 'Show' : 'Hide'"
				class="end pin"
				:class="{ reveals: !hidden }"
				type="button"
				:aria-label="hidden ? 'Show' : 'Hide'"
				@click.stop="toggle('hide')"
				@dblclick.stop
			>
				<Icon :icon="hidden ? 'mdi:eye-off-outline' : 'mdi:eye-outline'" />
			</button>
			<Popover
				v-if="memberMenuOpen"
				:reference="$memberIcon"
				placement="bottom-start"
				:open="true"
				teleport=".TqViewport"
				@update:open="memberMenuOpen = $event"
			>
				<Menu :items="memberMenu" @close="memberMenuOpen = false" />
			</Popover>
			<Popover
				v-if="kindMenuOpen"
				:reference="markEl()"
				placement="bottom-start"
				:open="true"
				teleport=".TqViewport"
				@update:open="kindMenuOpen = $event"
			>
				<Menu :items="kindMenu" @close="kindMenuOpen = false" />
			</Popover>
		</template>

		<Teleport v-if="whip" to=".TqViewport">
			<svg class="whip" :class="{ lands: whip.lands }" :style="{ '--whip-color': colorOfReference(theme.monacoTheme.rules) }">
				<line :x1="whip.x1" :y1="whip.y1" :x2="whip.x2" :y2="whip.y2" />
				<polygon :points="arrowHead(whip.x1, whip.y1, whip.x2, whip.y2, whip.lands)" />
			</svg>
		</Teleport>

		<template #children>
			<AstSlots
				:slots="children"
				:parentPath="path"
				:missing="layers ? [] : view.missing"
				:append="layers ? null : view.append"
				:sections="layers ? undefined : view.sections"
				:noAddRow="layers || (bareKind === 'let' && view.slots.length > 0)"
				:flows="isPipe"
				:read="read"
				:show="show"
				@change="update"
			/>
		</template>
	</ParameterTreeItem>
</template>

<style scoped>
/* Not drawn, and still there to be found. What says so stays as it is, to be pressed. */
:global(.TqParameterTreeItem:has(.row-hidden) > .label .row > :not(.end, .AstGapAdd)),
:global(.TqParameterTreeItem:has(.row-hidden) > .input .value-row > :not(.value)) {
	opacity: 0.5;
}
/* There, and of no use to the host, as what a canvas does not draw: its name is faint, and what it holds is its own to say. */
:global(.TqParameterTreeItem:has(> .label .row-faint) > .label .row > :not(.end, .AstGapAdd)) {
	opacity: 0.5;
}
/* Not written: what it comes to anyway, until it is edited. */
:global(.TqParameterTreeItem:has(.row-absent):not(:hover, :focus-within)) {
	opacity: 0.5;
}
/* Gone into, which is not the same as being selected, and can be along with it. */
:global(.TqParameterTreeItem:has(.value-row.isolated)) {
	border-radius: var(--tq-radius-input);
	outline: 1px solid var(--tq-color-accent);
	outline-offset: -1px;
}
/* What a call is of heads what it is given, across the whole row, there being no value to show. */
:global(.TqParameterTreeItem:has(.row-function) > .label) {
	grid-column: 1 / -1;
}
:global(.TqParameterTreeItem:has(.row-function) > .input) {
	position: absolute;
	width: 0;
	height: 0;
}
:global(.TqParameterTreeItem:has(.row-function):not(.selected)::before) {
	content: '';
	position: absolute;
	inset: 0 0 0 calc(var(--depth) * var(--indent));
	z-index: -1;
	border-radius: var(--tq-radius-input);
	background: var(--tq-color-info-soft);
	pointer-events: none;
}
/* There when reached for, or when it is what the row being selected would do. */
/* Taking no room from the name, until it is what is reached for. */
.end.reveals {
	display: none;
}
.row:hover .end.reveals,
.TqParameterTreeItem.selected > .label .end.reveals,
.TqParameterTreeItem:focus-within > .label .end.reveals {
	display: block;
}
/* The last column is kept for a reference, so long as there is anything else to line up. */
.end.kept {
	display: none;
}
.row:hover .end.kept,
.TqParameterTreeItem.selected > .label .end.kept,
.TqParameterTreeItem:focus-within > .label .end.kept,
.pin:not(.reveals) ~ .end.kept {
	display: block;
}
/* A lock stays in its own column, whether what comes after it is showing or not. */
.end.locked:has(+ .end.reveals) {
	margin-right: var(--end-width);
}
.row:hover .end.locked:has(+ .end.reveals),
.TqParameterTreeItem.selected > .label .end.locked:has(+ .end.reveals),
.TqParameterTreeItem:focus-within > .label .end.locked:has(+ .end.reveals) {
	margin-right: 0;
}
.value-row {
	position: relative;
	display: flex;
	gap: var(--tq-gap-related);
	min-width: 0;
}
/* Across where the width ends and the height begins, which makes way for it. */
.value-row > .chain {
	position: absolute;
	top: 0;
	left: 50%;
	z-index: 1;
	display: grid;
	flex: none;
	place-items: center;
	width: var(--tq-input-height);
	height: var(--tq-input-height);
	padding: 0;
	border: none;
	background: none;
	color: var(--tq-color-text-subtle);
	cursor: pointer;
	transform: translateX(-50%) scale(0.8);
}
/* One above the other, it goes beside them, with the width and the height both to its left. */
.value-row.stacked > .chain {
	position: static;
	align-self: center;
	margin: 0;
	transform: none;
}
.value-row > .chain:hover {
	color: var(--tq-color-text-mute);
}
.value-row > .chain.proportional {
	color: var(--tq-color-accent);
}
.value-row:has(> .chain) :deep(.TqInputNumber:not(:first-child) .icon.left),
.value-row:has(> .chain) :deep(.value + .value .icon.left) {
	left: calc(var(--tq-input-height) * 0.3);
}
.value-row > :not(.TqInputTranslate, .TqInputRotary) {
	flex: 1;
	min-width: 0;
}
/* Which member it is goes before what it is as that member, and takes the row if that is all. */
.value-row > .member-icon {
	display: flex;
	flex: none;
}
/*
 * Which member it is is not what the row is for, and is not lit as something to press is: it is as
 * quiet as which space a color is said in, with no fill, and an edge only under the pointer.
 */
.value-row > .member-icon > :deep(.TqInputButton) {
	background: transparent;
	color: var(--tq-color-text);
	--focus-ring: 0 0 0 1px var(--tq-color-accent);
}
.value-row > .member-icon > :deep(.TqInputButton:not(:disabled):hover) {
	background: transparent;
	box-shadow: 0 0 0 1px var(--tq-color-border);
	filter: none;
}
.value-row > .member:not(.alone) {
	flex: 0 1 40%;
}
.value-row:has(> .member.alone) > :not(.member) {
	display: none;
}
.value-row > :deep(.TqInputTranslate),
.value-row > :deep(.TqInputRotary) {
	flex: none;
}
/* What a row being dragged would go into, if it were let go of here. */
.value-row[data-drop-here] {
	border-radius: var(--tq-radius-input);
	outline: 2px solid var(--tq-color-accent);
	outline-offset: 1px;
}
.inline-anchor {
	display: grid;
	min-width: 0;
}
.whip {
	position: fixed;
	inset: 0;
	z-index: 20;
	width: 100%;
	height: 100%;
	pointer-events: none;
}
/* In the color a reference has in code, being one that is about to be. */
.whip line {
	stroke: var(--whip-color, var(--tq-color-info));
	stroke-width: 1.5;
}
.whip polygon {
	fill: var(--whip-color, var(--tq-color-info));
}
/* What comes after it is together, at the end of the label column, whatever the label's length. */
.label-end {
	/* As tall as the row, for what opens from it to open from below it. */
	align-self: stretch;
	margin-right: auto;
}
.end {
	--end-width: 15px;
	display: block;
	flex-shrink: 0;
	width: var(--end-width);
	height: var(--tq-icon-size);
	margin-top: calc((var(--tq-input-height) - var(--tq-icon-size)) / 2);
	border-radius: var(--tq-radius-input);
}
.end > * {
	display: block;
	width: 100%;
	height: 100%;
}
.pin {
	color: var(--tq-color-text-mute);
	cursor: pointer;
}
/* Only what can be said of a row, which is no more than the name beside it. */
.pin > * {
	width: 13px;
	height: 13px;
	margin: auto;
}
.kind {
	color: var(--tq-color-info);
}
.kind.pressable {
	cursor: pointer;
}
/* Only where it is reached for, or on a row that is selected or being edited, there being one on every parameter. */
.TqParameterTreeItem:not(.selected, :focus-within) > .label .row:not(:hover) .kind.whip-only:not(.active) {
	opacity: 0;
}
/*
 * What a pipe starts from, with a dashed line between it and the steps it goes down through. The
 * row says so from inside, as its item has more than one root to be given a class.
 */
:global(.TqParameterTreeItem:has(> .label .row-apart)) {
	margin-bottom: var(--tq-gap-related);
}
:global(.TqParameterTreeItem:has(> .label .row-apart)::before) {
	position: absolute;
	right: 0;
	bottom: calc(var(--tq-gap-related) * -1);
	left: calc(var(--depth) * var(--indent));
	border-top: 1px dashed var(--tq-color-border);
	content: '';
	pointer-events: none;
}
/* Being chosen for, by pointing at something. */
.kind.kind.active {
	border-radius: 50%;
	color: var(--tq-color-on-accent, white);
	background: var(--tq-color-accent);
}
/* A name for something else, and not what this row does: a filled mark. */
.kind.reference {
	height: var(--end-width);
	margin-top: calc((var(--tq-input-height) - var(--end-width)) / 2);
	border-radius: 50%;
	color: var(--tq-color-background);
	background: var(--tq-color-info);
	transform: scale(0.78);
}
.pin.locked {
	color: var(--tq-color-warning);
}
.mark.on {
	color: var(--tq-color-accent);
}
/*
 * Where it is whether the row is reached for or not: it keeps its room while it is not so, and
 * what comes after it keeps theirs, so that nothing is moved along by being reached for.
 */
.mark.off {
	opacity: 0;
}
.row:hover .mark.off,
.TqParameterTreeItem.selected > .label .mark.off,
.TqParameterTreeItem:focus-within > .label .mark.off {
	opacity: 1;
}
.mark ~ .end.reveals,
.mark ~ .end.kept {
	display: block;
	visibility: hidden;
}
.row:hover .mark ~ .end,
.TqParameterTreeItem.selected > .label .mark ~ .end,
.TqParameterTreeItem:focus-within > .label .mark ~ .end,
.mark ~ .pin:not(.reveals) ~ .end.kept {
	visibility: visible;
}
.mark ~ .end.locked:has(+ .end.reveals) {
	margin-right: 0;
}
/* Not taken hold of, but still with the focus, for what unlocks it to be of the same thing. */
.value-row.locked > :deep(.TqInputTranslate),
.value-row.locked > :deep(.TqInputRotary) {
	pointer-events: none;
}
/* What takes hold of it says as well that it cannot be taken hold of. */
.value-row.locked {
	--tq-color-accent: var(--tq-color-warning);
	--tq-color-accent-hover: var(--tq-color-warning);
	--tq-color-input: var(--tq-color-warning-soft);
	--tq-color-input-hover: var(--tq-color-warning-soft);
}
.pin:hover,
.kind.reference:hover {
	opacity: 0.8;
}
.optional-add {
	display: flex;
	flex: 1;
	gap: 4px;
	align-items: center;
	height: var(--tq-input-height);
	padding-inline: 6px;
	border: none;
	border-radius: var(--tq-radius-input, 4px);
	background: none;
	color: var(--tq-color-text-subtle);
	font: inherit;
	cursor: pointer;
}
.optional-add:hover {
	background: var(--tq-color-input-hover);
	color: var(--tq-color-text);
}
</style>

<style>
/* The row is the tree's, so this says so from inside of it. */
.row:has(> .row-problem) > .name,
.row:has(> .row-problem) > .icon {
	color: var(--tq-color-error);
	opacity: 1;
}
/*
 * Each row of the tree is drawn on its own, after the one above it, so a knob that grows while it is
 * pointed at or turned would go under the row below: that row is drawn over the others while it is.
 */
.TqParameterTreeItem:has(.TqInputRotary:hover),
.TqParameterTreeItem:has(.TqInputRotary.tweaking) {
	z-index: 1;
}
</style>
