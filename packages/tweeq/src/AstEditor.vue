<script setup lang="ts">
import { useThemeStore } from 'tweeq/stores/theme'
import { colorOfReference } from './typeColor'
import { nearestTo, pullLink } from './linkPull'
import { isProgram, PIPE_ICON } from './structure'
import { type AST, type Env, isPinned, LetAST, print, solve, toAst, type TypeValue } from '@glisp/lang'
import { useEventListener } from '@vueuse/core'
import { InputButton } from 'tweeq/InputButton'
import { Icon } from 'tweeq/Icon'
import { ParameterTree, ParameterTreeItem } from 'tweeq/ParameterGrid'
import { vTooltip } from 'tweeq/Tooltip'
import { ScrollArea } from 'tweeq/ScrollArea'
import { MULTI_SELECT_HOST, useMultiSelectStore } from 'tweeq/stores/multiSelect'
import { computed, nextTick, provide, ref, shallowRef, useTemplateRef, watch, watchEffect } from 'vue'

import { useNumberFieldEdits } from './numberFieldEdits'

import AstCodePopup from './AstCodePopup.vue'
import AstSlots from './AstSlots.vue'
import { type GlispDocument } from './document'
import { sourceOfProgram } from './programSource'
import FunctionAbout from './FunctionAbout.vue'
import { iconOf } from './icons'
import { keptReferences, keptValues } from './keptReferences'
import { multiSelectHostOf, pathsTogether } from './multiInputs'
import {
	copiedRows,
	outermostRow,
	pastedArguments,
	pastedRows,
	type PasteWhere,
	reach,
	withoutNearest,
	withoutRows,
	withParent,
	copiedBySlotCommand,
	withSlotCommand,
} from './rowsClipboard'
import { extractedValueAt, parameterAddedAt, parameterRemovedAt, parameterRenamedAt, promotedAt } from './multiRows'
import type { MenuItem } from 'tweeq/Menu'

import { type Copied, writeCopied } from './clipboard'
import {
	ALSO_SELECTED,
	ISOLATED,
	LOCKED,
	LAYERS,
	SHOWN_WHOLE,
	ROW_PICKER,
	ROW_DIVER,
	ROW_MARK,
	ROW_FAINT,
	type RowMark,
	COMMANDS_FOR,
	MORE_COMMANDS_FOR,
	ROW_MENUS,
	type RowMenu,
	HOST_KEY,
	LINKER,
	VALUE_PICKER,
	BLANK_FILLER,
	type ValuePicker,
	OPEN_ROW,
	QUIETLY,
	RENAMER,
	REVEALER,
	SELECTION,
	type Selection,
	SOLVER,
	TITLED,
	useDeleteInInspector,
	FUNCTION_ICON,
	VALUE_ICON,
	BLOCK_OPENER,
	STEPPER,
} from './selection'
import {
	layersVectorOf,
	MAIN,
	MAIN_ROW,
	moveBinding,
	parseSource,
	referenceAt,
	writtenReference,
	missingReferringTo,
	missingWritten,
	referenceTargetOf,
	parameterAt,
	renameBindingAt,
	type Slot,
	viewOf,
	slotCommandOfKey,
	aboutType,
	slotCalled,
} from './structure'

const props = defineProps<{
	document: GlispDocument
	/** Only what adds, where the app around it has the rest, by key and from a menu. */
	compact?: boolean
	/** An icon for what a row comes to, over the one its type has. */
	iconOfValue?: (value: unknown) => string | null
	/** A function's icon, by how its head is written, over what it says of itself. */
	iconOfFunction?: (fn: string) => string | null
	/**
	 * What the row at a path is, where how it is written says nothing of it: what it is called, what
	 * it does and an icon, said above what there is to it, as a function called there would be.
	 */
	aboutOf?: (path: string) => { readonly label: string; readonly doc: string | null; readonly icon: string | null } | null
	/** A key that the app around it has for something else, before what it means to a row. */
	hostKey?: (event: KeyboardEvent) => boolean
	/** What the app has to offer for the slot at a path, over what is offered here. */
	/** How a value is chosen by pointing at something, if it can be. */
	valuePicker?: ValuePicker
	/** How something is chosen for where nothing is, rather than written there. */
	fillBlank?: (path: string, from: Element, blank?: boolean) => void
	commandsFor?: (path: string) => MenuItem[]
	/** What the app has for the slot at a path besides, after what is offered here. */
	moreCommandsFor?: (path: string) => MenuItem[]
	/** Rows selected along with the one that is, from elsewhere, such as a canvas. */
	alsoSelected?: readonly string[]
	/** The rows gone through to one gone into, from elsewhere, such as a canvas. */
	isolated?: readonly string[]
	/**
	 * Among layers, the types shown whole, with what they are made from under them: a row lists
	 * what is of these in it, and one that is a vector of them all it holds. Nothing else is listed.
	 */
	shownWhole?: readonly TypeValue[]
	/** What a click on a row means to the app, with the keys held. False if it is not to be selected. */
	pickRow?: (path: string, event: MouseEvent) => boolean
	/**
	 * What a double click on a row does to the app, as going into it does: true if it did anything.
	 * Otherwise it opens or closes the row.
	 */
	diveInto?: (path: string) => boolean
	/** What the host has to say of the row at `path`, shown at the end of its label, if anything. */
	markOf?: (path: string) => RowMark | null
	/** Whether the host has no use for the row at `path`, as a canvas has none for what it does not draw: it is shown faint. */
	faint?: (path: string) => boolean
	/** Among layers, the icon of the row of all the program draws, which the rest are under. */
	mainIcon?: string
	/** What rows are on a clipboard, if not their code, for what is outside of this. */
	copyAs?: (rows: readonly string[]) => Copied | null
	/** What is on a clipboard from outside of this, as code, if it can be. */
	pasteAs?: (text: string) => string | null
	/** Only the names, as a list of what there is, with the values left to an inspector. */
	layers?: boolean
	/**
	 * Be an inspector: only this row, open, and nothing of its own to say about keys
	 * or the selection, which are for the tree. Null with nothing to inspect.
	 */
	inspect?: string | null
	/**
	 * Show the block at a path as nodes, for a host that has somewhere to. With it, a block here
	 * says that it is one and is opened there, rather than listing what is in it.
	 */
	openBlock?: (path: string) => void
}>()

const theme = useThemeStore()
const emit = defineEmits<{
	/** A row has been selected, or nothing is any more. */
	select: [path: string | null]
	/** A row was dragged out of the list, and let go of at a place on screen. */
	dragOut: [path: string, x: number, y: number]
	/** The rows selected together here, as wholes, each of them a parameter, one or more. */
	selectTogether: [paths: readonly string[]]
	/** The whole program is to be edited as code, which is elsewhere among layers. */
	code: []
	/** These rows have just been pasted. */
	pasted: [paths: readonly string[]]
	/**
	 * These rows referred to what has just been taken away, and are now what they came to.
	 * `before` is the program as it was before that, to go back to.
	 */
	kept: [paths: readonly string[], before: AST]
}>()

const show = (value: unknown, env: Env): string => {
	try {
		return toAst(value, env).print()
	} catch {
		return String(value)
	}
}

/**
 * The program as the rows show it. While something is being dragged from outside of them, on a
 * canvas or in an inspector, they stay as they were, and come to the program as it is once it is
 * let go of: they could not be pressed in the meantime, and drawing each row anew for each step
 * of a drag is most of what it takes. What is done to the program is done to it as it is.
 */
const $rows = useTemplateRef<HTMLElement>('$rows')
const pressedElsewhere = ref(false)
useEventListener(
	window,
	'pointerdown',
	(event: PointerEvent) => {
		const target = event.target as Node | null
		pressedElsewhere.value = !isInspector.value && $rows.value !== null && !(target !== null && $rows.value.contains(target))
	},
	{ capture: true }
)
for (const type of ['pointerup', 'pointercancel'] as const) {
	useEventListener(window, type, () => (pressedElsewhere.value = false), { capture: true })
}
// Only the window going out of focus, as anything in it doing so is no letting go.
useEventListener(window, 'blur', event => {
	if (event.target === window) pressedElsewhere.value = false
})
const shown = shallowRef({
	root: props.document.root.value,
	env: props.document.env.value,
})
watchEffect(() => {
	const next = {
		root: props.document.root.value,
		env: props.document.env.value,
	}
	if (!pressedElsewhere.value) shown.value = next
})

const bindings = computed(
	() => viewOf(shown.value.root, shown.value.env).slots
)

provide(LAYERS, props.layers ?? false)

/**
 * Among layers, what the program draws is under a row of its own, as the vector it is, and what
 * it only binds is beside that, in the block itself: the block is what the tree is of.
 */
const main = computed(() => {
	const { root } = shown.value
	// A program that is a vector is its layers and nothing else, so they are listed as they are, with
	// no row over them: one is only for a vector that something else is around.
	const layered = props.layers && root.kind === 'let' ? layersVectorOf(root) : null
	if (layered === null || root.kind !== 'let') return null
	const bound = root.bindings.filter(([name]) => name !== layered.name).length
	return { label: layered.name ?? MAIN, bound: bindings.value.slice(0, bound), layers: bindings.value.slice(bound) }
})
const mainOpen = ref(true)
const mainMark = computed(() => props.markOf?.(MAIN_ROW) ?? null)

const rootAppend = computed(
	() => viewOf(shown.value.root, shown.value.env).append
)

const revealTarget = shallowRef<{
	path: string
	rename?: boolean
	quiet?: boolean
} | null>(null)

function reset(): void {
	replaceRoot(new LetAST([], null))
}

function addBinding(): void {
	const { append } = viewOf(props.document.root.value, props.document.env.value)
	if (append === null) return
	replaceRoot(append.add())
	if (append.key !== undefined) {
		revealTarget.value = { path: append.key, rename: true }
	}
}

provide(MULTI_SELECT_HOST, multiSelectHostOf(props.document))
// What is selected here together, row by row, for what is written of them to be selected elsewhere too.
const $editor = useTemplateRef<HTMLElement>('$editor')
const selectedTogether = computed(() =>
	useMultiSelectStore().selectedInputs.flatMap(({ whole, data, el }) => {
		// The store has what each of them is unwrapped, as a store does.
		const path = (data as { path?: string } | null | undefined)?.path
		const element = el instanceof HTMLElement ? el : null
		return whole === true && path !== undefined && element !== null && ($editor.value?.contains(element) ?? false) ? [path] : []
	})
)
watch(selectedTogether, (paths, before) => {
	if (paths.join() !== before.join()) emit('selectTogether', paths)
})
// Several parts of the row picked out elsewhere, as handles on a canvas, are its fields selected
// here as one, to be dragged together. One alone is picked out as a row, which says enough.
const multiSelect = useMultiSelectStore()
watch(
	() => props.alsoSelected ?? [],
	async (also, before) => {
		// A list of layers has rows, not fields, and what is selected among them is said already.
		if (props.layers || also.length < 2 || also.join() === (before ?? []).join()) return
		// Once the fields are there to be selected, which is after what they are of has been drawn.
		await nextTick()
		multiSelect.selectWhere(data => {
			const place = data as { path?: string; element?: number | null } | null
			if (!place?.path) return false
			return also.includes(place.path) || (place.element != null && also.includes(`${place.path}/${place.element}`))
		})
	},
	{ immediate: true }
)

// What is gone to is under it, and is nowhere to be found while it is closed.
watch(revealTarget, target => {
	if (target !== null) mainOpen.value = true
})

provide(REVEALER, {
	target: revealTarget,
	targetOf: path =>
		referenceTargetOf(props.document.root.value, props.document.env.value, path),
})

/** A row that is a parameter of a function is called something else there and in each call: any other is a binding. */
const renamedAt = (path: string, name: string): AST | null =>
	parameterAt(path.split('/').at(-1) ?? '') !== null
		? parameterRenamedAt(props.document.root.value, props.document.env.value, path, name)
		: renameBindingAt(props.document.root.value, props.document.env.value, path, name)

provide(RENAMER, {
	can: (path, name) => renamedAt(path, name) !== null,
	apply(path, name) {
		const next = renamedAt(path, name)
		if (next !== null) replaceRoot(next)
	},
})

const linked = (source: string, target: string): AST | null =>
	referenceAt(props.document.root.value, props.document.env.value, source, target)

function linkReference(source: string, target: string): boolean {
	const next = linked(source, target)
	if (next === null) return false
	replaceRoot(next)
	return true
}

const writtenOf = (path: string): string | null =>
	writtenReference(props.document.root.value, props.document.env.value, path)

const pastedReference = (text: string): string | null =>
	props.document.copiedReference.value?.written === text
		? props.document.copiedReference.value.path
		: null

/**
 * A row of its own that is the reference that was copied: the same thing again, following what
 * it was copied from. It is what pasting one comes to where there is nothing for it to go into,
 * or only the row it is of, which cannot refer to itself. Only for a row that is not inside
 * another, as an argument is not something to have again beside what it is of.
 */
function pasteReferenceAsRow(copied: { readonly path: string; readonly written: string }): boolean {
	if (copied.path.includes('/') || !copied.path.startsWith('binding:')) return false
	return pasteBindings(`${copied.path.slice('binding:'.length)} = ${copied.written}`)
}

function copyReference(path: string): boolean {
	const written = writtenOf(path)
	if (written === null) return false
	props.document.copiedReference.value = { path, written }
	void navigator.clipboard.writeText(written)
	return true
}

// What a value is shown as is the same for as long as it is the same value, which an edit
// elsewhere leaves it, and drawing a shape small enough to be one is not nothing.
const iconsOf = new WeakMap<object, string | null>()
provide(VALUE_ICON, value => {
	if (typeof value !== 'object' || value === null) return props.iconOfValue?.(value) ?? null
	if (!iconsOf.has(value)) iconsOf.set(value, props.iconOfValue?.(value) ?? null)
	return iconsOf.get(value)!
})
provide(FUNCTION_ICON, fn => props.iconOfFunction?.(fn) ?? null)
provide(HOST_KEY, event => props.hostKey?.(event) ?? false)
if (props.valuePicker) provide(VALUE_PICKER, props.valuePicker)
if (props.fillBlank) provide(BLANK_FILLER, (path, from, blank) => props.fillBlank?.(path, from, blank))
if (props.commandsFor) provide(COMMANDS_FOR, path => props.commandsFor!(path))
if (props.moreCommandsFor) provide(MORE_COMMANDS_FOR, path => props.moreCommandsFor!(path))
const rowMenus = new Map<string, RowMenu>()
provide(ROW_MENUS, rowMenus)

const multiSelectStore = useMultiSelectStore()

provide(LINKER, {
	can: (source, target) => linked(source, target) !== null,
	link: linkReference,
	canCopy: path => writtenOf(path) !== null,
	canExtract: path => extractedValueAt(props.document.root.value, props.document.env.value, path) !== null,
	extract(path) {
		const result = extractedValueAt(props.document.root.value, props.document.env.value, path)
		if (isProgram(result?.ast)) props.document.setRoot(result.ast)
	},
	canPromote: path => promotedAt(props.document.root.value, props.document.env.value, path) !== null,
	promote(path) {
		const result = promotedAt(props.document.root.value, props.document.env.value, path)
		if (isProgram(result?.ast)) props.document.setRoot(result.ast)
	},
	canAddParameter: path => parameterAddedAt(props.document.root.value, props.document.env.value, path) !== null,
	addParameter(path) {
		const result = parameterAddedAt(props.document.root.value, props.document.env.value, path)
		if (isProgram(result?.ast)) props.document.setRoot(result.ast)
	},
	canRemoveParameter: path => parameterRemovedAt(props.document.root.value, props.document.env.value, path) !== null,
	removeParameter(path) {
		const next = parameterRemovedAt(props.document.root.value, props.document.env.value, path)
		if (isProgram(next)) props.document.setRoot(next)
	},
	copy: copyReference,
	pasted: pastedReference,
	pasteMissing(at, parameter, text) {
		const root = props.document.root.value
		const env = props.document.env.value
		const copied = pastedReference(text)
		const code = copied === null ? parseSource(text) : null
		const next =
			copied !== null
				? missingReferringTo(root, env, at, parameter, copied)
				: code !== null
					? missingWritten(root, env, at, parameter, code)
					: null
		if (next === null) return false
		replaceRoot(next)
		return true
	},
	pasteInto: (path, text) => giveArguments([path], text),
	together: path => pathsTogether(path, multiSelectStore.selectedInputs),
	batch: write => props.document.batch(write),
	commandTogether(paths, command) {
		if (paths.length < 2) return false
		const { root, env } = props.document
		if (command === 'copy') {
			void navigator.clipboard.writeText(copiedBySlotCommand(root.value, env.value, paths, command))
			return true
		}
		const next = withSlotCommand(root.value, env.value, paths, command)
		if (next !== null) replaceRoot(next)
		return true
	},
	pull(path, event) {
		const picker = props.valuePicker
		// All of the fields selected with it are pulled along, to refer to the same thing.
		const paths = pathsTogether(path, multiSelectStore.selectedInputs)
		const color = colorOfReference(theme.monacoTheme.rules)
		pullLink(event, {
			...(color === undefined ? {} : { color }),
			from: nearestTo(`.value[data-path="${CSS.escape(path)}"]`, event),
			can: target => paths.every(each => linked(each, target) !== null),
			link: target => props.document.batch(() => paths.forEach(each => void linkReference(each, target))),
			...(picker?.over && picker.pick
				? {
						host: {
							over: at => picker.over!(path, at),
							pick: found => void picker.pick!(path, found),
						},
					}
				: {}),
		})
	},
})

/** Why the last value asked of a row could not be, until something changes. */
const unsolved = shallowRef<string | null>(null)

provide(SOLVER, {
	replaceAt(path, next) {
		const reached = reach(props.document.root.value, props.document.env.value, path)
		const last = reached?.chain.at(-1)
		if (!reached || !last) return false
		replaceRoot(withParent(reached.chain, last.replace(next)))
		return true
	},
	solve(node, value, path) {
		const root = props.document.root.value
		const env = props.document.env.value
		const current = path === undefined ? null : reach(root, env, path)?.chain.at(-1)?.ast
		const { ast, diagnostics } = solve(root, env, current ?? node, value)
		unsolved.value = diagnostics[0]?.message ?? null
		if (ast !== null && ast !== props.document.root.value) replaceRoot(ast)
	},
})

type DropPosition = 'before' | 'after' | 'inside'

const moved = (source: string, target: string, position: DropPosition): AST | null =>
	moveBinding(
		props.document.root.value,
		props.document.env.value,
		source,
		target,
		position
	)
const canMove = (source: string, target: string, position: DropPosition): boolean =>
	moved(source, target, position) !== null

function move(source: string, target: string, position: DropPosition): void {
	const next = moved(source, target, position)
	if (next !== null) replaceRoot(next)
}

/** Whether what is being written is no edit, as a row being opened is. */
let quiet = false
provide(QUIETLY, write => {
	const was = quiet
	quiet = true
	try {
		write()
	} finally {
		quiet = was
	}
})

function replaceRoot(next: AST): void {
	if (!isProgram(next)) return
	if (quiet) props.document.adjust(next)
	else props.document.setRoot(next)
}

// The whole program as code, a binding to a line. It can only be a block of them, so
// that goes unsaid.
const editingEnv = ref(false)
const $envButton = useTemplateRef<HTMLElement>('$envButton')
const envSource = computed(() => sourceOfProgram(props.document.root.value))
const asEnv = (written: string): string => `{\n${written}\n}`
const refuseAsEnv = (next: AST): string | null =>
	next.kind === 'let' && (next.body === null || next.body.kind === 'vec')
		? null
		: 'This can only have bindings, and a vector of what to draw.'

const isInspector = computed(() => props.inspect !== undefined)
provide(OPEN_ROW, () => props.inspect ?? null)
if (props.openBlock !== undefined) provide(BLOCK_OPENER, path => props.openBlock?.(path))
provide(TITLED, isInspector.value)

/** The row being inspected, and the slots down to it, to go back up through. */
const inspected = computed(() => {
	if (!props.inspect) return null
	const parts = props.inspect.split('/')
	const parent = parts.slice(0, -1).join('/')
	const chain: Slot[] = []
	let node: AST = props.document.root.value
	let env: Env = props.document.env.value
	// What each slot wants goes down with it, as a cast's type does to what is in it.
	let expected: TypeValue | null = null
	for (const key of parts) {
		const slot = slotCalled(viewOf(node, env, expected), key)
		if (slot === undefined) return null
		chain.push(slot)
		node = slot.ast
		env = slot.env
		expected = slot.expected
	}
	// A cast says what it is, and what there is to it is what is in it.
	const castTo = viewOf(node, env, expected).castTo ?? null
	const value = castTo === null ? undefined : viewOf(node, env, expected).slots[0]
	if (value !== undefined) {
		chain.push(value)
		node = value.ast
		env = value.env
		expected = value.expected
	}
	const view = viewOf(node, env, expected)
	const own = chain.at(-1)!
	// What is neither a call nor a cast says what it is by the type it is wanted as, as a point does.
	const type = view.head === null && castTo === null ? aboutType(expected, env) : null
	// A pipe says it is one, by its icon and its name alone, as its rows are what goes into it and
	// the steps it goes through, and not what it comes to.
	const bare = node.kind === 'meta' ? node.expr : node
	if (bare.kind === 'call' && bare.head.kind === 'sym' && bare.head.name === '|>') {
		return {
			chain,
			path: props.inspect ?? '',
			parentPath: parent,
			view,
			castTo: null,
			icon: PIPE_ICON,
			label: 'Pipe',
			isBlock: false,
			alone: false,
			doc: null,
		}
	}
	const docs = [own.doc ?? null, type?.doc ?? null].filter((doc): doc is string => doc !== null)
	const path = value === undefined ? (props.inspect ?? '') : `${props.inspect}/${value.key}`
	// What says nothing of itself by how it is written, as a function that is not called, a host may know.
	const said = view.head === null && castTo === null && type === null && docs.length === 0 ? (props.aboutOf?.(path) ?? null) : null
	return {
		chain,
		path,
		parentPath: value === undefined ? parent : props.inspect,
		view,
		castTo,
		icon: castTo === null ? (type?.icon ?? said?.icon ?? null) : iconOf(chain.at(-2)!.ast, chain.at(-2)!.env),
		label: view.head?.label ?? castTo?.label ?? type?.label ?? said?.label ?? null,
		// A block is worked on as nodes, where a host shows those.
		isBlock: props.openBlock !== undefined && (node.kind === 'meta' ? node.expr : node).kind === 'let',
		// With nothing inside it, what there is to see of it is itself.
		alone: view.slots.length === 0 && view.missing.length === 0 && view.append === null,
		doc: view.head?.doc ?? castTo?.doc ?? (docs.length === 0 ? (said?.doc ?? null) : docs.join('\n\n')),
	}
})

// What is inspected is locked if it is, or anything it is in is, as its rows would be in a tree.
if (isInspector.value) provide(LOCKED, () => inspected.value?.chain.some(slot => isPinned(slot.ast)) ?? false)

const inspectedFnIcon = computed(() => {
	const head = inspected.value?.view.head
	return head
		? (props.iconOfFunction?.(print(head.ast)) ?? head.icon ?? null)
		: (inspected.value?.icon ?? null)
})

/** The row inspected, or what holds it if it is alone, has changed, and so what is around. */
function replaceInspected(next: AST): void {
	const chain = inspected.value?.chain ?? []
	const from = inspected.value?.alone ? chain.length - 2 : chain.length - 1
	let parent = next
	for (let i = from; i >= 0; i--) parent = chain[i]!.replace(parent)
	replaceRoot(parent)
}

/** The rows a key is about: all that are selected, where something else selects them. */
const selectedRows = (): readonly string[] => {
	const also = props.alsoSelected ?? []
	if (also.length > 1) return also
	return selection.value === null ? [] : [selection.value.path]
}

function copyRows(): boolean {
	const text = copiedRows(
		props.document.root.value,
		props.document.env.value,
		selectedRows()
	)
	if (text === '') return false
	writeCopied(props.copyAs?.(selectedRows()) ?? text)
	return true
}

/** What is on the clipboard, given to the parameters that the rows at `paths` have for it. */
function giveArguments(paths: readonly string[], text: string): boolean {
	const next = pastedArguments(props.document.root.value, props.document.env.value, paths, text)
	if (next === null) return false
	replaceRoot(next)
	return true
}

/** What is on the clipboard, as more bindings, if it reads as them. */
function pasteBindings(text: string, where: PasteWhere = 'after'): boolean {
	const { root, env } = props.document
	const rows = pastedRows(
		root.value,
		env.value,
		where === 'after' ? (selectedRows().at(-1) ?? null) : outermostRow(root.value, env.value, selectedRows(), where),
		text,
		where
	)
	if (rows === null) return false
	replaceRoot(rows.ast)
	emit('pasted', rows.paths)
	return true
}

/**
 * What is on the clipboard, by what it means to what is selected: a parameter that is
 * there for it, or else more bindings, which are also what it is if it has no place.
 */
function pasteOnSelection(written: string): boolean {
	const text = props.pasteAs?.(written) ?? written
	return giveArguments(selectedRows(), text) || pasteBindings(text)
}

/** The row at `path`, or the nearest of what holds it that can go. */
function removeNearest(path: string): void {
	const { root, env } = props.document
	const next = withoutNearest(root.value, env.value, path)
	if (next === null) return
	reselectNothing = true
	replaceKept(root.value, next)
}

function removeRows(): void {
	const { root, env } = props.document
	const next = withoutRows(root.value, env.value, selectedRows())
	reselectNothing = true
	replaceKept(root.value, next)
}

/** `after`, which is `before` with something taken away, keeping what referred to that. */
function replaceKept(before: AST, after: AST): void {
	const { ast, rows } = keptReferences(before, after, props.document.env.value)
	if (ast !== props.document.root.value) replaceRoot(ast)
	if (rows.length > 0) emit('kept', rows, before)
}

/**
 * What `remove` takes away, as one step, with what referred to it keeping what it came
 * to: for a row that takes itself away, through what holds it.
 */
function removing(remove: () => void): void {
	const { root } = props.document
	const before = root.value
	props.document.hold()
	try {
		remove()
		if (root.value !== before) replaceKept(before, root.value)
	} finally {
		props.document.release()
	}
}

/**
 * What `run` works out a step, or all the way, as one edit, with what referred into it still
 * coming to what it did: a reference that the step left with another value is written as the
 * value it had.
 */
function stepping(run: () => void): void {
	const { root } = props.document
	const before = root.value
	props.document.hold()
	try {
		run()
		if (root.value === before) return
		const { ast } = keptValues(before, root.value, props.document.env.value)
		if (ast !== root.value) replaceRoot(ast)
	} finally {
		props.document.release()
	}
}
provide(STEPPER, stepping)

const selection = shallowRef<Selection | null>(null)
provide(SELECTION, selection)
watch(
	() => props.inspect,
	() => {
		if (isInspector.value) selection.value = null
	}
)
provide(ALSO_SELECTED, () => props.alsoSelected ?? [])
provide(ISOLATED, () => props.isolated ?? [])
provide(SHOWN_WHOLE, props.shownWhole ?? [])
provide(ROW_PICKER, (path, event) => props.pickRow?.(path, event) ?? true)
provide(ROW_DIVER, path => props.diveInto?.(path) ?? false)
provide(ROW_MARK, path => props.markOf?.(path) ?? null)
provide(ROW_FAINT, path => props.faint?.(path) ?? false)
useDeleteInInspector(selection, () => isInspector.value, removeNearest, removing)
/** What was selected has just gone, so there is nothing to select again. */
let reselectNothing = false
/** A row on its way to being selected again, having been edited. */
let reselecting: string | null = null
watch(selection, next => {
	if (next !== null) reselecting = null
	emit('select', next?.path ?? reselecting)
})

const rowExists = (path: string): boolean => {
	let node: AST = props.document.root.value
	let env: Env = props.document.env.value
	for (const key of path.split('/')) {
		const slot = slotCalled(viewOf(node, env), key)
		if (slot === undefined) return false
		node = slot.ast
		env = slot.env
	}
	return true
}

defineExpose({
	/** Have the value at `source` refer to `target`. False if it cannot, from there. */
	link: linkReference,
	canLink: (source: string, target: string): boolean => linked(source, target) !== null,
	/** Open the rows down to one, and select it: with `rename`, its name is there to be written over. */
	reveal(path: string, rename = false): void {
		revealTarget.value = rename ? { path, rename } : { path }
	},
	/**
	 * What the row at `path` offers as its menu, or null if it is not there to be seen. Offered from
	 * somewhere else, as from a handle on a canvas, what it opens to write in opens from `from`.
	 */
	menuAt: (path: string, from?: HTMLElement): MenuItem[] | null => rowMenus.get(path)?.(from) ?? null,
	/** Select no row. */
	deselect(): void {
		selection.value = null
	},
	copy: () => void copyRows(),
	cut(): void {
		if (copyRows()) removeRows()
	},
	remove: () => removeRows(),
	/** These bindings, again, as they are, whatever is selected. */
	duplicate: (text: string) => void pasteBindings(text),
	/** What is on the clipboard as more rows, in front of what is selected or behind it. */
	pasteBeside: (written: string, where: 'front' | 'back') =>
		void pasteBindings(props.pasteAs?.(written) ?? written, where),
	/** What is on the clipboard, as a paste would have it. */
	paste(written: string): void {
		const copied = props.document.copiedReference.value
		const place = selection.value?.path ?? null
		if (copied?.written === written) {
			if (place !== null && place !== copied.path) linkReference(place, copied.path)
			else pasteReferenceAsRow(copied)
			return
		}
		pasteOnSelection(written)
	},
})

// A selection deletes through the tree as it was, so an edit makes it again, from the
// row as it is now, if it is still there.
watch(props.document.root, () => {
	const path = reselectNothing ? null : (selection.value?.path ?? null)
	reselectNothing = false
	// A row already on its way to being selected, such as one just added, goes first.
	const coming = revealTarget.value?.path ?? null
	reselecting = coming ?? (path !== null && rowExists(path) ? path : null)
	selection.value = null
	unsolved.value = null
	if (coming === null && reselecting !== null) {
		revealTarget.value = { path: reselecting, quiet: true }
	}
})

// A press anywhere but on a row's label, or the menu it opened, ends a selection, unless
// where it was pressed has its own say in what is selected.
useEventListener(window, 'pointerdown', (event: PointerEvent) => {
	unsolved.value = null
	const target = event.target as Element | null
	if (target?.closest('.TqParameterTreeItem .row, [popover], [data-selects-rows]')) return
	selection.value = null
})

/**
 * What a reference is copied from, or pasted to, by the keyboard: the field being typed
 * in, if it is a row's, or else what is selected. Not the code being written, or a field
 * for something else, such as a name, unless what it is in says it is for this.
 */
function referencePlace(target: Element | null): NonNullable<Selection['reference']> | null {
	if (target?.closest?.('[data-takes-reference]')) {
		// Of what is selected where that field is, and not of some row elsewhere.
		if (!isInspector.value) return null
	} else {
		if (target?.closest?.('.AstCodePopup, [contenteditable]')) return null
		const field = target === null ? null : fieldPathOf(target)
		if (field !== null) return rowReference(field)
		if (target?.closest?.('input, textarea')) return null
	}
	const selected = selection.value
	return selected === null ? null : (selected.reference ?? rowReference(selected.path))
}

/** What a field is of, or anything else that takes hold of a value, as a pad or a dial does. */
function fieldPathOf(target: Element): string | null {
	const field = target.closest?.('.value[data-path]')?.getAttribute('data-path')
	return field ?? target.closest?.('[data-row-path]')?.getAttribute('data-row-path') ?? null
}

const rowReference = (path: string): NonNullable<Selection['reference']> => ({
	copy: () => copyReference(path),
	// Onto the row it was copied from, which cannot refer to itself, it is that row again.
	paste: target => {
		const copied = props.document.copiedReference.value
		return target === path && copied?.path === target ? pasteReferenceAsRow(copied) : linkReference(path, target)
	},
})

// What is selected in the inspector is more particular than the row it is of, which
// stays selected, so the inspector has the first say.
const inspectorFirst = { capture: isInspector.value }

useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		const isCopy =
			(event.metaKey || event.ctrlKey) && event.altKey && !event.shiftKey && event.code === 'KeyC'
		if (!isCopy || event.defaultPrevented) return
		if (referencePlace(event.target as Element | null)?.copy()) event.preventDefault()
	},
	inspectorFirst
)

// A reference pastes as one, to wherever it goes, even into a field for a number.
useEventListener(
	window,
	'paste',
	(event: ClipboardEvent) => {
		if (event.defaultPrevented) return
		const copied = props.document.copiedReference.value
		if (copied === null || event.clipboardData?.getData('text') !== copied.written) return
		const place = referencePlace(event.target as Element | null)
		if (place === null) {
			// With nothing for it to go into, it is a row of its own. The tree says so, not an
			// inspector, which has nothing selected whenever it is only a row that is.
			if (!isInspector.value && pasteReferenceAsRow(copied)) event.preventDefault()
			return
		}
		event.preventDefault()
		if (!place.paste(copied.path)) {
			unsolved.value = 'it cannot refer to that from here'
		}
	},
	inspectorFirst
)

// A parameter that has been copied goes into a field as its value, not as what it is
// written as, which is only for finding where it goes.
useEventListener(
	window,
	'paste',
	(event: ClipboardEvent) => {
		if (event.defaultPrevented) return
		const target = event.target as Element | null
		const field = target?.closest?.('.value[data-path]')?.getAttribute('data-path')
		if (field == null || target?.closest?.('textarea, [contenteditable]')) return
		const text = event.clipboardData?.getData('text') ?? ''
		if (giveArguments([field], text)) event.preventDefault()
	},
	inspectorFirst
)

/** A row of the program, rather than something a host has put among them. */
const isRow = (path: string): boolean =>
	reach(props.document.root.value, props.document.env.value, path) !== null

// Pasting into a row, as code, whether it was copied as a value or as an expression. The
// inspector only has a say about a row selected in it.
useEventListener(
	window,
	'paste',
	(event: ClipboardEvent) => {
		if (event.defaultPrevented) return
		if (isInspector.value && (selection.value === null || !isRow(selection.value.path))) return
		const target = event.target as HTMLElement | null
		if (target?.closest?.('input, textarea, [contenteditable], .monaco-editor')) return
		const written =
			event.clipboardData?.getData('image/svg+xml') || (event.clipboardData?.getData('text') ?? '')
		if (pasteOnSelection(written)) {
			event.preventDefault()
			return
		}
		if (selection.value?.paste === undefined) return
		event.preventDefault()
		const next = parseSource(props.pasteAs?.(written) ?? written)
		if (next === null) unsolved.value = 'what is on the clipboard cannot be read as code'
		else selection.value.paste(next)
	},
	inspectorFirst
)

// What is selected in an inspector is what a copy is of, over the row it is inside of.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		const key = event.key.toLowerCase()
		if (!(event.metaKey || event.ctrlKey) || event.altKey || (key !== 'c' && key !== 'x')) return
		const selected = selection.value
		if (!isInspector.value || selected === null || !isRow(selected.path)) return
		const target = event.target as HTMLElement | null
		if (target?.closest?.('input, textarea, [contenteditable], .monaco-editor')) return
		if (!getSelection()?.isCollapsed) return
		event.stopPropagation()
		event.preventDefault()
		if (!copyRows()) selected.evaluate?.('copy')
		else if (key === 'x') removeRows()
	},
	{ capture: true }
)

// The same goes for what a key says about it, as a parameter can be pinned on its own.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		const selected = selection.value
		const command = slotCommandOfKey(event)
		const writes = event.key === '=' && !event.metaKey && !event.ctrlKey && !event.altKey
		// As the menu says of it. A button has its own use for Enter.
		const renames =
			(event.key === 'Enter' || event.key === 'F2') &&
			!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey &&
			selected?.rename !== undefined &&
			!(event.target as HTMLElement | null)?.closest?.('button')
		if (!isInspector.value || (command === null && !writes && !renames) || event.defaultPrevented) return
		const target = event.target as HTMLElement | null
		// A lock has nothing to do with what is being typed, and is of whatever has the focus.
		const field = command !== null && command !== 'hide' && target !== null && !target.closest?.('.AstCodePopup, .monaco-editor')
			? fieldPathOf(target)
			: null
		if (field !== null) {
			event.stopPropagation()
			event.preventDefault()
			const { root, env } = props.document
			const next = withSlotCommand(root.value, env.value, [field], command!)
			if (next !== null) props.document.setRoot(next as LetAST)
			return
		}
		if (selected === null) return
		if (target?.closest?.('input, textarea, [contenteditable], .monaco-editor')) return
		event.stopPropagation()
		event.preventDefault()
		if (renames) selected.rename?.()
		else if (command === null) selected.editExpression?.()
		else selected.evaluate?.(command)
	},
	{ capture: true }
)

if (!isInspector.value) useNumberFieldEdits(props.document)

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (isInspector.value || props.hostKey?.(event)) return
	const target = event.target as HTMLElement | null
	if (target?.closest('input, textarea, [contenteditable], .monaco-editor')) return
	const isMod = event.metaKey || event.ctrlKey
	if (isMod && event.key.toLowerCase() === 'z') {
		event.preventDefault()
		if (event.shiftKey) props.document.redo()
		else props.document.undo()
	} else if (isMod && !event.altKey && event.key.toLowerCase() === 'c') {
		// Text that is selected, as in a REPL, is what a copy means if there is any.
		if (selection.value?.evaluate === undefined || !getSelection()?.isCollapsed) return
		event.preventDefault()
		if (!copyRows()) selection.value.evaluate('copy')
	} else if (isMod && event.key.toLowerCase() === 'x') {
		if (selection.value === null || !getSelection()?.isCollapsed) return
		event.preventDefault()
		if (copyRows()) {
			removeRows()
		} else if (selection.value.remove !== undefined) {
			selection.value.evaluate?.('copy')
			removing(selection.value.remove)
		}
	} else if (event.key.toLowerCase() === 'e' && isMod && !event.altKey) {
		if (selection.value?.evaluate === undefined) return
		event.preventDefault()
		selection.value.evaluate(event.shiftKey ? 'all' : 'step')
	} else if (event.key.toLowerCase() === 'h' && !isMod && !event.altKey) {
		if (selection.value?.evaluate === undefined) return
		event.preventDefault()
		selection.value.evaluate('hide')
	} else if (event.key.toLowerCase() === 'l' && isMod && !event.shiftKey && !event.altKey) {
		if (selection.value?.evaluate === undefined) return
		event.preventDefault()
		selection.value.evaluate('pin')
	} else if (event.key.toLowerCase() === 'v' && !isMod && !event.altKey) {
		if (selection.value?.editValue === undefined) return
		event.preventDefault()
		selection.value.editValue()
	} else if (event.key === '=' && !isMod && !event.altKey) {
		event.preventDefault()
		if (selection.value !== null) selection.value.editExpression?.()
		else if (props.layers) emit('code')
		else editingEnv.value = true
	} else if (event.key === 'Enter' || event.key === 'F2') {
		if (selection.value?.rename === undefined) return
		event.preventDefault()
		selection.value.rename()
	} else if (event.key === 'Delete' || event.key === 'Backspace') {
		if (selection.value === null) return
		if ((props.alsoSelected?.length ?? 0) > 1) {
			event.preventDefault()
			removeRows()
		} else if (selection.value.remove !== undefined) {
			event.preventDefault()
			removing(selection.value.remove)
		} else {
			event.preventDefault()
			removeNearest(selection.value.path)
		}
	} else if (event.key === 'Escape') {
		selection.value = null
	}
})
</script>

<template>
	<div v-if="isInspector" ref="$editor" class="AstEditor inspector" data-selects-rows>
		<ScrollArea class="tree">
			<template v-if="inspected !== null">
				<FunctionAbout
					:label="inspected.label"
					:doc="inspected.doc"
					:icon="inspectedFnIcon"
				/>
				<!-- Nothing is put in order here: a row is only taken hold of to be pulled out, onto what a host has. -->
				<div v-if="inspected.isBlock" class="block-note">
					<InputButton icon="ph:graph" label="Open in Node Editor" @click="openBlock?.(inspected.path)" />
				</div>
				<ParameterTree v-else name="glisp.inspector" :labelWidth="110" pullOnly @moveOut="(path, x, y) => emit('dragOut', path, x, y)">
					<AstSlots
						:key="inspect ?? ''"
						:slots="inspected.alone ? [inspected.chain.at(-1)!] : inspected.view.slots"
						:parentPath="inspected.alone ? inspected.parentPath : inspected.path"
						:missing="inspected.alone ? [] : inspected.view.missing"
						:append="inspected.alone ? null : inspected.view.append"
						:sections="inspected.alone ? undefined : inspected.view.sections"
						:read="document.read"
						:show="show"
						@change="replaceInspected"
					/>
				</ParameterTree>
			</template>
			<!-- What a host has to say of it too, in rows that share this selection. -->
			<slot />
		</ScrollArea>
	</div>
	<div v-else ref="$rows" class="AstEditor" :class="{ layers }">
		<div v-if="!layers" class="toolbar">
			<InputButton
				v-if="!compact"
				icon="mdi:undo"
				tooltip="Undo"
				subtle
				:disabled="!document.canUndo.value"
				@click="document.undo()"
			/>
			<InputButton
				v-if="!compact"
				icon="mdi:redo"
				tooltip="Redo"
				subtle
				:disabled="!document.canRedo.value"
				@click="document.redo()"
			/>
			<InputButton icon="mdi:plus" label="Add" subtle @click="addBinding" />
			<span ref="$envButton" class="env-button">
				<InputButton
					icon="mdi:code-braces"
					:tooltip="{ content: 'Edit Expression', shortcut: ['='] }"
					subtle
					@click="editingEnv = true"
				/>
			</span>
			<AstCodePopup
				v-if="editingEnv"
				:reference="$envButton"
				:ast="document.root.value"
				:start="envSource"
				:expand="asEnv"
				:refuse="refuseAsEnv"
				@change="replaceRoot"
				@close="editingEnv = false"
			/>
			<InputButton
				v-if="!compact"
				class="reset"
				icon="mdi:restore"
				label="Reset"
				subtle
				:disabled="bindings.length === 0"
				@click="reset"
			/>
		</div>
		<ScrollArea class="tree">
			<ParameterTree name="glisp.env" :canDrop="canMove" @move="move" @moveOut="(path, x, y) => emit('dragOut', path, x, y)">
				<AstSlots
					:slots="main?.bound ?? bindings"
					parentPath=""
					:append="layers ? null : rootAppend"
					noAddRow
					:read="document.read"
					:show="show"
					@change="replaceRoot"
				/>
				<ParameterTreeItem v-if="main !== null" v-model:open="mainOpen" class="main-row" :label="main.label" :icon="mainIcon" expandable>
					<template #labelEnd>
						<span class="main-end" />
						<button
							v-if="mainMark !== null"
							v-tooltip="mainMark.label"
							class="main-mark"
							:class="{ on: mainMark.on }"
							type="button"
							:aria-label="mainMark.label"
							@click.stop="mainMark.perform()"
							@dblclick.stop
						>
							<Icon :icon="mainMark.icon" />
						</button>
					</template>
					<template #children>
						<AstSlots
							:slots="main.layers"
							parentPath=""
							noAddRow
							:read="document.read"
							:show="show"
							@change="replaceRoot"
						/>
					</template>
				</ParameterTreeItem>
			</ParameterTree>
		</ScrollArea>
		<!-- What is wrong with a value shows on it. This is what could not be done just now. -->
		<p v-if="unsolved !== null" class="problems">Cannot do that: {{ unsolved }}</p>
	</div>
</template>

<style scoped>
/* A block has only where it is worked on. */
.block-note {
	display: flex;
	flex-direction: column;
	gap: var(--tq-gap-related, 8px);
	align-items: flex-start;
	padding: var(--tq-pane-padding, 8px);
}
/* As tall as what it shows, for what holds it to go by. */
.AstEditor.inspector {
	height: auto;
	min-height: 0;
}
.AstEditor.inspector .tree {
	flex: 0 1 auto;
	/* A knob grows as much as this past its row while it is pointed at, which the last row has no
	room below it for: that much more inside, and that much taken back from outside, as above. */
	--knob-grows: calc(var(--tq-input-height) * 0.4);
	padding-bottom: calc(3px + var(--knob-grows));
	margin-bottom: calc(-1px - var(--knob-grows));
}
/* What a host says of all the program draws, where it says it of the rows under it. */
.main-end {
	margin-right: auto;
}
.main-mark {
	--end-width: 15px;
	display: block;
	flex-shrink: 0;
	width: var(--end-width);
	height: var(--tq-icon-size);
	margin-top: calc((var(--tq-input-height) - var(--tq-icon-size)) / 2);
	/* As far from the end as it is on a row that has what else can be said of it after it. */
	margin-right: calc(var(--end-width) * 3);
	color: var(--tq-color-text-mute);
	cursor: pointer;
	opacity: 0;
}
.main-mark > * {
	display: block;
	width: 13px;
	height: 13px;
	margin: auto;
}
.main-mark.on {
	color: var(--tq-color-accent);
}
.main-mark.on,
.main-row :deep(.row:hover) .main-mark {
	opacity: 1;
}
/* Names alone: the value's column goes, with what resizes it. */
.layers :deep(.TqParameterGrid.grid) {
	grid-template-columns: minmax(0, 1fr) 0;
}
.layers :deep(.TqParameter > .input),
.layers :deep(.resizer) {
	display: none;
}
.AstEditor {
	display: flex;
	flex-direction: column;
	gap: var(--tq-gap-control);
	height: 100%;
	min-width: 0;
}
/* Only the tree scrolls, so that what acts on it stays in reach. */
.tree {
	flex: 1;
	/* Room for the ring of a focused input, and a selected row's color, which it would
	clip, taken from around it so that the rows stay where they are. */
	margin: -1px;
	padding: 3px;
}
.reset {
	margin-left: auto;
}
.env-button {
	display: inline-flex;
}
.toolbar {
	flex-shrink: 0;
	width: auto;
	display: flex;
	gap: var(--tq-gap-related);
}
.problems {
	flex-shrink: 0;
	font-family: var(--tq-font-code);
	color: var(--tq-color-error);
}
</style>
