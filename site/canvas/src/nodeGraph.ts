/**
 * A let-block as a graph of nodes: each of what it binds is a node, what one refers to of the
 * others is a wire into it, and what the block comes to, which is its last, is where the graph
 * ends. Where a node is on screen is said by `^{graph-at: [x y]}` on what it is bound to, which says
 * nothing to its value. What is here is only what there is to show and what an edit comes to.
 * Drawing it is elsewhere.
 */

import {
	type AST,
	CallAST,
	type Env,
	evaluate,
	freeRefs,
	infer,
	LetAST,
	LitAST,
	MetaAST,
	nameOf,
	parse,
	print,
	pushLetFrame,
	RecordAST,
	SymAST,
	toAst,
	type TypeValue,
	VecAST,
	typeFits,
	calledType,
	unwrapLazy,
	spread,
	UNIT,
} from '@glisp/lang'
import { iconOf } from '@glisp/tweeq/icons'
import { readProgram } from '@glisp/tweeq/programSource'
import { pastedRows, reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { boundOnlyOf, layersVectorOf } from '@glisp/tweeq/structure'
import { substituted } from './place'
import { capitalCase, defaultFor, type NumberOptions, numberOptionsOf, nameOfType, saidOf, textOf, titleOf, viewOf } from '@glisp/tweeq/structure'

import { HEX, underCast, withWritten } from './cards'

export type Vec = readonly [number, number]

const BINDING = 'binding:'
/** What a block ends with, where that is something of its own with no name, as `(+ a 1)` of `{a = 10 (+ a 1)}`. */
export const BODY = 'body'
/** Where the graph ends: the node that what the block comes to goes into. It is no row of a program. */
export const RESULT = 'result'
/** The input of a node that is where one more goes, of what it takes any number of: no input yet, until a wire is put on it. */
export const MORE = 'more'
/** The input of a call that is what it calls, its head, which a function can be wired into. */
export const HEAD = 'head'
/** The one thing that goes into that node. */
export const RESULT_INPUT = 'result:value'
/** The metadata that says where a node is. */
const AT = 'graph-at'
/** The same for where the graph ends, on what the block ends with. */
const RESULT_AT = 'graph-result-at'

export const NODE_WIDTH = 200
export const HEADER_HEIGHT = 30
export const ROW_HEIGHT = 24
/** How large a node is that is only another name for something: a dot on a wire. */
export const ALIAS_SIZE = 18
const PADDING = 6
const COLUMN_GAP = 80
const ROW_GAP = 24

/** What is written out, to be changed where it shows: a number, a color, a truth, a text, or numbers side by side. */
export interface GraphField {
	readonly kind: 'number' | 'color' | 'boolean' | 'text' | 'vec' | 'bind'
	readonly value: number | string | boolean | readonly number[]
	/** What a number can be, by its type. */
	readonly options: NumberOptions
}

/** What is there that is neither another node nor written out to change: what it is, and not how it is written. */
export interface GraphChip {
	readonly label: string
	readonly icon: string | null
}

export interface GraphInput {
	/** The slot of the node's value that it is, as a path goes by it. */
	readonly key: string
	readonly label: string
	/** The node that it is, by referring to it and nothing more. */
	readonly from: string | null
	/** As it is written, where it is not only another node. */
	readonly text: string | null
	/** What it wants, or what is there if nothing says what it wants. A host colors its port by it. */
	readonly type: TypeValue | null
	/** What is written there, if it is written out, to change it by. */
	readonly field: GraphField | null
	/** What is there otherwise, as an inspector says it: `(path.d "")` is Path Data. */
	readonly chip: GraphChip | null
	/** What goes in there now, written out, where it is something that is written: a number, a text, or vectors of them. */
	readonly comes: string | null
	/** Something is written there that is worked out, and is neither another node nor a value written out. */
	readonly nested: boolean
	/** It is one of those there can be any number of, as an element of a vector is, or what a function takes many of. */
	readonly grows: boolean
	/**
	 * What is spread into it, as `...v` is, each written out: it goes in as that many, one to a line.
	 * Null where it is one thing.
	 */
	readonly spread: readonly string[] | null
}

export interface GraphNode {
	/** As a path goes by it: `binding:` and its name, or `body`. */
	readonly key: string
	/** What it is bound as. What a block ends with may have none. */
	readonly name: string | null
	/** What it is: what it calls, as that is called on screen, or else the type of what is written there. */
	readonly title: string | null
	/** What it calls, as that is written, for a host to find an icon by. */
	readonly fn: string | null
	readonly icon: string | null
	readonly inputs: readonly GraphInput[]
	/**
	 * What it calls, where it is a call, as what goes into its head: another node of the block that is
	 * a function, wired into it, or what is written there. Null for what calls nothing.
	 */
	readonly head: { readonly from: string | null; readonly type: TypeValue | null } | null
	/** As it is written, where it has nothing going into it to show instead. */
	readonly text: string | null
	/** The same, if it is written out, to change it by. */
	readonly field: GraphField | null
	/** Or else what it is, where it has nothing going into it and is not written out. */
	readonly chip: GraphChip | null
	readonly at: Vec
	/** Where it is has been said, rather than worked out from what it is wired to. */
	readonly placed: boolean
	/** It is where the graph ends: what goes into it is what the block comes to. */
	readonly result: boolean
	/**
	 * It is only another name: for another node, as `x2 = x`, which is a dot the wire goes through,
	 * or for nothing yet, as `x2 = ()`, which is a dot for a wire to be put into.
	 */
	readonly alias: boolean
	/** What it comes to, as far as can be told without working it out. */
	readonly type: TypeValue | null
	/** What it comes to now, written out, where it is something that is written: what goes along a wire from it. */
	readonly comes: string | null
	/** It is a vector written out: what goes into it is what it holds, in order. */
	readonly vector: boolean
	/** One more can go into it, called this: an element of a vector, or one more of what a function takes any number of. */
	readonly more: string | null
}

export interface GraphEdge {
	readonly from: string
	readonly to: string
	/** The input of `to` that it goes into, or null for the node as a whole. */
	readonly input: string | null
}

export interface Graph {
	readonly nodes: readonly GraphNode[]
	readonly edges: readonly GraphEdge[]
}

/** Nothing is written there yet: `()`, which is what there is to fill. */
const isBlank = (ast: AST): boolean => ast.kind === 'lit' && ast.value === UNIT

/** Not known, or gone wrong, which would fit anything: nothing to go by. */
const isTold = (type: TypeValue | null): type is TypeValue =>
	type !== null && type.typeName !== '_' && type.typeName !== '!'

/**
 * `said`, or what is `given` there in its place where that is the same thing by another name: as a
 * point is two numbers, which is all that a function of any numbers says it takes or gives. What
 * goes through a function that takes many kinds is then what it is, at each end of it.
 */
function asGiven(said: TypeValue | null, given: TypeValue | null): TypeValue | null {
	if (!isTold(given) || given === said) return said
	if (!isTold(said)) return given
	// Only where it says more of itself than what was said does, which says nothing but what it is made of.
	if (!saysWhatItIs(given) || saysWhatItIs(said)) return said
	return typeFits(given, said) && typeFits(said, given) ? given : said
}

/**
 * Whether a type says what it is, past what it is made of: its name, or how it is drawn or told
 * apart. What is said of one node, as where it is put in a graph, is on its type too, and is nothing of the kind.
 */
const saysWhatItIs = (type: TypeValue): boolean =>
	(['name', 'hue', 'draw', 'label'] as const).some(key => type.meta?.get(key) !== undefined)

/** What a type is called on screen: what it says it is, or else its name, as words. */
function titleOfType(type: TypeValue | null, env: Env): string | null {
	if (!isTold(type)) return null
	const said = textOf(type.meta?.get('title'))
	if (said !== null) return said
	const name = nameOfType(type, env)
	return name === null ? null : capitalCase(name)
}

const bare = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)
const keyOf = (name: string): string => `${BINDING}${name}`
const nameOfKey = (key: string): string | null => (key.startsWith(BINDING) ? key.slice(BINDING.length) : null)

/**
 * What `ast` is, to show in place of how it is written: what it calls, by what that is called,
 * or what a name is the last part of, or else its type.
 */
function chipOf(ast: AST, env: Env, type: TypeValue | null): GraphChip {
	const view = viewOf(ast, env)
	const written = underCast(ast)
	// A name, or one thing of another by name, as `path.empty` is: its last part is what it is called.
	const code = print(written)
	const named = /^[^\s()[\]{}"]+$/.test(code) && written.kind !== 'lit' ? code.split(/[./]/).at(-1) : undefined
	const label = view.title ?? (named ? capitalCase(named) : null) ?? titleOfType(type, env) ?? 'Value'
	return { label, icon: iconOf(ast, env, isTold(type) ? type : null) }
}

/** More numbers than this are too many to be side by side in a node. */
const VEC_MOST = 4

/** What `ast` is to be changed by, if it is something written out, under what it is taken as. */
function fieldOf(ast: AST, type: TypeValue | null): GraphField | null {
	const written = underCast(ast)
	// A place, or any few numbers written out together, each to be changed beside the others.
	if (written.kind === 'vec' && written.elements.length >= 2 && written.elements.length <= VEC_MOST) {
		const numbers = written.elements.map(element => (element.kind === 'lit' && typeof element.value === 'number' ? element.value : null))
		return numbers.every(n => n !== null) ? { kind: 'vec', value: numbers as number[], options: {} } : null
	}
	if (written.kind !== 'lit') return null
	const { value } = written
	if (typeof value === 'number') return { kind: 'number', value, options: numberOptionsOf(type?.meta) }
	if (typeof value === 'boolean') return { kind: 'boolean', value, options: {} }
	// A key or a button is said by pressing it, as the type of what it is given says.
	if (typeof value === 'string' && textOf(type?.meta?.get('input')) === 'bind') return { kind: 'bind', value, options: {} }
	if (typeof value === 'string') return { kind: HEX.test(value) ? 'color' : 'text', value, options: {} }
	return null
}

/** What a block binds, each with the key a path goes by. */
function entriesOf(block: LetAST): readonly (readonly [key: string, name: string, value: AST])[] {
	return block.bindings.map(([name, value]) => [keyOf(name), name, value] as const)
}

/**
 * `block`, ending with what it comes to written out: a block that ends with what it binds last
 * comes to that, which is the same as ending by referring to it.
 */
function ended(block: LetAST): LetAST & { readonly body: AST } {
	if (block.body !== null) return block as LetAST & { readonly body: AST }
	const last = block.bindings.at(-1)
	return new LetAST(block.bindings, last === undefined ? parse('()') : new SymAST(last[0])) as LetAST & { readonly body: AST }
}

/** Where `ast` says it is, if it does. */
export function placeOf(ast: AST, key: string = AT): Vec | null {
	if (ast.kind !== 'meta') return null
	const said = ast.metadata.get(key)
	if (said?.kind !== 'vec' || said.elements.length !== 2) return null
	const [x, y] = said.elements.map(element => (element.kind === 'lit' && typeof element.value === 'number' ? element.value : null))
	return x == null || y == null ? null : [x, y]
}

/** `ast`, saying that it is at `at`, or saying nothing of where, with null. */
export function withPlace(ast: AST, at: Vec | null, key: string = AT): AST {
	const others = ast.kind === 'meta' ? ast.metadata.fields.filter(field => 'kind' in field || field[0] !== key) : []
	const fields = at === null ? others : [...others, [key, new VecAST(at.map(n => new LitAST(Math.round(n))))] as const]
	const expr = bare(ast)
	if (fields.length === 0) return expr
	return new MetaAST(new RecordAST(fields, ast.kind === 'meta' ? ast.metadata.optional : undefined), expr)
}

/** How tall a node is, with what goes into it each on a line. */
export function heightOf(node: Pick<GraphNode, 'inputs' | 'text'> & { readonly alias?: boolean; readonly more?: string | null }): number {
	if (node.alias) return ALIAS_SIZE
	// With a line more, under what goes into it, where one more goes.
	const rows = node.inputs.reduce((sum, input) => sum + linesOf(input), 0) + (node.text === null ? 0 : 1) + (node.more == null ? 0 : 1)
	return rows === 0 ? HEADER_HEIGHT : HEADER_HEIGHT + rows * ROW_HEIGHT + PADDING
}

/** Where a wire comes into a node: at the input it is for, or else at its top. */
export function inputPort(node: GraphNode, input: string | null): Vec {
	const [x, y] = node.at
	if (node.alias) return [x, y + ALIAS_SIZE / 2]
	// One more goes under all the rest, and under what it is written as, where it says that.
	const lines = node.inputs.reduce((sum, each) => sum + linesOf(each), 0)
	if (input === HEAD) return [x, y + HEADER_HEIGHT / 2]
	if (input === MORE) return [x, y + HEADER_HEIGHT + (lines + (node.text === null ? 0 : 1)) * ROW_HEIGHT + ROW_HEIGHT / 2]
	const index = input === null ? -1 : node.inputs.findIndex(({ key }) => key === input)
	if (index < 0) return [x, y + HEADER_HEIGHT / 2]
	// In the middle of the lines it takes, which is more than one where something is spread into it.
	const above = node.inputs.slice(0, index).reduce((sum, each) => sum + linesOf(each), 0)
	return [x, y + HEADER_HEIGHT + (above + linesOf(node.inputs[index]!) / 2) * ROW_HEIGHT]
}

/** Where a wire goes out of a node. */
export const outputPort = (node: GraphNode): Vec =>
	node.alias ? [node.at[0] + ALIAS_SIZE, node.at[1] + ALIAS_SIZE / 2] : [node.at[0] + NODE_WIDTH, node.at[1] + HEADER_HEIGHT / 2]

/** How wide a node is. */
export const widthOf = (node: Pick<GraphNode, 'alias'>): number => (node.alias ? ALIAS_SIZE : NODE_WIDTH)

/** Nothing, written out: what another name is for until something is wired into it. */
const isNothing = (ast: AST): boolean => ast.kind === 'lit' && print(ast) === '()'

/** A short way of writing what is too long to show whole. */
const TEXT_LIMIT = 40
const shortened = (text: string): string => (text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT - 1)}…` : text)

/**
 * Whether what a block ends with is a node of its own, with no name: anything but another node
 * referred to, a name from outside, or something written out, which go into where the graph ends.
 */
function endsWithNode(block: LetAST): boolean {
	if (block.body === null) return false
	return bare(block.body).kind !== 'sym' && fieldOf(block.body, null) === null
}

/** Where the end of the graph of `block` says it is. */
function resultPlaceOf(block: LetAST): Vec | null {
	if (block.body === null) return null
	return placeOf(block.body, RESULT_AT) ?? (endsWithNode(block) ? null : placeOf(block.body))
}

/** `to`, saying where the end of the graph is as `from`, which is a node itself, says it. */
function keepingEnd(from: AST, to: AST): AST {
	return withPlace(bare(to), placeOf(from, RESULT_AT), RESULT_AT)
}

/**
 * The graph of `block`, which is in `env`. A node that does not say where it is goes in a column
 * by how far it is from what refers to nothing, after those that it is made from.
 */
export function graphOf(block: LetAST, env: Env, expected: TypeValue | null = null): Graph {
	const inside = pushLetFrame(block, env)
	const own = endsWithNode(block)
	// What it binds, and what it ends with, if that is something of its own.
	const entries: readonly (readonly [key: string, name: string | null, value: AST])[] = [
		...entriesOf(block),
		...(own ? [[BODY, null, block.body!] as const] : []),
	]
	const names = new Set(block.bindings.map(([name]) => name))
	const edges: GraphEdge[] = []

	// What each node gives, going by what it is given: worked out along the wires, once for each.
	const given = new Map<string, TypeValue | null>()
	const typeOfNamed = (name: string, going: ReadonlySet<string>): TypeValue | null => {
		if (given.has(name)) return given.get(name)!
		const value = block.bindings.find(([other]) => other === name)?.[1]
		// One that comes back to itself says nothing more than it is written to.
		if (value === undefined || going.has(name)) return null
		const type = typeAs(value, new Set([...going, name]))
		given.set(name, type)
		return type
	}
	/** What is given at a place: what the node it is wired from gives, or what is written there comes to. */
	const givenAt = (ast: AST, at: Env, going: ReadonlySet<string>): TypeValue | null => {
		const written = bare(ast)
		const from = written.kind === 'sym' && names.has(written.name) ? typeOfNamed(written.name, going) : null
		return from ?? infer(ast, at)
	}
	/** What `value` gives: what it is written to, or what it is given where that is the same thing by another name. */
	const typeAs = (value: AST, going: ReadonlySet<string>): TypeValue | null =>
		viewOf(value, inside)
			.slots.filter(slot => !slot.absent)
			.reduce((type, slot) => asGiven(type, givenAt(slot.ast, slot.env, going)), infer(value, inside))

	const unplaced = entries.map(([key, name, value]) => {
		const view = viewOf(value, inside)
		const whole = bare(value)
		const found = new Set<string>()
		const wire = (from: string, input: string | null): void => {
			if (from === name) return
			found.add(from)
			edges.push({ from: keyOf(from), to: key, input })
		}
		const inputs = view.slots
			.filter(slot => !slot.absent)
			.map((slot): GraphInput => {
				const written = bare(slot.ast)
				// What is spread into it, as `...v` is, is wired from what it spreads, which goes in as many.
				const spreads = written.kind === 'spread' ? bare(written.expr) : null
				const named = spreads ?? written
				const direct = named.kind === 'sym' && names.has(named.name) && named.name !== name ? named.name : null
				if (direct !== null) wire(direct, slot.key)
				else for (const other of freeRefs(slot.ast).names) if (names.has(other)) wire(other, slot.key)
				const wanted = asGiven(isTold(slot.expected) ? slot.expected : null, givenAt(slot.ast, slot.env, new Set(name === null ? [] : [name])))
				return {
					key: slot.key,
					label: titleOf(slot),
					from: direct === null ? null : keyOf(direct),
					text: direct === null ? shortened(saidOf(written, slot.env)) : null,
					type: wanted,
					field: fieldOf(slot.ast, wanted),
					chip: direct === null && fieldOf(slot.ast, wanted) === null ? chipOf(slot.ast, slot.env, wanted) : null,
					comes: comesOf(slot.ast, slot.env),
					nested: direct === null && fieldOf(slot.ast, wanted) === null && !isBlank(written),
					grows: slot.sort !== undefined || spreads !== null,
					spread: spreads === null ? null : spreadOf(written.kind === 'spread' ? written.expr : written, slot.env),
				}
			})
		// What it calls, as another node of the block, goes into its head.
		const called = whole.kind === 'call' ? bare(whole.head) : null
		const calls = called?.kind === 'sym' && names.has(called.name) && called.name !== name ? called.name : null
		if (calls !== null) wire(calls, HEAD)
		// What it refers to that is in none of what goes into it, or itself.
		for (const other of freeRefs(value).names) if (names.has(other) && !found.has(other)) wire(other, null)
		// What it gives is what it was given, where that is the same thing: a point, of points added up.
		const type = name === null ? typeAs(value, new Set()) : typeOfNamed(name, new Set())
		const more = moreOf(value, inside)?.label ?? null
		const grows = more !== null || whole.kind === 'vec'
		return {
			key,
			name,
			title: view.title ?? titleOfType(type, inside),
			fn: view.head === null ? null : print(view.head.ast),
			// The icon its row has in a list, as a number has that of numbers.
			icon: view.icon ?? iconOf(value, inside),
			inputs,
			head:
				whole.kind === 'call' && view.head !== null
					? { from: calls === null ? null : keyOf(calls), type: calls === null ? infer(whole.head, inside) : typeOfNamed(calls, new Set(name === null ? [] : [name])) }
					: null,
			// What has nothing in it yet of what it takes any number of, as `[]` or `(+)`, is said by
			// where one more goes: written out again under its title, it would only say that twice.
			text: inputs.length === 0 && !grows ? shortened(saidOf(whole, inside)) : null,
			field: inputs.length === 0 && !grows ? fieldOf(value, type) : null,
			chip: inputs.length === 0 && !grows && fieldOf(value, type) === null ? chipOf(value, inside, type) : null,
			said: placeOf(value),
			result: false,
			// Only another name for a node of the block, or for nothing so far.
			alias: (whole.kind === 'sym' && names.has(whole.name) && whole.name !== name) || isNothing(whole),
			type,
			comes: comesOf(value, inside),
			vector: whole.kind === 'vec',
			more,
		}
	})

	// Where it ends: what the block comes to goes into this, as the one thing it takes, which is
	// wanted as the block is where it is.
	const { body } = ended(block)
	const written = bare(body)
	const direct = own ? BODY : written.kind === 'sym' && names.has(written.name) ? keyOf(written.name) : null
	if (direct !== null) edges.push({ from: direct, to: RESULT, input: RESULT_INPUT })
	const came = givenAt(body, inside, new Set())
	const wanted = isTold(expected) ? expected : came
	unplaced.push({
		key: RESULT,
		name: null,
		title: 'Result',
		fn: null,
		icon: null,
		inputs: [
			{
				key: RESULT_INPUT,
				label: titleOfType(wanted, inside) ?? 'Value',
				from: direct,
				text: direct === null ? shortened(saidOf(written, inside)) : null,
				type: wanted,
				field: direct === null ? fieldOf(body, wanted) : null,
				chip: direct === null && fieldOf(body, wanted) === null ? chipOf(body, inside, wanted) : null,
				comes: comesOf(body, inside),
				nested: false,
				grows: false,
				spread: null,
			},
		],
		text: null,
		field: null,
		chip: null,
		head: null,
		said: resultPlaceOf(block),
		result: true,
		alias: false,
		type: came,
		comes: comesOf(body, inside),
		vector: false,
		more: null,
	})

	// How far each is from what is made from nothing, going along the wires.
	const depths = new Map<string, number>()
	const depthOf = (key: string, going: ReadonlySet<string>): number => {
		const known = depths.get(key)
		if (known !== undefined) return known
		if (going.has(key)) return 0
		const within = new Set([...going, key])
		const depth = Math.max(-1, ...edges.filter(({ to }) => to === key).map(({ from }) => depthOf(from, within))) + 1
		depths.set(key, depth)
		return depth
	}
	const fallen = new Map<number, number>()
	const nodes = unplaced.map(({ said, ...node }): GraphNode => {
		const depth = depthOf(node.key, new Set())
		const top = fallen.get(depth) ?? 0
		fallen.set(depth, top + heightOf(node) + ROW_GAP)
		return { ...node, at: said ?? [depth * (NODE_WIDTH + COLUMN_GAP), top], placed: said !== null }
	})
	return { nodes, edges }
}

/** `block` with what it holds at `key` now `value`: what it comes to, for where it ends. */
function withEntry(block: LetAST, key: string, value: AST): LetAST {
	if (key === BODY || key === RESULT) return new LetAST(block.bindings, value)
	const name = nameOfKey(key)
	return new LetAST(
		block.bindings.map(binding => (binding[0] === name ? ([binding[0], value] as const) : binding)),
		block.body
	)
}

const entryOf = (block: LetAST, key: string): AST | undefined =>
	key === BODY || key === RESULT ? ended(block).body : entriesOf(block).find(([other]) => other === key)?.[2]

/** `block`, with each node of `places` saying that it is there. Where it ends says so on what the block ends with. */
export function withNodesAt(block: LetAST, places: ReadonlyMap<string, Vec>): LetAST {
	return [...places].reduce((next, [key, at]) => {
		const value = entryOf(next, key)
		if (value === undefined) return next
		if (key !== RESULT) return withEntry(next, key, withPlace(value, at))
		// What is not a node itself said where the end was as a node says where it is, once.
		const cleared = endsWithNode(next) ? value : withPlace(value, null)
		return withEntry(next, key, withPlace(cleared, at, RESULT_AT))
	}, block)
}

/**
 * `block` with what `text` binds as more nodes, after the one at `after`, each under a name that is
 * free: one of them that referred to another of them refers to the copy of it, so that what was
 * wired together is still, and what they were wired to from outside they still are. Each is where
 * `place` says, by where it said it was and which of them it is, or where it said, with null.
 */
export function withNodesPasted(
	block: LetAST,
	env: Env,
	text: string,
	after: string | null,
	place: (was: Vec | null, index: number) => Vec | null
): { readonly block: LetAST; readonly keys: readonly string[] } | null {
	const reading = readProgram(text)
	if (!('ast' in reading)) return null
	const clip = reading.ast
	const names = [
		...boundOnlyOf(clip).map(([name]) => name),
		...(layersVectorOf(clip)?.vector.elements ?? []).flatMap(element => nameOf(element) ?? []),
	]
	const pasted = pastedRows(block, env, after, text)
	if (pasted === null || pasted.ast.kind !== 'let' || pasted.paths.length !== names.length) return null
	const keys = pasted.paths
	const copies = new Map(names.flatMap((name, i) => (keyOf(name) === keys[i] ? [] : [[name, new SymAST(nameOfKey(keys[i]!) ?? name) as AST] as const])))
	const next = keys.reduce((next, key, i) => {
		const value = entryOf(next, key)
		if (value === undefined) return next
		const wired = substituted(value, copies)
		const at = place(placeOf(wired), i)
		return withEntry(next, key, at === null ? wired : withPlace(wired, at))
	}, pasted.ast)
	return { block: next, keys }
}

/** Whether what is at `key` is made from what is at `from`, however far back. */
function dependsOn(graph: Graph, key: string, from: string, seen = new Set<string>()): boolean {
	if (key === from) return true
	if (seen.has(key)) return false
	seen.add(key)
	return graph.edges.some(edge => edge.to === key && dependsOn(graph, edge.from, from, seen))
}

/** `value` with what is in its slot `input` now `child`, or all of it with null, keeping what it says of itself. */
function withInput(value: AST, inside: Env, input: string | null, child: (was: AST, env: Env) => AST): AST | null {
	if (input === null || input === RESULT_INPUT) {
		const next = child(bare(value), inside)
		return value.kind === 'meta' ? new MetaAST(value.metadata, next) : next
	}
	if (input === HEAD) {
		const call = bare(value)
		if (!(call instanceof CallAST)) return null
		const next = new CallAST(child(bare(call.head), inside), call.args, call.kwargs)
		return value.kind === 'meta' ? new MetaAST(value.metadata, next) : next
	}
	const slot = viewOf(value, inside).slots.find(({ key }) => key === input)
	if (slot === undefined) return null
	const next = child(bare(slot.ast), slot.env)
	return slot.replace(slot.ast.kind === 'meta' ? new MetaAST(slot.ast.metadata, next) : next)
}

/**
 * The call `value` with `given` as its argument `arg`: in place of what is written there, or as one
 * more after the last, where it takes any number and none is written yet, as `(+)` does.
 */
function withArgument(value: AST, inside: Env, arg: number, given: AST): AST | null {
	const written = withInput(value, inside, `arg${arg}`, () => given)
	if (written !== null) return written
	// A vector is given it as one more of what it holds, at the end.
	const held = bare(value)
	if (held instanceof VecAST && arg === held.elements.length) {
		const next = new VecAST([...held.elements, given])
		return value.kind === 'meta' ? new MetaAST(value.metadata, next) : next
	}
	const call = bare(value)
	if (!(call instanceof CallAST) || arg !== call.args.length) return null
	const next = new CallAST(call.head, [...call.args, given], call.kwargs)
	return value.kind === 'meta' ? new MetaAST(value.metadata, next) : next
}

/** `block` with what it ends with, which is a node with no name, bound as `called`, and ending with `body`. */
function withEndNamed(block: LetAST, called: string, body: AST): LetAST {
	return new LetAST([...block.bindings, [called, withPlace(block.body!, null, RESULT_AT)]], keepingEnd(block.body!, body))
}

/**
 * `block` ending by referring to what it ended with, which had no name and is now called `name`:
 * a node like any other, wired into where the graph ends. Null if it ended with no such thing.
 */
export function withBodyNamed(block: LetAST, name: string): LetAST | null {
	return endsWithNode(block) ? withEndNamed(block, name, new SymAST(name)) : null
}

/**
 * `block` with the node `from` wired into the input `input` of the node `to`, or into it as a
 * whole with null: it refers to that by name. Into where the graph ends, the block comes to it,
 * and what it ended with that had no name is called `called`, to go on being there. Null if it
 * cannot be, as a node cannot be made from what is made from it.
 */
export function connected(block: LetAST, env: Env, from: string, to: string, input: string | null, called?: string): LetAST | null {
	const name = nameOfKey(from)
	const value = entryOf(block, to)
	if (name === null || value === undefined || dependsOn(graphOf(block, env), from, to)) return null
	// Onto where one more goes: there is one more, and it is the node the wire comes from.
	if (input === MORE) {
		const inside = pushLetFrame(block, env)
		const grown = moreOf(value, inside)?.add()
		if (grown === undefined) return null
		const before = new Set(viewOf(value, inside).slots.map(({ key }) => key))
		const added = viewOf(grown, inside).slots.find(({ key }) => !before.has(key))
		const next = added === undefined ? null : withInput(grown, inside, added.key, () => new SymAST(name))
		return next === null ? null : withEntry(block, to, next)
	}
	if (to === RESULT && endsWithNode(block)) return called === undefined ? null : withEndNamed(block, called, new SymAST(name))
	// What was spread there goes on being spread, from what it is wired from now.
	const next = withInput(value, pushLetFrame(block, env), to === RESULT ? RESULT_INPUT : input, was =>
		bare(was).kind === 'spread' ? spread(new SymAST(name)) : new SymAST(name)
	)
	return next === null ? null : withEntry(block, to, next)
}

/**
 * What a call is given one more of, where something is spread into it: what it takes any number of,
 * as it starts, called what that is. An inspector says nothing of what it takes there, as which
 * argument is which is only known by working out what is spread, but there is still one more to give.
 */
function moreOfSpread(value: AST, env: Env): { readonly label: string; add(): AST } | null {
	const call = bare(value)
	if (call.kind !== 'call' || !call.args.some(arg => arg.kind === 'spread')) return null
	const type = calledType(call, env)
	const shape = type === null ? null : unwrapLazy(type).shape
	if (shape?.kind !== 'function' || shape.variadicTail === undefined) return null
	const tail = shape.variadicTail
	return {
		// Called what an inspector calls it, where nothing is spread: as that says what it is for.
		label: viewOf(new CallAST(call.head, [], call.kwargs), env).append?.label ?? capitalCase(shape.variadicName ?? 'values'),
		add() {
			const grown = new CallAST(call.head, [...call.args, defaultFor(tail, env)], call.kwargs)
			return value.kind === 'meta' ? new MetaAST(value.metadata, grown) : grown
		},
	}
}

/** What adds one more of what a node takes any number of, if it takes any number of anything. */
const moreOf = (value: AST, env: Env): { readonly label: string; add(): AST } | null =>
	viewOf(value, env).append ?? moreOfSpread(value, env)

/** `block` with one more of what the node `key` takes any number of, as it starts: as "Add" does in an inspector. */
export function grown(block: LetAST, env: Env, key: string): LetAST | null {
	const value = entryOf(block, key)
	const next = value === undefined ? undefined : moreOf(value, pushLetFrame(block, env))?.add()
	return next === undefined ? null : withEntry(block, key, next)
}

/** What is spread, each of it written out: one, if it is no vector, as it then goes in as itself. */
function spreadOf(ast: AST, env: Env): readonly string[] {
	const { value } = evaluate(ast, env)
	const each = Array.isArray(value) ? value : [value]
	return each.map(one => {
		const text = isPlain(one) ? print(toAst(typeof one === 'number' ? Number(one.toFixed(COMES_DIGITS)) : one, env)) : ''
		return shortened(text)
	})
}

/** How many lines what goes into a node takes: one, or one for each of what is spread into it. */
export const linesOf = (input: Pick<GraphInput, 'spread'>): number => Math.max(1, input.spread?.length ?? 1)

/** How many digits past the point a number that goes along a wire is said to. */
const COMES_DIGITS = 3
/** As long as what a value is written as is said, before it is cut short. */
const COMES_LIMIT = 80

/** What `ast` comes to now, written out for someone to read, if it is something that is written. */
function comesOf(ast: AST, env: Env): string | null {
	const { value } = evaluate(ast, env)
	if (!isPlain(value)) return null
	const rounded = (each: unknown): unknown =>
		typeof each === 'number' ? Number(each.toFixed(COMES_DIGITS)) : Array.isArray(each) ? each.map(rounded) : each
	const text = print(toAst(rounded(value), env))
	return text.length > COMES_LIMIT ? `${text.slice(0, COMES_LIMIT - 1)}…` : text
}

const isPlain = (value: unknown): boolean =>
	typeof value === 'number' ||
	typeof value === 'string' ||
	typeof value === 'boolean' ||
	(Array.isArray(value) && value.every(isPlain))

/** What `ast` came to, written out, where that can be written, or else what `expected` is when nothing is given. */
function writtenOut(ast: AST, env: Env, expected: TypeValue | null): AST {
	// What was spread is still spread, written out: as many as it was.
	const said = bare(ast)
	if (said.kind === 'spread') return spread(writtenOut(said.expr, env, null))
	const came = evaluate(ast, env).value
	return isPlain(came) ? toAst(came, env) : defaultFor(expected, env)
}

/**
 * `block` with nothing wired into the input `input` of the node `to`: it is what it came to,
 * written out, where that can be written, or else what is there when nothing is given. With the
 * wire into where the graph ends taken off, that is wanted as `wanted`, and what the block ended
 * with that had no name is called `called`.
 */
export function disconnected(
	block: LetAST,
	env: Env,
	to: string,
	input: string | null,
	wanted: TypeValue | null = null,
	called?: string
): LetAST | null {
	const value = entryOf(block, to)
	if (value === undefined) return null
	const inside = pushLetFrame(block, env)
	if (to === RESULT && endsWithNode(block)) return called === undefined ? null : withEndNamed(block, called, writtenOut(bare(value), inside, wanted))
	const expected =
		to === RESULT ? wanted : input === null ? null : (viewOf(value, inside).slots.find(({ key }) => key === input)?.expected ?? null)
	// What it called goes on being called, written out where it is, as it can be written as it was.
	const inlined = (was: AST): AST => {
		const named = was.kind === 'sym' ? block.bindings.find(([other]) => other === was.name)?.[1] : undefined
		return named === undefined ? was : withPlace(named, null)
	}
	const next = withInput(value, inside, to === RESULT ? RESULT_INPUT : input, (was, at) => (input === HEAD ? inlined(was) : writtenOut(was, at, expected)))
	return next === null ? null : withEntry(block, to, next)
}

/**
 * `block` with what is in the input `input` of the node at `key` a node of its own, called
 * `name` and put at `at`, which that input then refers to. Null if it is only another node already.
 */
export function withInputExtracted(block: LetAST, env: Env, key: string, input: string, name: string, at: Vec): LetAST | null {
	const entry = entryOf(block, key)
	if (entry === undefined) return null
	const taken: AST[] = []
	const next = withInput(entry, pushLetFrame(block, env), input, was => {
		taken.push(was)
		return new SymAST(name)
	})
	const [written] = taken
	if (next === null || written === undefined) return null
	if (written.kind === 'sym' && block.bindings.some(([other]) => other === written.name)) return null
	const now = withEntry(block, key, next)
	// Before what it goes into, as what a thing is made from is read before it.
	const before = key === BODY || key === RESULT ? now.bindings.length : now.bindings.findIndex(([other]) => keyOf(other) === key)
	const bindings = [...now.bindings.slice(0, before), [name, withPlace(written, at)] as const, ...now.bindings.slice(before)]
	return new LetAST(bindings, now.body)
}

/**
 * `block` with a node on the wire `edge`: `value`, called `name` and put at `at`, takes what the
 * wire came from as its argument `arg`, and what the wire went into takes it instead.
 */
export function withNodeOnWire(block: LetAST, env: Env, edge: GraphEdge, name: string, value: AST, arg: number, at: Vec): LetAST | null {
	const from = nameOfKey(edge.from)
	if (from === null || entryOf(block, edge.to) === undefined) return null
	const taking = withArgument(value, pushLetFrame(block, env), arg, new SymAST(from))
	if (taking === null) return null
	// After what it is made from, and before what is made from it.
	const after = block.bindings.findIndex(([other]) => other === from)
	// What the block comes to is written out only where this would change it, by being last.
	const body = edge.to === RESULT || after === block.bindings.length - 1 ? ended(block).body : block.body
	const held = new LetAST([...block.bindings.slice(0, after + 1), [name, withPlace(taking, at)], ...block.bindings.slice(after + 1)], body)
	const next = withInput(entryOf(held, edge.to)!, pushLetFrame(held, env), edge.to === RESULT ? RESULT_INPUT : edge.input, () => new SymAST(name))
	return next === null ? null : withEntry(held, edge.to, next)
}

/** `block` with `value` bound as `name`, right after what is bound as `after`, or before what it comes to if nothing is. */
function withBound(block: LetAST, name: string, value: AST, after: string | null): LetAST {
	const at = after === null ? -1 : block.bindings.findIndex(([other]) => other === after)
	if (at < 0) return withNode(block, name, value, placeOf(value) ?? [0, 0])
	// What the block comes to is written out only where this would change it, by being last.
	const body = at === block.bindings.length - 1 ? ended(block).body : block.body
	return new LetAST([...block.bindings.slice(0, at + 1), [name, value], ...block.bindings.slice(at + 1)], body)
}

/**
 * `block` with another name, `name`, for the node `of`, as a dot at `at` that a wire from it goes
 * through: `name = of`. With null, it is a name for nothing yet, `name = ()`, to wire something into.
 */
export function withAlias(block: LetAST, name: string, of: string | null, at: Vec): LetAST | null {
	const from = of === null ? null : nameOfKey(of)
	if (of !== null && (from === null || entryOf(block, of) === undefined)) return null
	return withBound(block, name, withPlace(from === null ? parse('()') : new SymAST(from), at), from)
}

/**
 * `block` with another name on the wire `edge`, called `name` and put at `at`: it is what the wire
 * came from, and what the wire went into takes it by that name instead.
 */
export function withAliasOnWire(block: LetAST, env: Env, edge: GraphEdge, name: string, at: Vec): LetAST | null {
	const held = entryOf(block, edge.to) === undefined ? null : withAlias(block, name, edge.from, at)
	if (held === null) return null
	const next = withInput(entryOf(held, edge.to)!, pushLetFrame(held, env), edge.to === RESULT ? RESULT_INPUT : edge.input, () => new SymAST(name))
	return next === null ? null : withEntry(held, edge.to, next)
}

/**
 * `block` with a node that takes the node `from` as its argument `arg`: `value`, called `name` and
 * put at `at`, as a wire pulled out of `from` and let go of on nothing is given something to go into.
 */
export function withNodeTaking(block: LetAST, env: Env, from: string, name: string, value: AST, arg: number, at: Vec): LetAST | null {
	const source = nameOfKey(from)
	if (source === null || entryOf(block, from) === undefined) return null
	const taking = withArgument(value, pushLetFrame(block, env), arg, new SymAST(source))
	return taking === null ? null : withBound(block, name, withPlace(taking, at), source)
}

/**
 * `block` with a node that goes into the input `input` of the node `to`: `value`, called `name` and
 * put at `at`, as a wire pulled back out of an input is given something to come from. What the
 * block ended with that had no name is called `called`, where it is the end that takes it.
 */
export function withNodeInto(block: LetAST, env: Env, to: string, input: string | null, name: string, value: AST, at: Vec, called?: string): LetAST | null {
	if (entryOf(block, to) === undefined) return null
	// Before what it goes into, as what a thing is made from is read before it.
	const before = to === BODY || to === RESULT ? -1 : block.bindings.findIndex(([other]) => keyOf(other) === to)
	const placed = withPlace(value, at)
	const held = before < 0 ? withNode(block, name, value, at) : new LetAST([...block.bindings.slice(0, before), [name, placed], ...block.bindings.slice(before)], block.body)
	return connected(held, env, keyOf(name), to, input, called)
}

/**
 * `block` with what is written in the input `input` of the node at `key`, or as the node itself
 * with null, now `value`. Null if nothing is written out there.
 */
export function withValue(
	block: LetAST,
	env: Env,
	key: string,
	input: string | null,
	value: number | string | boolean | readonly number[]
): LetAST | null {
	const entry = entryOf(block, key)
	if (entry === undefined) return null
	if (input === null || key === RESULT) {
		const next = withWritten(entry, value)
		return next === null ? null : withEntry(block, key, next)
	}
	const slot = viewOf(entry, pushLetFrame(block, env)).slots.find(other => other.key === input)
	const next = slot === undefined ? null : withWritten(slot.ast, value)
	return next === null ? null : withEntry(block, key, slot!.replace(next))
}

/** `block` with `value` bound as `name` at `at`, before what it comes to, which stays that. */
export function withNode(block: LetAST, name: string, value: AST, at: Vec): LetAST {
	const placed = withPlace(value, at)
	if (block.body !== null || block.bindings.length === 0) return new LetAST([...block.bindings, [name, placed]], block.body)
	return new LetAST([...block.bindings.slice(0, -1), [name, placed], block.bindings.at(-1)!], null)
}

/**
 * `block` without the nodes at `keys`. Where it ends stays, as a block comes to something. An
 * input that one of them was wired into is left as taking a wire off leaves it, so that the node
 * it is of goes on being what it is, with what came into it written there.
 */
export function withoutNodes(block: LetAST, env: Env, keys: readonly string[], wanted: TypeValue | null = null): LetAST {
	// What it ends with, as a node with no name, leaves what it came to, for the block to come to.
	const from =
		keys.includes(BODY) && endsWithNode(block)
			? new LetAST(block.bindings, keepingEnd(block.body!, writtenOut(bare(block.body!), pushLetFrame(block, env), wanted)))
			: block
	const going = new Set(keys.filter(key => nameOfKey(key) !== null))
	if (going.size === 0) return from
	const cut = graphOf(from, env)
		.nodes.filter(({ key }) => !going.has(key))
		.flatMap(({ key, inputs }) => inputs.filter(({ from: source }) => source !== null && going.has(source)).map(input => [key, input.key] as const))
		.reduce<LetAST>((next, [to, input]) => disconnected(next, env, to, input, wanted) ?? next, from)
	const gone = new Set([...going].map(nameOfKey))
	return new LetAST(cut.bindings.filter(([name]) => !gone.has(name)), cut.body)
}

/** The block at `path` in `root`, with the env it is in, if a block is what is there. `''` is `root`. */
export function blockAt(
	root: AST,
	env: Env,
	path: string
): { readonly block: LetAST; readonly env: Env; /** What it is wanted as, where it is. */ readonly expected: TypeValue | null } | null {
	if (path === '') return root.kind === 'let' ? { block: root, env, expected: null } : null
	const slot = reach(root, env, path)?.chain.at(-1)
	const block = slot === undefined ? null : bare(slot.ast)
	return slot !== undefined && block instanceof LetAST ? { block, env: slot.env, expected: slot.expected } : null
}

/** The row of the block that `row` is, or is nearest in, if it is in one. */
export function blockAround(root: AST, env: Env, row: string): string | null {
	const keys = row.split('/')
	for (let upTo = keys.length; upTo > 0; upTo--) {
		const path = keys.slice(0, upTo).join('/')
		if (blockAt(root, env, path) !== null) return path
	}
	return null
}

/** `root` with the block at `path` now `next`. */
export function withBlockAt(root: AST, env: Env, path: string, next: LetAST): AST | null {
	if (path === '') return next
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (chain === undefined || slot === undefined) return null
	return withParent(chain, slot.replace(slot.ast.kind === 'meta' ? new MetaAST(slot.ast.metadata, next) : next))
}

/**
 * `root` with what is at `path` in a block of its own, bound as `name` and so what the block
 * comes to: a place for nodes, around what was there. Null if a block is there already.
 */
export function withBlockAround(root: AST, env: Env, path: string, name: string): AST | null {
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (chain === undefined || slot === undefined || bare(slot.ast).kind === 'let') return null
	const block = new LetAST([[name, bare(slot.ast)]], null)
	return withParent(chain, slot.replace(slot.ast.kind === 'meta' ? new MetaAST(slot.ast.metadata, block) : block))
}

/** The row of the node at `key` of the block at `path`. */
export const rowOfNode = (path: string, key: string): string => (path === '' ? key : `${path}/${key}`)
