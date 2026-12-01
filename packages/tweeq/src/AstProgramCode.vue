<script setup lang="ts">
import * as monaco from 'monaco-editor'
import { InputButton } from 'tweeq/InputButton'
import { InputCode } from 'tweeq/InputCode'
import { computed, nextTick, ref, watch } from 'vue'

import { type GlispDocument } from './document'
import { EDITOR_OPTIONS, formatIn, GLISP, registerGlisp } from './language'
import { readProgram, rowsAcross, rowWritten, sourceOfProgram, writtenAt } from './programSource'

const props = defineProps<{
	document: GlispDocument
	/** The rows selected, whose code is what is selected here. */
	selected?: readonly string[]
}>()

const emit = defineEmits<{
	/** Whether what is written can be read, as what shows is the last that could. */
	problem: [isThere: boolean]
	/** What a cursor or a selection here is in: a row to each of them. */
	select: [rows: readonly string[]]
}>()

registerGlisp()

const OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
	...EDITOR_OPTIONS,
	automaticLayout: true,
	lineNumbers: 'off',
	folding: false,
	minimap: { enabled: false },
	scrollBeyondLastLine: false,
	// Selected is what rows are, as much as anything being edited, with nothing to see in the gaps.
	renderWhitespace: 'none',
}

const draft = ref(sourceOfProgram(props.document.root.value))
const reading = computed(() => readProgram(draft.value))
const problem = computed(() =>
	'message' in reading.value ? reading.value : null
)

let editor: monaco.editor.IStandaloneCodeEditor | null = null

function showProblem(): void {
	const model = editor?.getModel()
	if (!model) return
	const found = problem.value
	if (found === null) {
		monaco.editor.setModelMarkers(model, GLISP, [])
		return
	}
	const start = model.getPositionAt(found.offset)
	const end = model.getPositionAt(found.offset + 1)
	monaco.editor.setModelMarkers(model, GLISP, [
		{
			severity: monaco.MarkerSeverity.Error,
			message: found.message,
			startLineNumber: start.lineNumber,
			startColumn: start.column,
			endLineNumber: end.lineNumber,
			endColumn: end.column,
		},
	])
}

/** What came from here, which has nothing to go back to, being where it came from. */
let rowsFromHere: readonly string[] | null = null
const isSame = (a: readonly string[], b: readonly string[]): boolean => a.join() === b.join()

function onCursorMoved(): void {
	const model = editor?.getModel()
	const current = reading.value
	if (!model || !('ast' in current)) return
	const { ast } = current
	const env = props.document.env.value
	const rows = (editor?.getSelections() ?? []).flatMap(selection => {
		const from = model.getOffsetAt(selection.getStartPosition())
		const to = model.getOffsetAt(selection.getEndPosition())
		const within = rowWritten(ast, env, from, to)
		return within === null ? rowsAcross(ast, env, from, to) : [within]
	})
	rowsFromHere = [...new Set(rows)]
	if (!isSame(rowsFromHere, props.selected ?? [])) emit('select', rowsFromHere)
}

/** Has the code of the rows be what is selected here, or where the cursor is if there are none. */
function showRows(rows: readonly string[]): void {
	const model = editor?.getModel()
	const current = reading.value
	if (!editor || !model || !('ast' in current)) return
	const { ast } = current
	const env = props.document.env.value
	const ranges = rows.flatMap(row => {
		const written = writtenAt(ast, env, row)
		if (written === null) return []
		const start = model.getPositionAt(written.from)
		const end = model.getPositionAt(written.to)
		return [new monaco.Selection(start.lineNumber, start.column, end.lineNumber, end.column)]
	})
	const [first] = ranges
	if (first === undefined) {
		const at = editor.getPosition()
		if (at) editor.setPosition(at)
		return
	}
	editor.setSelections(ranges)
	editor.revealRangeInCenterIfOutsideViewport(first)
}

/** Which way the text last went by the editor's own undoing, for the program to go the same way. */
let wentBy: 'undo' | 'redo' | null = null

/**
 * CMD+Z here, where the editor has nothing of its own to take back: what was typed is its to
 * undo, but an edit from elsewhere replaces all that is written, and what it could undo with it.
 * It is then the program that goes back, as it does anywhere else. Whether it did.
 */
function undoProgram(event: KeyboardEvent): boolean {
	const model = editor?.getModel()
	if (!editor || !model || event.altKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return false
	if (event.shiftKey ? model.canRedo() : model.canUndo()) return false
	const at = editor.getSelections()
	if (event.shiftKey) props.document.redo()
	else props.document.undo()
	// All that is written is replaced, which would leave the cursor at the top.
	void nextTick(() => {
		if (at !== null) editor?.setSelections(at)
	})
	return true
}

/** How far the code fades away, at most, where it goes on past the top or the bottom. */
const FADE = 20
const fades = ref({ top: 0, bottom: 0 })

function onMount(instance: monaco.editor.IStandaloneCodeEditor): void {
	editor = instance
	// Ahead of the editor, which would take the key as its own and do nothing with it.
	instance.getDomNode()?.addEventListener(
		'keydown',
		event => {
			if (!undoProgram(event)) return
			event.preventDefault()
			event.stopPropagation()
		},
		{ capture: true }
	)
	instance.onDidChangeModelContent(({ isUndoing, isRedoing }) => {
		wentBy = isUndoing ? 'undo' : isRedoing ? 'redo' : null
	})
	// What goes on past the top or the bottom fades away there, by how far there is to go.
	const fade = (): void => {
		const [top, all, seen] = [instance.getScrollTop(), instance.getScrollHeight(), instance.getLayoutInfo().height]
		fades.value = { top: Math.min(FADE, top), bottom: Math.min(FADE, Math.max(0, all - seen - top)) }
	}
	instance.onDidScrollChange(fade)
	instance.onDidLayoutChange(fade)
	instance.onDidContentSizeChange(fade)
	fade()
	showProblem()
	showRows(props.selected ?? [])
	// What is only being shown here moves it too, as what is written anew does, and neither
	// is anything being pointed at. The first click comes before there is any focus to go by.
	instance.onDidChangeCursorSelection(({ source, reason }) => {
		const isShown = source === 'api' || reason === monaco.editor.CursorChangeReason.ContentFlush
		if (!isShown) onCursorMoved()
	})
}

watch(
	() => props.selected ?? [],
	rows => {
		// What is being selected here is not to be taken away, however many times it comes back,
		// nor while the cursor is here, as what is selected for it may be what it is in.
		if (rowsFromHere !== null && (isSame(rows, rowsFromHere) || editor?.hasTextFocus())) return
		rowsFromHere = null
		showRows(rows)
	}
)

// What is written anew has what was selected in it somewhere else.
watch(
	draft,
	() => {
		if (!editor?.hasTextFocus()) void nextTick(() => showRows(props.selected ?? []))
	},
	{ flush: 'post' }
)

// Whatever can be read shows as it is written, for its result to be watched.
watch(draft, () => {
	const current = reading.value
	const by = wentBy
	wentBy = null
	if (!('ast' in current)) return
	const source = sourceOfProgram(current.ast)
	if (source === sourceOfProgram(props.document.root.value)) return
	// Typing taken back is the program going back to what it was, and not one more edit of it,
	// which undoing further from anywhere would come to again.
	const { past, future } = props.document.state()
	if (by === 'undo') {
		const was = [...past].reverse().find(program => sourceOfProgram(program) === source)
		if (was !== undefined) return was === past.at(-1) ? props.document.undo() : props.document.rewind(was)
	} else if (by === 'redo') {
		const next = future.at(-1)
		if (next !== undefined && sourceOfProgram(next) === source) return props.document.redo()
	}
	props.document.setRoot(current.ast)
})

watch(
	problem,
	found => {
		emit('problem', found !== null)
		showProblem()
	},
	{ flush: 'post', immediate: true }
)

// An edit from elsewhere comes in, unless it reads the same, so as to keep how it is
// written, or it cannot be read, so as not to lose what was being typed.
watch(props.document.root, root => {
	const current = reading.value
	if ('ast' in current && sourceOfProgram(current.ast) !== sourceOfProgram(root)) {
		draft.value = sourceOfProgram(root)
	}
})

function revert(): void {
	draft.value = sourceOfProgram(props.document.root.value)
}

/** Lays out anew what is selected, or all of it if nothing is. */
function format(): void {
	if (editor === null) return
	editor.focus()
	formatIn(editor)
}

defineExpose({ format })
</script>

<template>
	<div class="AstProgramCode" data-selects-rows>
		<InputCode
			v-model="draft"
			class="code"
			:style="{ '--fade-top': `${fades.top}px`, '--fade-bottom': `${fades.bottom}px` }"
			:lang="GLISP"
			:options="OPTIONS"
			@mount="onMount"
		/>
		<div v-if="problem !== null" class="problem">
			<p class="message">{{ problem.message }}</p>
			<InputButton
				icon="mdi:restore"
				subtle
				tooltip="Back to what is showing"
				@click="revert"
			/>
		</div>
	</div>
</template>

<style scoped>
.AstProgramCode {
	display: flex;
	flex-direction: column;
	gap: var(--tq-gap-related);
	height: 100%;
	min-height: 0;
	font-family: var(--tq-font-code);
}
/* From what is written, which is the only height that the field has of its own. */
.code {
	flex: 1 1 auto;
	min-height: 0;
	mask-image: linear-gradient(
		to bottom,
		transparent,
		#000 var(--fade-top, 0px),
		#000 calc(100% - var(--fade-bottom, 0px)),
		transparent
	);
}
/* The panel is the editor, so the field has no box of its own. */
.AstProgramCode :deep(.TqInputCode),
.AstProgramCode :deep(.TqInputCode:focus-within) {
	max-height: none;
	background: none;
	box-shadow: none;
}
.problem {
	display: flex;
	flex-shrink: 0;
	margin-top: auto;
	gap: var(--tq-gap-related);
	align-items: flex-start;
}
.problem > :not(.message) {
	flex: none;
	width: auto;
}
.message {
	flex: 1;
	min-width: 0;
	color: var(--tq-color-error);
}
</style>
