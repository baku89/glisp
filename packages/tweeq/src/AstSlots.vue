<script setup lang="ts">
import type { AST, Diagnostic, Env } from '@glisp/lang'
import { InputArray } from 'tweeq/InputArray'
import { Menu, type MenuItem } from 'tweeq/Menu'
import { ParameterTreeContextKey, ParameterTreeItem } from 'tweeq/ParameterGrid'
import { Popover } from 'tweeq/Popover'
import { computed, inject, ref } from 'vue'

import AstCase from './AstCase.vue'
import AstGapAdd from './AstGapAdd.vue'
import AstNode from './AstNode.vue'
import { missingMenuItems } from './menu'
import { BLANK_FILLER, LINKER, REVEALER } from './selection'
import { fitsInline, type MissingArgument, moveBetween, type NodeView, rowsWithAbsent, type Slot } from './structure'

const props = defineProps<{
	slots: readonly Slot[]
	parentPath: string
	/** What can be added after these, in what holds them. */
	missing?: readonly MissingArgument[]
	append?: NodeView['append']
	/** The headings these go under, where what holds them has more than one kind of row. */
	sections?: NodeView['sections'] | undefined
	/** No row at the end to add one more with, as what holds them has its own. */
	noAddRow?: boolean
	/** Each goes on into the next, as the steps of a pipe do: what adds one more is where the last would go on to. */
	flows?: boolean
	read: (
		ast: AST,
		env: Env
	) => { value: unknown; diagnostics: readonly Diagnostic[] }
	show: (value: unknown, env: Env) => string
}>()

/** A new parent: what an edit of one of these makes of the node holding them. */
const emit = defineEmits<{ change: [parent: AST] }>()

const rows = computed(() => rowsWithAbsent(props.slots, props.missing ?? []))
/** What has no value to show until it is added. */
const addable = computed(() => props.missing?.filter(({ slot, option }) => slot === undefined && !option) ?? [])
/** What can be said of what holds these, and is not yet: offered together from one row. */
const options = computed(() => props.missing?.filter(({ slot, option }) => slot === undefined && option) ?? [])
/** What was pressed to see them, which they open from. */
const optionsFrom = ref<HTMLElement | null>(null)
function openOptions(event: MouseEvent): void {
	// Wherever on its row it was pressed: its icon is drawn, and is no element of the kind its name is.
	const pressed = event.target instanceof Element ? event.target : null
	optionsFrom.value = pressed?.closest<HTMLElement>('.TqParameterTreeItem') ?? null
}
const optionItems = computed((): MenuItem[] =>
	options.value.map(option => ({
		label: option.name,
		...(option.icon === undefined ? {} : { icon: option.icon }),
		perform: () => emit('change', option.add()),
	}))
)
const sortable = computed(() => rows.value.filter(slot => slot.sort !== undefined))
const firstSortable = computed(() =>
	rows.value.findIndex(slot => slot.sort !== undefined)
)
const before = computed(() =>
	firstSortable.value < 0 ? rows.value : rows.value.slice(0, firstSortable.value)
)
const after = computed(() =>
	firstSortable.value < 0
		? []
		: rows.value.slice(firstSortable.value + sortable.value.length)
)

// A slot's key is its position, which does not follow it around. These do, so
// that a row stays open wherever it goes.
const ids: number[] = []
let nextId = 0

function keyOf(slot: Slot): string | number {
	const count = slot.sort?.count ?? 0
	while (ids.length < count) ids.push(nextId++)
	ids.length = count
	return ids[slot.sort?.index ?? 0] ?? slot.key
}

function onReorder(next: readonly Slot[]): void {
	const move = moveBetween(sortable.value, next)
	const sort = sortable.value[0]?.sort
	if (move === null || sort === undefined) return
	const [from, to] = move
	const [id] = ids.splice(from, 1)
	if (id !== undefined) ids.splice(to, 0, id)
	emit('change', sort.move(from, to))
}

const tree = inject(ParameterTreeContextKey, null)
const caseFits = computed(() => fitsInline(2, tree?.valueWidth.value ?? 0))

/** Rows in order, a case with what it comes to being one. */
const pairOf = (slots: readonly Slot[]) => {
	const rows: { slot: Slot; result?: Slot }[] = []
	for (let i = 0; i < slots.length; i++) {
		const slot = slots[i]!
		const next = slots[i + 1]
		if (slot.role === 'pattern' && next?.role === 'result' && caseFits.value) {
			rows.push({ slot, result: next })
			i++
		} else {
			rows.push({ slot })
		}
	}
	return rows
}

const linker = inject(LINKER, null)

/** Pressing it adds it, while opening its menu is only that. */
function addMissing(event: MouseEvent, argument: MissingArgument): void {
	if (event.type !== 'contextmenu') emit('change', argument.add())
}

const revealer = inject(REVEALER, null)
const returns = computed(() => props.slots.some(slot => slot.key === 'body'))

function revealNew(): void {
	const key = props.append?.key
	// A new binding has only a placeholder for a name.
	if (key !== undefined && revealer) {
		revealer.target.value = {
			path: props.parentPath === '' ? key : `${props.parentPath}/${key}`,
			rename: true,
		}
	}
}

// What is added is chosen, where a host has that and there is nothing it would be by itself.
const fillBlank = inject(BLANK_FILLER, null)

function addOneMore(event?: Event): void {
	if (!props.append) return
	const { key, choose } = props.append
	if (choose && key !== undefined && fillBlank !== null) {
		const from = event?.currentTarget ?? event?.target ?? document.activeElement
		if (from instanceof Element) {
			fillBlank(props.parentPath === '' ? key : `${props.parentPath}/${key}`, from)
			return
		}
	}
	// A function's parameter is one more for each call of it to give, which only what holds the
	// whole program can write.
	if (linker?.canAddParameter(props.parentPath)) linker.addParameter(props.parentPath)
	else emit('change', props.append.add())
	revealNew()
}

/** What adds a new one before `slot`, if it is one of what can grow. */
function inserterOf(slot: Slot): (() => void) | undefined {
	const { append } = props
	if (!append) return undefined
	const at =
		slot.key.startsWith('binding:') || slot.key === 'body'
			? props.slots.findIndex(other => other.key === slot.key)
			: slot.sort?.index
	if (at === undefined) return undefined
	return () => {
		// A new row has a place of its own, so that the others keep theirs.
		if (slot.sort !== undefined) ids.splice(at, 0, nextId++)
		emit('change', append.insert(at))
		revealNew()
	}
}

const pathOf = (slot: Slot): string =>
	props.parentPath === '' ? slot.key : `${props.parentPath}/${slot.key}`
</script>

<template>
	<template v-if="sections">
		<template v-for="(section, at) in sections" :key="section.title">
			<!-- Each kind of row is apart from the one before it: a line between, as between what a path is and how it is painted. -->
			<div v-if="at > 0" class="section-rule" />
			<!-- What a node is given is under no heading, where only something else of it has one. -->
			<h3 v-if="section.title !== ''" class="section">{{ section.title }}</h3>
			<AstSlots
				:slots="slots.filter(slot => section.keys.includes(slot.key))"
				:parentPath="parentPath"
				:missing="section.options ? (missing ?? []) : []"
				:append="section.append ? (append ?? null) : null"
				:noAddRow="noAddRow"
				:flows="flows"
				:read="read"
				:show="show"
				@change="emit('change', $event)"
			/>
		</template>
	</template>
	<template v-else>
	<template v-for="{ slot, result } in pairOf(before)" :key="slot.key">
		<AstCase
			v-if="result"
			:pattern="slot"
			:result="result"
			:parentPath="parentPath"
			:read="read"
			:show="show"
			@change="emit('change', $event)"
		/>
		<AstNode
			v-else
			:entry="slot"
			:path="pathOf(slot)"
			:insertBefore="inserterOf(slot)"
			:read="read"
			:show="show"
			@change="emit('change', $event)"
		/>
	</template>
	<InputArray
		v-if="sortable.length > 0"
		:modelValue="sortable"
		:itemKey="keyOf"
		sortable
		handleless
		@update:modelValue="onReorder"
	>
		<template #default="{ item }">
			<AstNode
				:entry="item"
				:path="pathOf(item)"
				:insertBefore="inserterOf(item)"
				:read="read"
				:show="show"
				@change="emit('change', $event)"
			/>
		</template>
	</InputArray>
	<AstNode
		v-for="slot in after"
		:key="slot.key"
		:entry="slot"
		:path="pathOf(slot)"
		:read="read"
		:show="show"
		@change="emit('change', $event)"
	/>
	<div v-if="append && noAddRow && !returns" class="end">
		<AstGapAdd @add="addOneMore" />
	</div>
	<!-- Around them, as a row is several elements and has no one of its own to be called anything. -->
	<div v-for="argument in addable" :key="`missing:${argument.name}`" class="adds">
		<ParameterTreeItem
			:label="argument.name"
			icon="mdi:plus"
			:menuItems="linker === null ? [] : missingMenuItems(linker, parentPath, argument.parameter)"
			@select="addMissing($event, argument)"
		/>
	</div>
	<div v-if="options.length > 0" class="adds">
		<ParameterTreeItem label="Add Option" icon="mdi:plus" @select="openOptions" />
	</div>
	<Popover
		v-if="optionsFrom !== null"
		:reference="optionsFrom"
		placement="bottom-start"
		:open="true"
		teleport=".TqViewport"
		@update:open="optionsFrom = $event ? optionsFrom : null"
	>
		<Menu :items="optionItems" @close="optionsFrom = null" />
	</Popover>
	<div v-if="append && !noAddRow" class="add-row adds">
		<ParameterTreeItem
			:label="`Add ${append.label}`"
			icon="mdi:plus"
			:arrow="flows ? 'dashed' : undefined"
			@select="addOneMore"
		>
			<template #labelEnd>
				<AstGapAdd @add="addOneMore" />
			</template>
		</ParameterTreeItem>
	</div>
	</template>
</template>

<style scoped>
/*
 * What the rows under it are, which is said once and quietly: a part of what is here, and no title
 * of it. From the edge, as a host's own headings are beside these, and not in line with the rows.
 */
.section {
	grid-column: 1 / -1;
	margin: 0;
	padding-inline: 3px;
	font: inherit;
	color: var(--tq-color-text-mute);
}
/* Between one kind of row and the next, from side to side. */
.section-rule {
	grid-column: 1 / -1;
	height: 0;
	margin-block: var(--tq-gap-control);
	border-top: 1px solid var(--tq-color-border);
}
/* Below the last row, where there is no row to hang it on. */
.end {
	position: relative;
	grid-column: 1 / -1;
	height: var(--tq-gap-related);
}
.end :deep(.AstGapAdd) {
	top: 0;
	left: 0;
}
/*
 * A row that adds something is a button, and a quiet one: it says so when it is reached for, over
 * all of it, its icon as much as its name.
 */
/* Not a box of its own: its row is one of the rows it is among. */
.adds {
	display: contents;
}
.adds :deep(.row) {
	/* From where the row itself begins, and not from the edge: what it is lit by when reached for
	   would otherwise go over the guide of what holds it, and hide where that turns in to it. */
	margin-left: calc(var(--depth) * var(--indent));
	padding-left: 0;
	border-radius: var(--tq-radius-input);
	color: var(--tq-color-text-mute);
	transition:
		background var(--tq-hover-transition-duration) ease,
		color var(--tq-hover-transition-duration) ease;
}
/* An arrow into it is from where the row begins, which is now its own left side. */
.adds :deep(.arrow) {
	left: calc(var(--indent) * -0.6);
}
.adds :deep(.row:hover) {
	background: var(--tq-color-input-hover);
	color: var(--tq-color-text);
}
.adds :deep(.row:hover .icon) {
	opacity: 1;
}
.adds :deep(.row:active) {
	background: var(--tq-color-input-active, var(--tq-color-input-hover));
}
/* It has no value to make room for, so its label goes on into that column. */
.add-row {
	display: contents;
}
.add-row :deep(.TqParameter) {
	grid-template-columns: minmax(0, 1fr);
}
.add-row :deep(.TqParameter > .input) {
	display: none;
}
/* The space a top row has above it, which it would lose for being first in this. */
.add-row:not(:first-child) :deep(.TqParameter.top) {
	margin-top: calc(var(--tq-gap-control) - var(--tq-gap-related));
}
</style>
