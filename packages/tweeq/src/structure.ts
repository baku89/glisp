/**
 * How an AST looks as a GUI: which widget a node gets, what its children are,
 * and how to produce the new node when something changes. No Vue in here.
 *
 * Editing is immutable. Replacing a child returns a new parent that shares
 * everything else, so `Runtime` reuses what did not change, and undo is a matter
 * of keeping the old root.
 */

import {
	abstract,
	bodyFrame,
	FnAST,
	withoutMeta,
	isTypedHostFn,
	type AST,
	CallAST,
	calledType,
	callParameters,
	check,
	type Diagnostic,
	enterNode,
	fromRootTo,
	type Env,
	evaluate,
	expand,
	hide,
	infer,
	lit,
	isHidden,
	isPinned,
	isTypeValue,
	LetAST,
	LitAST,
	isKeySegment,
	keySegment,
	lookupBareName,
	named,
	nameOf,
	unnamed,
	MetaAST,
	parse,
	PathAST,
	pathTarget,
	shortestPath,
	withNamed,
	withPathsMoved,
	pin,
	print,
	pushLetFrame,
	RecordAST,
	SpreadAST,
	renameBindingIn,
	SymAST,
	resolveTypeSlot,
	toAst,
	argFits,
	literalValue,
	isOmittable,
	type TypeValue,
	typeFits,
	UNIT,
	readByName,
	unhide,
	unpin,
	unwrapLazy,
	withoutUnit,
	UNWRITTEN_RETURN,
	withTypeMeta,
	VecAST,
	COERCE,
	coerce,
	isCoerce,
} from '@glisp/lang'

import { choices, exposedMeta, hostEditors } from './choices'

/**
 * The slot that `keys` lead to from `ast`, going through those on the way as if they were not
 * there: what is done to it goes to what `ast` comes to be, and its key says the way there.
 */
export function slotAlong(ast: AST, env: Env, keys: readonly string[]): Slot | null {
	const [first, ...rest] = keys
	const slot = slotCalled(viewOf(ast, env), first!)
	if (slot === undefined || rest.length === 0) return slot ?? null
	const inner = slotAlong(slot.ast, slot.env, rest)
	if (inner === null) return null
	const { remove } = inner
	return {
		...inner,
		key: `${slot.key}/${inner.key}`,
		replace: child => slot.replace(inner.replace(child)),
		...(remove === undefined ? {} : { remove: () => slot.replace(remove()) }),
	}
}

/**
 * Whether a node is a group: a vector with names in it, or a block that comes to a vector, as
 * the program does that has things of its own to refer to.
 */
export const isGroup = (ast: AST): boolean => {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	if (bare.kind === 'let') return layersVectorOf(bare) !== null
	return bare.kind === 'vec' && bare.elements.some(element => nameOf(element) !== null)
}

/**
 * The slot of what `ast` is once gone into, where its type says by `holds` which parameter of a
 * call to it has what it is made from: a style has a path, an artboard what is on it. Null where
 * it is only what it is.
 */
export function heldSlotOf(ast: AST, env: Env): Slot | null {
	const call = ast.kind === 'meta' ? ast.expr : ast
	if (call.kind !== 'call') return null
	const held = textOf(infer(readByName(ast), env)?.meta?.get('holds'))
	if (held === null) return null
	const index = callParameters(call, enterNode(call, env))?.names.indexOf(held) ?? -1
	const keys = [`kw:${held}`, `arg${index}`]
	return viewOf(ast, env).slots.find(({ key }) => keys.includes(key)) ?? null
}

/** `ast` and each of what it holds in turn, with the keys gone through to get there. */
function heldChainOf(ast: AST, env: Env): { readonly node: AST; readonly env: Env; readonly through: readonly string[] }[] {
	const chain = [{ node: ast, env, through: [] as string[] }]
	for (;;) {
		const last = chain.at(-1)!
		const held = heldSlotOf(last.node, last.env)
		if (held === null) return chain
		chain.push({ node: held.ast, env: held.env, through: [...last.through, held.key] })
	}
}

/** Not known, or gone wrong, which would fit anything: nothing to go by. */
const isTold = (type: TypeValue | null): type is TypeValue =>
	type !== null && type.typeName !== '_' && type.typeName !== '!'

const isListType = (type: TypeValue): boolean => {
	const { kind } = unwrapLazy(type).shape
	return kind === 'vector' || kind === 'tuple'
}

/** Whether a type says one thing that goes there, and not any of several, as a union does. */
const saysOne = (type: TypeValue | null): type is TypeValue =>
	isTold(type) && unwrapLazy(type).shape.kind !== 'union'

/**
 * The slots of `ast` to list among layers, `whole` being the types shown whole, with what they
 * are made from under them. A vector of them lists all it holds, as a group does, and anything
 * else lists what is of them in it, as its parameters say or, where they say nothing, or that it
 * may be one of several things, as what is written there is. What only holds another, such as a style around a path, lists as that.
 */
export function listedSlots(ast: AST, env: Env, whole: readonly TypeValue[]): Slot[] {
	const { node, env: at, through } = heldChainOf(ast, env).at(-1)!
	const { slots } = viewOf(node, at)
	const isWhole = (type: TypeValue | null, lists = false): boolean =>
		isTold(type) && whole.some(shown => (!lists || isListType(shown)) && typeFits(type, shown))
	// What a call comes to may be a list of them, as places scattered are, but what it is given is
	// not what it holds: a count is no layer, however many layers come of it.
	const made = (node.kind === 'meta' ? node.expr : node).kind === 'call'
	const listed = isGroup(node) || (!made && isWhole(infer(readByName(node), at), true))
		? [...slots]
		: slots.filter(slot => isWhole(saysOne(slot.expected) ? slot.expected : infer(readByName(slot.ast), slot.env)))
	return through.length === 0 ? listed : listed.flatMap(({ key }) => slotAlong(ast, env, [...through, key]) ?? [])
}

/**
 * What a row among layers is called where it is not one of the program's own: the name it is given
 * where it stands, as `shape = (g)` given to a call is `shape`, or else the name it refers to, or
 * what makes it, past what only holds it.
 */
export function layerLabelOf(ast: AST, env: Env): string | null {
	const given = nameOf(ast)
	if (given !== null) return given
	const labels = heldChainOf(ast, env).map(({ node, env: at }) => {
		const bare = node.kind === 'meta' ? node.expr : node
		return bare.kind === 'sym' ? bare.name : (viewOf(node, at).head?.label ?? null)
	})
	return labels.reverse().find(label => label !== null) ?? null
}

/** A level of a path that no path can go by, for what has no name: `#` is not in a name. */
const UNREACHABLE = '#'

/**
 * What a program calls the vector of what it draws, which goes on being that with nothing in it:
 * what it comes to last, and so what it puts out when it is run with nothing to show it.
 */
export const MAIN = 'main'

/**
 * The row of all a program draws, among its layers: the vector itself, which what it holds is
 * listed under. It is no row to go to by a path, as what it holds is at the program's own level.
 */
export const MAIN_ROW = `binding:${MAIN}`

/** What holds the layers of `block`: a vector, or the vector a block comes to. */
export type Layered = LetAST | VecAST

/**
 * A program: a vector, of what it draws and what that goes by, each by name, or a block that
 * comes to one, as a program was before it could be only a vector.
 */
export type Program = LetAST | VecAST

/** Where what a program draws is worked out: inside its vector, which is the program itself or what a block comes to. */
export function layersEnvOf(program: Program, env: Env): Env {
	if (program.kind === 'vec') return enterNode(program, env)
	const inside = pushLetFrame(program, env)
	const vector = layersVectorOf(program)?.vector
	return vector === undefined ? inside : enterNode(vector, inside)
}

/** What a program only binds, which a vector has none of: all it names is among what it holds. */
export const boundOnlyOf = (program: Program): readonly (readonly [string, AST])[] => {
	if (program.kind === 'vec') return []
	const layered = layersVectorOf(program)
	return program.bindings.filter(([name]) => name !== layered?.name)
}

/** Whether `ast` is still a program, after what was done to it. */
export const isProgram = (ast: AST | null | undefined): ast is Program =>
	ast !== null && ast !== undefined && (ast.kind === 'let' || ast.kind === 'vec')


/**
 * The vector a block comes to, which holds its layers: what it ends with, or the last of its
 * bindings, as the program names what it draws (`main = [...]`). `name` is that binding's,
 * and `with` is the block holding another vector in its place.
 */
export function layersVectorOf<T extends LetAST | VecAST>(
	block: T
): { readonly vector: VecAST; readonly name: string | null; readonly with: (vector: VecAST) => T } | null {
	// A program that is a vector is the vector it draws, with what it only names among the rest.
	if (block.kind === 'vec') return { vector: block, name: null, with: vector => vector as T }
	if (block.body !== null) {
		return block.body.kind === 'vec'
			? { vector: block.body, name: null, with: vector => new LetAST(block.bindings, vector) as T }
			: null
	}
	const last = block.bindings.at(-1)
	if (last === undefined) return null
	const [name, value] = last
	const vector = value.kind === 'meta' ? value.expr : value
	if (vector.kind !== 'vec') return null
	// A vector of values is only that: what holds layers has names in it, or is called so.
	if (name !== MAIN && !vector.elements.some(element => nameOf(element) !== null)) return null
	return {
		vector,
		name,
		with: next =>
			new LetAST(
				[...block.bindings.slice(0, -1), [name, value.kind === 'meta' ? new MetaAST(value.metadata, next) : next] as const],
				null
			) as T,
	}
}

const elementsOf = (block: Layered): readonly AST[] =>
	block.kind === 'vec' ? block.elements : (layersVectorOf(block)?.vector.elements ?? [])

/** `block`, holding `elements` in its vector, which it comes to as its body if it has none. */
function withElements<T extends Layered>(block: T, elements: readonly AST[]): T {
	if (block.kind === 'vec') return new VecAST(elements) as T
	const layered = layersVectorOf(block)
	return (layered === null ? new LetAST(block.bindings, new VecAST(elements)) : layered.with(new VecAST(elements))) as T
}

/** The names of what the vector of `block` holds, in its order, once each. */
export function layersOf(block: Layered): string[] {
	return [...new Set(elementsOf(block).flatMap(element => nameOf(element) ?? []))]
}

/** What the vector of `block` holds as `name`, without its name, if anything. */
export function layerOf(block: Layered, name: string): AST | undefined {
	const element = [...elementsOf(block)].reverse().find(e => nameOf(e) === name)
	return element === undefined ? undefined : unnamed(element)
}

/**
 * `block`, holding `value` as `name` in its vector, which it comes to have if it has none:
 * first, in front of the rest, or else `before` the element at that place.
 */
export function withLayerAdded<T extends Layered>(block: T, name: string, value: AST, before = 0): T {
	const elements = elementsOf(block).slice()
	elements.splice(before, 0, named(name, value))
	return withElements(block, elements)
}

/** `block`, with what it holds by name in the order of `names`, and the rest where it was. */
export function withLayersOrdered<T extends Layered>(block: T, names: readonly string[]): T {
	const elements = elementsOf(block)
	const byName = new Map(elements.flatMap(e => (nameOf(e) === null ? [] : [[nameOf(e)!, e] as const])))
	const next = names.filter(name => byName.has(name))
	let at = 0
	const seen = new Set<string>()
	return withElements(
		block,
		elements.map(element => {
			const name = nameOf(element)
			if (name === null || seen.has(name)) return element
			seen.add(name)
			return byName.get(next[at++] ?? name)!
		})
	)
}

/** `block` without what it binds or holds as `name`. */
export function withoutBinding<T extends Layered>(block: T, name: string): T {
	const elements = elementsOf(block).filter(e => nameOf(e) !== name)
	if (block.kind === 'vec') return new VecAST(elements) as T
	const let_ = block as LetAST
	const layered = layersVectorOf(let_)
	const held: LetAST = layered === null ? let_ : layered.with(new VecAST(elements))
	if (layered?.name === name) return held as T
	return new LetAST(held.bindings.filter(([bound]) => bound !== name), held.body) as T
}

/** `element`, where it stands as `child`, keeping the name it had there. */
const keepingName = (element: AST, child: AST): AST => {
	const name = nameOf(element)
	return name === null || nameOf(child) === name ? child : named(name, child)
}

/** The widget for a node that a widget can edit directly. */
export type Editor =
	| {
			readonly kind: 'number'
			readonly value: number
			/** It decides what `random` gives, so it is there to be rolled, more than to be read. */
			readonly seed?: true
	  }
	| { readonly kind: 'string'; readonly value: string }
	/** The name of an icon, which is searched for rather than remembered. */
	| { readonly kind: 'icon'; readonly value: string }
	/** A key, keys held together, or a button of a gamepad, which is pressed to say it rather than typed. */
	| {
			readonly kind: 'bind'
			readonly value: string
			/** What is written for another bind, where that is more than the text of it. */
			rewrite?(bind: string): AST
	  }
	| { readonly kind: 'color'; readonly value: string }
	| {
			readonly kind: 'longText'
			readonly value: string
			/** What it is, which is all that shows of it until it is opened. */
			readonly label: string
			readonly icon?: string
			/** What it is written in, if its type says. */
			readonly language?: string
	  }
	| { readonly kind: 'boolean'; readonly value: boolean }
	/** Colors along a way, as a gradient has them. */
	| { readonly kind: 'ramp'; readonly value: Ramp }
	/** The keys of a curve of numbers. */
	| { readonly kind: 'curve'; readonly value: ReadonlyArray<Readonly<Record<string, unknown>>> }
	| {
			readonly kind: 'enum'
			readonly value: unknown
			readonly options: ReadonlyArray<unknown>
			/** One for each of the options, if its type says. */
			readonly icons?: readonly string[]
			/** The list of a host's the options are from, by name, which can be longer by the time it is picked from. */
			readonly from?: string
	  }
	| { readonly kind: 'unit' }
	/** A type, picked by name from those there are to pick from. */
	| {
			readonly kind: 'type'
			/** The name it goes by as it is written. */
			readonly value: string
			readonly options: readonly string[]
			/** What each of the options is called, and shown by. */
			readonly labels: readonly string[]
			readonly icons: readonly string[]
			/** The node, being of the type called `name`. */
			rewrite(name: string): AST
	  }

/** A position inside a node holding a child. */
export interface Slot {
	/** Not written yet: what it holds is what it comes to anyway, until it is edited. */
	readonly absent?: boolean
	/** Where its parameter is among a call's, if it is written by name or not at all. */
	readonly order?: number
	/** Stable among siblings, and what the slot is called on screen. */
	readonly key: string
	readonly label: string
	/** The name of the parameter it is for, or of the field it is, if it goes by one. */
	readonly parameter?: string
	readonly ast: AST
	readonly env: Env
	/** What this position wants, if anything says. */
	readonly expected: TypeValue | null
	/** The new parent, with this slot holding `child`. */
	replace(child: AST): AST
	/** The new parent without this slot, if it can go. */
	remove?(): AST
	/** What its parameter's type says of a number, if anything. */
	readonly numberOptions?: NumberOptions
	/** Whether `label` was written to be read, rather than being a parameter's name. */
	readonly labelled?: boolean
	/** What `^{doc}` on what it stands for says about it. */
	readonly doc?: string
	/** An icon of its own, rather than that of what it comes to. */
	readonly icon?: string
	/** What part it plays in what holds it, where that is more than being an argument. */
	readonly role?: SlotRole
	/** Set apart from the rows after it, by a line under it: what a pipe starts from, from its steps. */
	readonly apart?: boolean
	/** What has been worked out by the end of this part, for a pipe's steps. */
	readonly upTo?: AST
	/** Its place among the slots it can swap places with, if it has one. */
	readonly sort?: SlotSort
	/** The parameter that takes any number of arguments, as `...points` does, if it is one of them. */
	readonly variadic?: { readonly name: string; readonly label: string; readonly index: number }
	/** What to show while it is not being edited, in place of its value. */
	readonly display?: string
}

/** What can be said of a number, for its widget, as InputNumber's props do. */
export interface NumberOptions {
	readonly min?: number
	readonly max?: number
	readonly step?: number
	/** It is shown as this many times what it is, as a percentage is. */
	readonly scale?: number
	readonly prefix?: string
	readonly suffix?: string
	readonly leftIcon?: string
	/** `min` is only where a slider starts, and it can go below it, as a ratio can. */
	readonly clampMin?: false
	/** `max` is only where a slider ends, and it can go past it. */
	readonly clampMax?: false
	/** It is an angle in degrees, which can be brought within one turn. */
	readonly angle?: true
}

/**
 * The parts that are not like the others: what a call calls, what a match looks at,
 * what it looks for and what it then comes to, and the steps of a pipe.
 */
export type SlotRole = 'function' | 'subject' | 'pattern' | 'result' | 'step'

export interface SlotSort {
	readonly index: number
	readonly count: number
	/** The new parent, with the item at `from` moved to be at `to`. */
	move(from: number, to: number): AST
}

/** `items`, with the one at `from` moved to be at `to`. */
function moved<T>(items: readonly T[], from: number, to: number): T[] {
	const next = items.slice()
	const [item] = next.splice(from, 1)
	if (item !== undefined) next.splice(to, 0, item)
	return next
}

/**
 * What one item moving took `before` to `after`, as `[from, to]`, or null if
 * nothing moved.
 */
export function moveBetween<T>(
	before: readonly T[],
	after: readonly T[]
): [from: number, to: number] | null {
	const first = before.findIndex((item, i) => item !== after[i])
	if (first < 0) return null
	let last = before.length - 1
	while (before[last] === after[last]) last--
	return after[last] === before[first] ? [first, last] : [last, first]
}

const BINDING = 'binding:'

/**
 * The rows of `slots`, with the parameters not written among those written by name, each
 * where its parameter is: writing one leaves it where it is, the same row as before.
 */
export function rowsWithAbsent(slots: readonly Slot[], missing: readonly MissingArgument[]): Slot[] {
	const absent = missing.flatMap(({ slot }) => (slot === undefined ? [] : [slot]))
	const named = slots.filter(({ order }) => order !== undefined)
	return [
		...slots.filter(({ order }) => order === undefined),
		...[...named, ...absent].sort((a, b) => a.order! - b.order!),
	]
}

/** A parameter that a call could have, but does not. */
export interface MissingArgument {
	readonly name: string
	/** What the parameter is called in code, where `name` is what it is called on screen. */
	readonly parameter: string
	readonly expected: TypeValue | null
	/** It as a slot, if it comes to something as it is, which is written by being edited. */
	readonly slot?: Slot
	/**
	 * It is one of what can be said of something, as a label or a default is, rather than what a
	 * call is given: those are offered together from one row, so as not to be a row each.
	 */
	readonly option?: true
	/** What it is shown by where it is offered. */
	readonly icon?: string
	/** The new call, with this argument given its type's default. */
	add(): AST
	/** The new call, with this argument being `child`. */
	give(child: AST): AST
}

export interface NodeView {
	/**
	 * What is in it that is no row of it, but is gone to by its key all the same: the body of a
	 * function, which is edited as source where it is, and worked on by itself once gone into.
	 */
	readonly within?: readonly Slot[]
	/** What the node is called on screen, such as a call's head. */
	readonly title: string | null
	/** What a call calls: its first row when open, above the arguments. */
	readonly head: Slot | null
	/** What `^{label}` calls this node, in place of its slot's name. */
	readonly label: string | null
	/** What `min`, `max` and `step` in the node's metadata say of a number. */
	readonly numberOptions: NumberOptions
	/** A name for Tweeq's `Icon`, from `^{icon}` on the node itself. */
	readonly icon: string | null
	/** Set if a widget can edit this node directly. */
	readonly editor: Editor | null
	readonly slots: ReadonlyArray<Slot>
	/**
	 * The rows under headings, where they are of more than one kind, as a function has what is
	 * said of it, what it is given and what it gives: each by the keys of its rows, and whether what
	 * can be said or what can be added is offered under it.
	 */
	readonly sections?: ReadonlyArray<{
		readonly title: string
		readonly keys: readonly string[]
		readonly options?: true
		readonly append?: true
	}>
	/** What a cast is to, which says what it is, as a call's head does for a function. */
	readonly castTo?: { readonly label: string | null; readonly doc: string | null }
	readonly missing: ReadonlyArray<MissingArgument>
	/** The new node with one more element, for a form that can grow. */
	readonly append: {
		/** The key of the slot it adds, if that is known ahead. */
		readonly key?: string
		/** What it is for, where that is said. */
		readonly doc?: string
		readonly label: string
		/** What it adds is chosen from among what fits there, where a host has that, as nothing is it by itself. */
		readonly choose?: boolean
		add(): AST
		/** The new node with one more, before the one now at `at` of those that can grow. */
		insert(at: number): AST
	} | null
}

const LEAF: NodeView = {
	title: null,
	head: null,
	label: null,
	numberOptions: {},
	icon: null,
	editor: null,
	slots: [],
	missing: [],
	append: null,
}

/**
 * `min`, `max` and `step`, from metadata. A min and max out of order say nothing. `softMin` and
 * `softMax` are where a slider goes from and to, which can be typed or dragged past, and are what
 * it shows in place of `min` and `max`.
 */
export function numberOptionsOf(metadata: MetaAST['metadata'] | null | undefined): NumberOptions {
	const read = (key: string): number | undefined => {
		const field = metadata?.get(key)
		return field?.kind === 'lit' && typeof field.value === 'number'
			? field.value
			: undefined
	}
	const [hardMin, hardMax, step, scale] = [read('min'), read('max'), read('step'), read('scale')]
	const [softMin, softMax] = [read('softMin'), read('softMax')]
	const [min, max] = [softMin ?? hardMin, softMax ?? hardMax]
	const prefix = textOf(metadata?.get('prefix'))
	const suffix = textOf(metadata?.get('suffix'))
	// Not `icon`, which is the type's own, for the row.
	const leftIcon = textOf(metadata?.get('fieldIcon'))
	const ordered = min === undefined || max === undefined || min < max
	return {
		...(softMin === undefined ? {} : { clampMin: false as const }),
		...(softMax === undefined ? {} : { clampMax: false as const }),
		...(ordered && min !== undefined ? { min } : {}),
		...(ordered && max !== undefined ? { max } : {}),
		...(step !== undefined && step > 0 ? { step } : {}),
		...(scale !== undefined && scale !== 0 ? { scale } : {}),
		...(prefix === null ? {} : { prefix }),
		...(suffix === null ? {} : { suffix }),
		...(leftIcon === null ? {} : { leftIcon }),
		...(textOf(metadata?.get('input')) === 'angle' ? { angle: true as const } : {}),
	}
}

/** What the type wanted of an element of a vector says of a number at `index`, if anything. */
export function elementOptionsOf(expected: TypeValue | null, index: number): NumberOptions {
	const shape = expected === null ? null : unwrapLazy(expected).shape
	return shape?.kind === 'tuple'
		? numberOptionsOf(shape.elements[index]?.meta)
		: {}
}

/** Whether what `expected` is can also be taken hold of as a place, by a pad. */
export const isTranslatable = (expected: TypeValue | null): boolean =>
	textOf(expected?.meta?.get('input')) === 'translate'

/** Whether what `expected` is can also be turned, by a dial. */
export const isAngleInput = (expected: TypeValue | null): boolean =>
	textOf(expected?.meta?.get('input')) === 'angle'

/** Whether what `expected` is goes by a width and a height, which can be kept in ratio. */
export const isSizeInput = (expected: TypeValue | null): boolean =>
	textOf(expected?.meta?.get('input')) === 'size'

const PROPORTIONAL = 'proportional'

/** Whether the numbers of what `ast` comes to go together, by its own say or its type's. */
export function isProportional(ast: AST, env: Env): boolean {
	const said = infer(ast, env)?.meta?.get(PROPORTIONAL)
	return said?.kind === 'lit' && said.value === true
}

/**
 * `ast` with its numbers going together or not. It says so only if it has to: to stop
 * what it refers to from having them go together, and otherwise not at all.
 */
export function withProportional(ast: AST, env: Env, on: boolean): AST {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	const fields =
		ast.kind === 'meta'
			? ast.metadata.fields.filter(f => 'kind' in f || f[0] !== PROPORTIONAL)
			: []
	const optional = ast.kind === 'meta' ? ast.metadata.optional : undefined
	const wrapped = (all: typeof fields): AST =>
		all.length === 0 ? bare : new MetaAST(new RecordAST(all, optional), bare)
	const without = wrapped(fields)
	return isProportional(without, env) === on
		? without
		: wrapped([...fields, [PROPORTIONAL, lit(on)]])
}

/** Which element of the vector at `parent` is at `path`, if one is. */
export function elementAt(parent: string, path: string): number | null {
	const rest = path.startsWith(`${parent}/`) ? path.slice(parent.length + 1) : ''
	return /^\d+$/.test(rest) ? Number(rest) : null
}

/** What the numbers of a vector were in ratio to, and what that last made of them. */
export interface KeptRatio {
	readonly basis: readonly number[]
	readonly wrote: readonly number[]
}

/**
 * The numbers of a vector with the one at `index` come to `value` and the others
 * following. They go by where they were before this began, for as long as nothing else
 * has changed them, so that going through 0 or rounding does not lose the ratio. What
 * is 0 says nothing of a ratio, so the others then stay as they are.
 */
export function keepingRatio(
	kept: KeptRatio | null,
	now: readonly number[],
	index: number,
	value: number
): KeptRatio {
	const same =
		kept !== null &&
		kept.wrote.length === now.length &&
		kept.wrote.every((number, i) => number === now[i])
	const basis = same ? kept.basis : now
	const from = basis[index] ?? 0
	const by = from === 0 ? 1 : value / from
	return { basis, wrote: basis.map((number, i) => (i === index ? value : number * by)) }
}

/**
 * What a slot's number field goes by: what its position wants, and over that what
 * its node says or its type has brought along.
 */
export function numberOptionsAt(slot: Slot): NumberOptions {
	return {
		...slot.numberOptions,
		...numberOptionsOf(infer(slot.ast, slot.env)?.meta),
	}
}

/**
 * What is typed in a number's field, as code in its place: it has to read, and to come to a
 * number without a problem. A `=` in front of it is only a way to begin.
 */
export function expressionForNumber(
	text: string,
	env: Env,
	read: (ast: AST, env: Env) => { value: unknown; diagnostics: readonly Diagnostic[] }
): { ast: AST } | { problem: string } {
	let ast: AST
	try {
		ast = parse(text.replace(/^\s*=/, ''))
	} catch (error) {
		return { problem: (error as Error).message }
	}
	const { value, diagnostics } = read(ast, env)
	const failed = diagnostics.find(({ level }) => level === 'error')
	if (failed !== undefined) return { problem: failed.message }
	return typeof value === 'number' && Number.isFinite(value)
		? { ast }
		: { problem: 'that does not come to a number' }
}

/** A name in code as words: `topLeft` as `Top Left`, and `control1` as `Control 1`. */
export function capitalCase(name: string): string {
	return name
		.replace(/([a-z\d])([A-Z])/g, '$1 $2')
		.replace(/([a-zA-Z])(\d)/g, '$1 $2')
		.replace(/[-_]+/g, ' ')
		.replace(/(^|\s)([a-z])/g, (_, space: string, letter: string) => space + letter.toUpperCase())
}

/**
 * What a slot is to someone reading rather than writing: the label it was given, or else
 * its name as words. What is bound keeps its name, as that is what it is called.
 */
export const titleOf = (slot: Pick<Slot, 'key' | 'label' | 'labelled'>): string =>
	slot.labelled || slot.key.startsWith(BINDING) ? slot.label : capitalCase(slot.label)

export function textOf(ast: AST | undefined): string | null {
	return ast?.kind === 'lit' && typeof ast.value === 'string' ? ast.value : null
}

/** The metadata on what `name` is bound to, as seen from `env`. */
export function metadataOf(name: string, env: Env): MetaAST['metadata'] | null {
	for (let frame = env; frame !== null; frame = frame.parent) {
		const value =
			frame.bindings?.get(name)?.ast ??
			(frame.ast.kind === 'let'
				? frame.ast.bindings.find(([bound]) => bound === name)?.[1]
				: undefined)
		if (value !== undefined) {
			return value.kind === 'meta' ? value.metadata : null
		}
	}
	return null
}

/** How to show `ast`, which sits in `env` and is expected to be `expected`. */
export function viewOf(
	ast: AST,
	env: Env,
	wanted: TypeValue | null = null
): NodeView {
	const shown = viewOfItself(ast, env, wanted)
	const view = exposedMeta.size === 0 ? shown : withExposedMeta(shown, ast, env)
	// A host's own way of changing what is written here, where it has one.
	for (const editorOf of hostEditors) {
		const editor = editorOf(ast, env, wanted) as Editor | null
		if (editor !== null) return { ...view, editor }
	}
	return view
}

/** The key of a row that shows something said in a node's metadata starts with this, before the key there. */
export const META = 'meta:'

const exposedViews = new WeakMap<AST, WeakMap<object, WeakMap<NodeView, NodeView>>>()

/**
 * `view`, of `ast`, with a row for each thing a host has shown of its metadata that is said of
 * it: what is written there, or nothing yet, which is written by being filled as any empty place
 * is. Each is under its own heading, after what the node is given. Worked out once for a view.
 */
function withExposedMeta(view: NodeView, ast: AST, env: Env): NodeView {
	if (env === null || ast.kind === 'lit') return view
	let byEnv = exposedViews.get(ast)
	if (byEnv === undefined) exposedViews.set(ast, (byEnv = new WeakMap()))
	let byView = byEnv.get(env)
	if (byView === undefined) byEnv.set(env, (byView = new WeakMap()))
	const known = byView.get(view)
	if (known !== undefined) return known

	const shown = [...exposedMeta.values()].filter(each => each.applies(ast, env))
	let next = view
	if (shown.length > 0) {
		const [said, inner] = ast.kind === 'meta' ? [ast.metadata, ast.expr] : [null, ast]
		const fields = said?.fields ?? []
		const isOf = (field: (typeof fields)[number], key: string): boolean => !('kind' in field) && field[0] === key
		const saying = (kept: typeof fields): AST => (kept.length === 0 ? inner : new MetaAST(new RecordAST(kept, said?.optional), inner))
		const rows = shown.map((each): Slot => {
			const written = said?.get(each.key)
			return {
				key: `${META}${each.key}`,
				label: each.label,
				labelled: true,
				// By its name there, as what a call is given is by its parameter: so that it is
				// pointed at something as one of those is, with a pick whip.
				parameter: each.key,
				...(each.icon === undefined ? {} : { icon: each.icon }),
				...(each.doc === undefined ? {} : { doc: each.doc }),
				// Not said yet is an empty place, to be filled as one is.
				ast: written ?? lit(UNIT),
				env,
				expected: each.expected(env),
				// Filled with nothing, it is not said at all.
				replace: child =>
					child.kind === 'lit' && child.value === UNIT
						? saying(fields.filter(field => !isOf(field, each.key)))
						: saying(
								fields.some(field => isOf(field, each.key))
									? fields.map(field => (isOf(field, each.key) ? ([each.key, child] as const) : field))
									: [...fields, [each.key, child] as const]
							),
				...(written === undefined ? {} : { remove: () => saying(fields.filter(field => !isOf(field, each.key))) }),
			}
		})
		const sections = [...new Set(shown.map(each => each.section))].map(title => ({
			title,
			keys: shown.filter(each => each.section === title).map(each => `${META}${each.key}`),
		}))
		next = {
			...view,
			slots: [...view.slots, ...rows],
			// What it had before is first, under what headings it had, or under none.
			sections: [
				...(view.sections ?? [{ title: '', keys: view.slots.map(({ key }) => key), options: true as const, append: true as const }]),
				...sections,
			],
		}
	}
	byView.set(view, next)
	return next
}

/** How to show `ast` by what it is, before what is shown of its metadata. */
function viewOfItself(
	ast: AST,
	env: Env,
	wanted: TypeValue | null = null
): NodeView {
	const expected = memberOf(wanted, ast, env)
	if (isParameterType(ast, env)) return remembered(ast, env, null, () => viewOfParameterType(ast, env))
	if (isReturnType(ast, env)) return remembered(ast, env, null, () => ({ ...LEAF, editor: typeEditor(ast, env, name => new SymAST(name)) }))
	// Where a record is wanted and what is written can never be one, each part of the record is
	// there to be said, as it is with none of them said: saying one writes the record in its place.
	if (neverTheRecord(ast, env, wanted)) return remembered(ast, env, wanted, () => viewOfRecord(new RecordAST([]), env, wanted))
	switch (ast.kind) {
		case 'lit':
			return { ...LEAF, editor: editorOfValue(ast.value, wanted) }
		case 'call':
			return remembered(ast, env, null, () => viewOfCall(ast, env))
		case 'vec':
			return remembered(ast, env, expected, () => viewOfVec(ast, env, expected))
		case 'record':
			return remembered(ast, env, expected, () => viewOfRecord(ast, env, expected))
		case 'let':
			return letViewOf(ast, env)
		case 'meta':
			return remembered(ast, env, expected, () => viewOfMeta(ast, env, expected))
		case 'fn':
			return remembered(ast, env, null, () =>
				withAbout(viewOfFn(ast, env), ast, null, env, said => (said === null ? ast : new MetaAST(said, ast)))
			)
		default:
			return LEAF
	}
}

/**
 * Whether `ast` can never be the record that `wanted` is: a number or a text written out, as a
 * size left where a style now goes, or a name of nothing. What is worked out, or refers to
 * something, may come to one, and `()` is a place left for it.
 */
function neverTheRecord(ast: AST, env: Env, wanted: TypeValue | null): boolean {
	if (wanted === null || unwrapLazy(wanted).shape.kind !== 'record') return false
	if (ast.kind === 'lit') return ast.value !== UNIT && !wanted.fits(ast.value)
	return ast.kind === 'sym' && env !== null && lookupBareName(ast.name, env) === null
}

/** The key of a function's body, which is in it without being a row of it. */
export const BODY = 'body'

/** A function is edited as source, and its body can be gone to, as what it is for no call in particular. */
function viewOfFn(ast: FnAST, env: Env): NodeView {
	const { body } = ast
	if (body === null) return LEAF
	const slot: Slot = {
		key: BODY,
		label: RETURN,
		ast: body,
		env: bodyFrame(ast, env),
		expected: null,
		replace: child => new FnAST(ast.generics, ast.params, ast.returnType, child),
	}
	// What its types are read in, which is how a type there is known to be a parameter's.
	const signature: Env = { ast, parent: env, bindings: new Map() }
	// What it is given, each by its name: what is written there is its type.
	const params = ast.params.flatMap((param, i): Slot[] =>
		param.name === ''
			? []
			: [
					{
						key: `${PARAMETER}${i}`,
						label: param.name,
						parameter: param.name,
						ast: param.type,
						env: signature,
						expected: null,
						labelled: true,
						replace: child =>
							new FnAST(
								ast.generics,
								ast.params.map((other, at) => (at === i ? { ...other, type: child } : other)),
								ast.returnType,
								ast.body
							),
					},
				]
	)
	// One more is a number, called what no other is. A host that knows the whole program gives each call one too.
	const taken = new Set(ast.params.map(({ name }) => name))
	let name = 'value'
	for (let n = 2; taken.has(name); n++) name = `value${n}`
	const variadic = ast.params.findIndex(param => param.variadic)
	const grown = (at: number): AST =>
		new FnAST(
			ast.generics,
			[...ast.params.slice(0, at), { name, type: new SymAST('number') }, ...ast.params.slice(at)],
			ast.returnType,
			ast.body
		)
	const last = variadic < 0 ? ast.params.length : variadic
	// What it gives: as it is written, or else what its body is found to come to, until that is written.
	const written = ast.returnType !== UNWRITTEN_RETURN
	const returning = (type: AST): AST => new FnAST(ast.generics, ast.params, type, ast.body)
	const returns: Slot = {
		key: RETURNS,
		label: 'Type',
		labelled: true,
		ast: written ? ast.returnType : inferredReturn(ast, env),
		env: signature,
		expected: null,
		replace: returning,
		...(written ? { remove: () => returning(UNWRITTEN_RETURN) } : { absent: true }),
	}
	return {
		...LEAF,
		slots: [...params, returns],
		within: [slot],
		append: {
			key: `${PARAMETER}${last}`,
			label: 'Parameter',
			add: () => grown(last),
			insert: at => grown(Math.min(at, last)),
		},
	}
}

/** The key of the row for what a function gives. */
export const RETURNS = 'returns'

const inferredReturns = new WeakMap<FnAST, AST>()

/** What `fn` is found to give, as a type is written, for a function that does not say. The same node each time. */
function inferredReturn(fn: FnAST, env: Env): AST {
	let type = inferredReturns.get(fn)
	if (type === undefined) {
		const shape = infer(fn, env)?.shape
		// As the type reads, where that can be read back as one is written.
		let found: AST | null = null
		try {
			found = shape?.kind === 'function' ? parse(shape.returnType.typeName) : null
		} catch {
			found = null
		}
		inferredReturns.set(fn, (type = found ?? new SymAST('_')))
	}
	return type
}

/** Whether `ast` is what a function gives, written or found, in the frame its types are read in. */
const isReturnType = (ast: AST, env: Env): boolean =>
	env !== null &&
	env.ast.kind === 'fn' &&
	ast.kind === 'sym' &&
	(ast === inferredReturns.get(env.ast) || (ast === env.ast.returnType && ast !== UNWRITTEN_RETURN))

interface TypeChoices {
	readonly names: readonly string[]
	readonly labels: readonly string[]
	readonly icons: readonly string[]
}

const typeChoices = new WeakMap<object, TypeChoices>()

/** A type as it would be written to make one: `(: T ...)` or `(| A B)`, which is not worked out to see. */
const makesType = (ast: AST): boolean => {
	const inner = ast.kind === 'meta' ? ast.expr : ast
	return inner.kind === 'call' && inner.head.kind === 'sym' && (inner.head.name === ':' || inner.head.name === '|')
}

/**
 * The types there are to pick from in `env`, nearest first, each by its name: those a host gave,
 * and those a program makes of others. One that takes types, as `IO` does, is not one by itself.
 */
function typesIn(env: Env): TypeChoices {
	if (env === null) return { names: [], labels: [], icons: [] }
	const known = typeChoices.get(env)
	if (known !== undefined) return known
	const names: string[] = []
	const labels: string[] = []
	const icons: string[] = []
	const seen = new Set<string>()
	for (let frame: Env = env; frame !== null; frame = frame.parent) {
		for (const [name, { ast, env: bound }] of frame.bindings ?? []) {
			if (seen.has(name)) continue
			seen.add(name)
			const inner = ast.kind === 'meta' ? ast.expr : ast
			if (inner.kind !== 'host' && !makesType(ast)) continue
			const { value } = evaluate(inner, bound)
			if (!isTypeValue(value) || value.apply !== undefined || value.shape.kind === 'function') continue
			const about = ast.kind === 'meta' ? ast.metadata : null
			names.push(name)
			labels.push(textOf(about?.get('label')) ?? capitalCase(name))
			icons.push(textOf(value.meta?.get('icon')) ?? textOf(about?.get('icon')) ?? '')
		}
	}
	const found = { names, labels, icons }
	typeChoices.set(env, found)
	return found
}

/** How a type written as a name is picked: from those there are, with what is written if it is not one of them. */
function typeEditor(type: AST, env: Env, rewrite: (name: string) => AST): Editor | null {
	if (type.kind !== 'sym') return null
	const { names, labels, icons } = typesIn(env)
	const known = names.includes(type.name)
	return {
		kind: 'type',
		value: type.name,
		options: known ? names : [type.name, ...names],
		labels: known ? labels : [type.name, ...labels],
		icons: known ? icons : ['', ...icons],
		rewrite,
	}
}

/** What can be said of a function for people to read, in `^{...}` on it, and what each is called. */
const ABOUT_FUNCTION = [
	['label', 'Label'],
	['doc', 'Doc'],
	['icon', 'Icon'],
] as const

/** What each thing that can be said is shown by, where it is offered. */
const OPTION_ICONS = {
	label: 'mdi:label-outline',
	doc: 'mdi:text',
	icon: 'mdi:image-outline',
	default: 'mdi:backup-restore',
	min: 'mdi:arrow-collapse-left',
	max: 'mdi:arrow-collapse-right',
	step: 'mdi:stairs',
} as const

/** What the key of a row that says something of a function starts with. */
export const ABOUT = 'about:'

const typeNamed = (name: string, env: Env): TypeValue | null => resolveTypeSlot(new SymAST(name), env)

const iconTypes = new WeakMap<TypeValue, TypeValue>()

/** Text that is the name of an icon, as `(: string input: "icon")` is, which is found by searching. */
function iconType(env: Env): TypeValue | null {
	const text = typeNamed('string', env)
	if (text === null) return null
	let type = iconTypes.get(text)
	if (type === undefined) iconTypes.set(text, (type = withTypeMeta(text, new RecordAST([['input', lit('icon')]]))))
	return type
}

/**
 * `view`, of the function `fn`, with a row for each thing its metadata `said` says of it for people
 * to read, and each one it does not say there to be added. `rebuild` is the node with other metadata.
 */
function withAbout(
	view: NodeView,
	fn: FnAST,
	said: RecordAST | null,
	env: Env,
	rebuild: (said: RecordAST | null) => AST
): NodeView {
	if (fn.body === null) return view
	const fields = said?.fields ?? []
	const isOf = (field: (typeof fields)[number], key: string): boolean => !('kind' in field) && field[0] === key
	const having = (key: string, value: AST): AST =>
		rebuild(
			new RecordAST(
				fields.some(field => isOf(field, key))
					? fields.map(field => (isOf(field, key) ? ([key, value] as const) : field))
					: [...fields, [key, value] as const],
				said?.optional
			)
		)
	const lacking = (key: string): AST => {
		const rest = fields.filter(field => !isOf(field, key))
		return rebuild(rest.length === 0 ? null : new RecordAST(rest, said?.optional))
	}
	const slots: Slot[] = []
	const missing: MissingArgument[] = []
	for (const [key, label] of ABOUT_FUNCTION) {
		const value = said?.get(key)
		const text = key === 'icon' ? iconType(env) : typeNamed('string', env)
		if (value === undefined) {
			missing.push({
				name: label,
				parameter: key,
				option: true,
				icon: OPTION_ICONS[key],
				expected: text,
				// A label is what is read in place of a name, so it starts as something to read.
				add: () => having(key, lit(key === 'label' ? 'Function' : '')),
				give: child => having(key, child),
			})
		} else {
			slots.push({
				key: `${ABOUT}${key}`,
				label,
				labelled: true,
				ast: value,
				env,
				expected: text,
				replace: child => having(key, child),
				remove: () => lacking(key),
			})
		}
	}
	const given = view.slots.filter(({ key }) => key !== RETURNS)
	return {
		...view,
		slots: [...slots, ...view.slots],
		missing: [...view.missing, ...missing],
		sections: [
			{ title: 'About', keys: slots.map(({ key }) => key), options: true },
			{ title: 'Parameters', keys: given.map(({ key }) => key), append: true },
			{ title: 'Returns', keys: [RETURNS] },
		],
	}
}

/** Whether `ast` is written as the type of a parameter, in the frame a function's types are read in. */
const isParameterType = (ast: AST, env: Env): boolean =>
	env !== null && env.ast.kind === 'fn' && env.ast.params.some(param => param.type === ast)

/** What a parameter's type can say of it, as `(: T label: "Radius" min: 0)` does, and what each is called. */
const ANNOTATIONS = [
	['label', 'Label', 'text'],
	['doc', 'Doc', 'text'],
	['icon', 'Icon', 'text'],
	['default', 'Default', 'value'],
	['min', 'Min', 'number'],
	['max', 'Max', 'number'],
	['step', 'Step', 'number'],
] as const

/**
 * A parameter's type: what it is of, and what it says of the parameter for whoever calls the
 * function, each of which is a row, with those not said there to be added. Saying the first makes
 * `T` into `(: T ...)`, and taking away the last makes it `T` again.
 */
function viewOfParameterType(ast: AST, env: Env): NodeView {
	const derived = ast.kind === 'call' && ast.head.kind === 'sym' && ast.head.name === ':' && ast.args.length > 0 ? ast : null
	const base = derived === null ? ast : derived.args[0]!
	const written: ReadonlyMap<string, AST> = derived?.kwargs ?? new Map()
	const plain: NodeView =
		derived !== null
			? viewOfCall(derived, env)
			: ast.kind === 'call'
				? viewOfCall(ast, env)
				: ast.kind === 'vec'
					? viewOfVec(ast, env, null)
					: ast.kind === 'record'
						? viewOfRecord(ast, env, null)
						: LEAF
	const type = resolveTypeSlot(base, env)
	const isNumber = type !== null && typeof unwrapLazy(type).default === 'number'
	const wantedOf = (kind: 'text' | 'number' | 'value', key: string): TypeValue | null =>
		kind === 'value' ? type : key === 'icon' ? iconType(env) : typeNamed(kind === 'text' ? 'string' : 'number', env)
	const saying = (said: ReadonlyMap<string, AST>): AST => {
		const args = derived?.args ?? [base]
		return said.size === 0 && args.length === 1 ? base : new CallAST(new SymAST(':'), args, said.size === 0 ? undefined : said)
	}
	const having = (key: string, value: AST): AST => saying(new Map([...written, [key, value]]))
	const lacking = (key: string): AST => saying(new Map([...written].filter(([other]) => other !== key)))
	// A label starts as what the parameter would be called without one, to be written over.
	const name = env?.ast.kind === 'fn' ? env.ast.params.find(param => param.type === ast)?.name : undefined
	const startOf = (key: string, kind: 'text' | 'number' | 'value'): AST =>
		kind === 'text'
			? lit(key === 'label' && name !== undefined ? capitalCase(name) : '')
			: kind === 'value'
				? defaultFor(type, env)
				: lit(key === 'max' ? 100 : key === 'step' ? 1 : 0)
	const slots =
		derived === null
			? plain.slots
			: plain.slots.map((slot): Slot => {
					// What it is of stays, whatever else is said or not.
					if (slot.key === 'arg0') {
						const { remove: _, ...kept } = slot
						return { ...kept, label: 'Type', labelled: true }
					}
					const found = ANNOTATIONS.find(([key]) => slot.key === `kw:${key}`)
					if (found === undefined) return slot
					const [key, label, kind] = found
					return { ...slot, label, labelled: true, expected: wantedOf(kind, key), remove: () => lacking(key) }
				})
	const missing = ANNOTATIONS.filter(([key, , kind]) => !written.has(key) && (kind !== 'number' || isNumber)).map(
		([key, label, kind]): MissingArgument => ({
			name: label,
			parameter: key,
			option: true,
			icon: OPTION_ICONS[key],
			expected: wantedOf(kind, key),
			add: () => having(key, startOf(key, kind)),
			give: child => having(key, child),
		})
	)
	// What it is of is picked by name, whatever else is said of it.
	const editor =
		typeEditor(base, env, name =>
			derived === null ? new SymAST(name) : new CallAST(derived.head, [new SymAST(name), ...derived.args.slice(1)], derived.kwargs)
		) ?? plain.editor
	return { ...plain, editor, title: derived === null ? plain.title : saidOf(base, env), slots, missing: [...plain.missing, ...missing] }
}

/** What the key of a parameter of a function starts with, before where it is among them. */
export const PARAMETER = 'param'

/** Where among a function's parameters the row with this key is, if it is one of them. */
export function parameterAt(key: string): number | null {
	const found = /^param(\d+)$/.exec(key)
	return found === null ? null : Number(found[1])
}

/** The slot of `view` that `key` goes to: a row of it, or what is in it otherwise. */
export const slotCalled = (view: NodeView, key: string): Slot | undefined =>
	view.slots.find(slot => slot.key === key) ?? view.within?.find(slot => slot.key === key)

const NO_TYPE = {}
const views = new WeakMap<AST, WeakMap<object, WeakMap<object, NodeView>>>()

/**
 * How to show `ast` in `env`, as expected to be `expected`, worked out once: a program is never
 * changed, only replaced, and what is shown of a node is asked for many times as it is drawn.
 */
function remembered(ast: AST, env: Env, expected: TypeValue | null, make: () => NodeView): NodeView {
	if (env === null) return make()
	let byEnv = views.get(ast)
	if (byEnv === undefined) views.set(ast, (byEnv = new WeakMap()))
	let byType = byEnv.get(env)
	if (byType === undefined) byEnv.set(env, (byType = new WeakMap()))
	const key = expected ?? NO_TYPE
	let view = byType.get(key)
	if (view === undefined) byType.set(key, (view = make()))
	return view
}

/** The types a union is of, or null if `type` is not one. */
export function membersOf(type: TypeValue | null): ReadonlyArray<TypeValue> | null {
	if (type === null) return null
	const shape = unwrapLazy(type).shape
	return shape.kind === 'union' && shape.members.length > 0 ? shape.members : null
}

/**
 * What `expected` is besides nothing, where it may be left out and is otherwise one of a few values
 * written as they are, as `(| "left" "center" "right")` is: the type of those few. Null for anything else.
 */
function fewBesidesNothing(expected: TypeValue | null): TypeValue | null {
	if (expected === null || !isOmittable(expected)) return null
	const rest = withoutUnit(expected)
	return rest !== expected && literalsOf(rest) !== null ? rest : null
}

/**
 * Of what is `expected`, the type that `ast` is shown as: for a union, the first of its
 * members it fits, or what it is if it fits none, and otherwise what is expected.
 */
export function memberOf(expected: TypeValue | null, ast: AST, env: Env): TypeValue | null {
	const members = membersOf(expected)
	if (members === null) return expected
	const bare = ast.kind === 'meta' ? ast.expr : ast
	const value = literalValue(bare)
	// One of a few values that may also be left out is still one of those few, with what they say of
	// themselves, as their icons: a union of them with nothing has only each value by itself.
	const few = fewBesidesNothing(expected)
	if (few !== null && value !== undefined && value !== UNIT && few.fits(value)) return few
	if (value !== undefined) return members.find(t => t.fits(value)) ?? null
	const type = infer(bare, env)
	return type === null ? null : (members.find(t => argFits(bare, type, t)) ?? null)
}

/**
 * What a union's member is called, to someone choosing among them: the label that where it is
 * bound gives it, or its name as words, as a row is labelled, and not as it is written in code.
 */
export function memberLabelOf(member: TypeValue, env: Env): string {
	const called = (name: string): string => textOf(metadataOf(name, env)?.get('label')) ?? capitalCase(name)
	const said = textOf(member.meta?.get('name'))
	if (said !== null) return called(said)
	const named = toAst(unwrapLazy(member), env)
	if (named.kind === 'sym' && lookupBareName(named.name, env) !== null) return called(named.name)
	// A type written as a vector or a record goes by the name of one that is the same type.
	for (let frame = env; frame !== null; frame = frame.parent) {
		for (const [name, target] of frame.bindings ?? []) {
			const kind = target.ast.kind === 'meta' ? target.ast.expr.kind : target.ast.kind
			if (kind !== 'vec' && kind !== 'record') continue
			const type = resolveTypeSlot(target.ast, target.env)
			if (type !== null && typeFits(type, member) && typeFits(member, type)) return called(name)
		}
	}
	return member.typeName
}

/** One of what a slot of a union can be made, as a menu of them shows it. */
export interface MemberChoice {
	readonly label: string
	/** A value as it is, nothing at all, or a type, whose own editor then shows beside it. */
	readonly kind: 'value' | 'none' | 'type'
	/** The type it is made, if it is one: what a host shows the icon of beside its label. */
	readonly member?: TypeValue
	/** The new parent, with the slot made this. */
	apply(): AST
}

export interface MemberChoices {
	readonly choices: readonly MemberChoice[]
	/** Which of them it is now, if it is any. */
	readonly current: number | null
}

/**
 * What a slot of a union can be made, one for each of its members, unless they are all values
 * as they are, which a menu of those values shows by itself. Being nothing empties the slot:
 * an argument or a field is left out, and anything else is written as `()`.
 */
export function memberChoicesOf(slot: Slot): MemberChoices | null {
	const members = membersOf(slot.expected)
	if (members === null || literalsOf(slot.expected) !== null) return null
	// One of a few values, or left out: the few are picked from as they are, and it is left out as any row is.
	if (fewBesidesNothing(slot.expected) !== null) return null
	// A union that says `choices: false` is what may be here, not what to choose among.
	const offered = slot.expected?.meta?.get('choices')
	if (offered?.kind === 'lit' && offered.value === false) return null
	const current = memberOf(slot.expected, slot.ast, slot.env)
	const choices = members.map((member): MemberChoice => {
		const shape = unwrapLazy(member).shape
		if (unwrapLazy(member).typeName === 'unit') {
			return {
				label: 'None',
				kind: 'none',
				apply: () =>
					slot.parameter !== undefined && slot.remove !== undefined
						? slot.remove()
						: slot.replace(new LitAST(UNIT)),
			}
		}
		if (shape.kind === 'literal') {
			const { value } = shape
			return {
				label: typeof value === 'string' ? value : String(value),
				kind: 'value',
				apply: () => slot.replace(new LitAST(value)),
			}
		}
		return {
			label: memberLabelOf(member, slot.env),
			kind: 'type',
			member,
			apply: () => slot.replace(asMember(slot.ast, member, slot.env)),
		}
	})
	// Left out, it is nothing, whatever it then comes to.
	const index = slot.absent
		? choices.findIndex(c => c.kind === 'none')
		: current === null
			? -1
			: members.indexOf(current)
	return { choices, current: index < 0 ? null : index }
}

/**
 * `ast` made into a `member` of a union, with what it is carried over where it can be:
 * into the field of a record that it fits, or out of the field of one that fits.
 */
export function asMember(ast: AST, member: TypeValue, env: Env): AST {
	const fits = (part: AST): boolean => {
		const value = literalValue(part)
		if (value !== undefined) return member.fits(value)
		const type = infer(part, env)
		return type !== null && argFits(part, type, member)
	}
	const bare = ast.kind === 'meta' ? ast.expr : ast
	if (bare.kind === 'record') {
		const field = bare.fields.find(
			(entry): entry is readonly [string, AST] => !('kind' in entry) && fits(entry[1])
		)
		if (field !== undefined) return field[1]
	}
	const shape = unwrapLazy(member).shape
	if (shape.kind === 'record') {
		const from = infer(bare, env)
		let carried = false
		const fields: Array<readonly [string, AST]> = []
		for (const [key, type] of shape.fields) {
			if (!carried && from !== null && typeFits(from, type)) {
				fields.push([key, bare])
				carried = true
			} else if (!shape.optional.has(key)) {
				fields.push([key, defaultFor(type, env)])
			}
		}
		if (carried) return new RecordAST(fields)
	}
	return defaultFor(member, env)
}

/** The metadata that says a row is open, in an inspector or a tree: for a host, and nothing to a value. */
const OPEN = 'open'

/** Whether `ast` says that its row is open. */
export const isOpenRow = (ast: AST): boolean => {
	if (ast.kind !== 'meta') return false
	const said = ast.metadata.get(OPEN)
	return said?.kind === 'lit' && said.value === true
}

/** `ast`, saying that its row is open, or saying nothing of it, which is that it is not. */
export function withOpenRow(ast: AST, open: boolean): AST {
	if (isOpenRow(ast) === open) return ast
	if (open) {
		if (ast.kind !== 'meta') return new MetaAST(new RecordAST([[OPEN, new LitAST(true)]]), ast)
		const { fields, optional } = ast.metadata
		return new MetaAST(new RecordAST([...fields, [OPEN, new LitAST(true)]], optional), ast.expr)
	}
	if (ast.kind !== 'meta') return ast
	const { fields, optional } = ast.metadata
	const others = fields.filter(field => 'kind' in field || field[0] !== OPEN)
	return others.length === 0 ? ast.expr : new MetaAST(new RecordAST(others, optional), ast.expr)
}

/**
 * Whether the row of `ast` among layers is open: what it lists is what it holds at last, as a style
 * lists what the path in it is made from, and so that is what says so, and not what is around it.
 */
export const isOpenListed = (ast: AST, env: Env): boolean => isOpenRow(heldChainOf(ast, env).at(-1)!.node)

/** `ast`, with what it holds at last saying that its row among layers is open, or not, and nothing around that saying so. */
export function withOpenListed(ast: AST, env: Env, open: boolean): AST {
	const held = heldSlotOf(ast, env)
	if (held === null) return withOpenRow(ast, open)
	const inner = withOpenListed(held.ast, held.env, open)
	return withOpenRow(inner === held.ast ? ast : held.replace(inner), false)
}

/** The value a type accepts as its default, as source. */
export function defaultFor(type: TypeValue | null, env: Env): AST {
	if (type === null) return new LitAST(0)
	const { default: value, defaultAst } = unwrapLazy(type)
	const literal = toAst(value, env)
	// As it was written, if it comes to the same here, where it may not mean what it did there.
	if (defaultAst === undefined) return literal
	const comesTo = toAst(evaluate(defaultAst, env).value, env)
	return print(comesTo) === print(literal) ? (parseSource(print(defaultAst)) ?? literal) : literal
}

/** Whether `ast` is a value written out as it is: a number, a string, a boolean, or a vector of those. */
const isPlainWritten = (ast: AST): boolean =>
	ast.kind === 'lit' || (ast.kind === 'vec' && ast.elements.every(isPlainWritten))

/**
 * What an argument that is added starts as: its default, where that is a number or the like to
 * go on from, or else `()`, which comes to the default all the same, and does not look like
 * something that has been given, as an empty path would.
 */
export function addedFor(type: TypeValue | null, env: Env): AST {
	const fallback = defaultFor(type, env)
	return isPlainWritten(fallback) ? fallback : new LitAST(UNIT)
}

/** Source text for a node, for the fallback of editing it as code. */
export function sourceOf(ast: AST): string {
	return print(ast)
}

/** A color that goes by a name: what it is called, and the color it comes to. */
export interface NamedColor {
	readonly name: string
	readonly color: string
}

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/**
 * The colors that can be referred to by name from `env`, the nearest first: each name that means a
 * color from there, whatever it is worked out from, and not one that a nearer name hides. `except`
 * is what is asking, which does not refer to itself.
 */
export function colorsInScope(env: Env, except: AST | null = null): NamedColor[] {
	const found: NamedColor[] = []
	const seen = new Set<string>()
	const own = except === null ? null : readByName(except)
	for (let frame = env; frame !== null; frame = frame.parent) {
		for (const [name, target] of frame.bindings ?? []) {
			if (seen.has(name)) continue
			seen.add(name)
			if (target.ast === own || target.ast === except) continue
			let bare = target.ast
			while (bare.kind === 'meta') bare = bare.expr
			// Only what is written as a color, or is said to be one by its type, is worked out at all.
			const written = bare.kind === 'lit' && typeof bare.value === 'string' && HEX_COLOR.test(bare.value)
			if (!written && textOf(infer(target.ast, target.env)?.meta?.get('input')) !== 'color') continue
			const { value } = evaluate(target.ast, target.env)
			if (typeof value === 'string' && value !== 'none') found.push({ name, color: value })
		}
	}
	return found
}

/**
 * What `ast` refers to, if that is all it does, by its name as it is written: a name is what
 * something is called, and not words to be made to look like a label. A path is the names on its
 * way, and not how far up it starts.
 */
export function referredOf(ast: AST): string | null {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	if (bare.kind === 'sym') return bare.name === '%' ? 'Input' : bare.name
	if (bare.kind !== 'path') return null
	const way = bare.segments
		.filter(segment => segment !== '..' && segment !== '/')
		.map(segment => (typeof segment === 'number' ? `${segment + 1}` : segment.endsWith(':') ? segment.slice(0, -1) : segment))
	return way.length === 0 ? 'This' : way.join(' › ')
}

/**
 * How `ast` refers to what it does, for whoever asks of a reference: what it is to, and whether
 * that is found by its name or by where it is, from here or from the top. Null if it refers to nothing.
 */
export function referenceAbout(ast: AST): { readonly title: string; readonly description: string } | null {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	const to = referredOf(bare)
	if (to === null) return null
	const title = `Reference to ${to}`
	if (bare.kind !== 'path') {
		return { title, description: bare.kind === 'sym' && bare.name === '%' ? 'What comes into this step' : 'By its name: the nearest thing called that, from here outward' }
	}
	const fromTop = bare.segments[0] === '/'
	const ups = bare.segments.filter(segment => segment === '..').length
	const way = [
		...(ups === 0 ? [] : [ups === 1 ? 'up one level' : `up ${ups} levels`]),
		...bare.segments
			.filter(segment => segment !== '..' && segment !== '/')
			.map(segment => (typeof segment === 'number' ? `item ${segment + 1}` : segment.endsWith(':') ? segment.slice(0, -1) : segment)),
	]
	const from = fromTop ? 'from the top of the program' : 'from here'
	return { title, description: way.length === 0 ? `By where it is: this, ${from}` : `By where it is, ${from}: ${way.join(', then ')}` }
}

/**
 * What an expression is, said to someone reading rather than writing it: what a name is called,
 * what a call is a call of, how many a vector holds. How it is written is for when it is gone
 * into, and nowhere else.
 */
export function saidOf(ast: AST, env: Env): string {
	const several = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`
	switch (ast.kind) {
		case 'meta':
			return saidOf(ast.expr, env)
		case 'lit':
			return ast.value === UNIT || ast.value === null || ast.value === undefined ? 'Nothing' : String(ast.value)
		case 'sym': {
			// What comes into a step, or into a function written short.
			if (ast.name === '%') return 'Input'
			const label = textOf(metadataOf(ast.name, env)?.get('label'))
			if (label !== null) return label
			// A type goes by what it is called, as it does wherever else it is seen.
			const type = lookupBareName(ast.name, env) === null ? null : resolveTypeSlot(ast, env)
			return type === null ? ast.name : (aboutType(type, env)?.label ?? capitalCase(ast.name))
		}
		case 'path':
			return referredOf(ast)!
		case 'call': {
			// What is written with a mark rather than a name is said by what it does, or what it does it to.
			const mark = ast.head.kind === 'sym' ? ast.head.name : null
			if (mark === '|>' && ast.args.length > 0) return saidOf(ast.args.at(-1)!, env)
			if (mark === COERCE && ast.args.length > 0) return saidOf(ast.args[0]!, env)
			if (mark === '?') return 'Choice'
			return viewOf(ast, env).title ?? saidOf(ast.head, env)
		}
		case 'access':
			return `${saidOf(ast.target, env)} › ${typeof ast.key === 'number' ? ast.key + 1 : ast.key}`
		case 'vec':
			return several(ast.elements.length, 'item')
		case 'record':
			return several(ast.fields.length, 'field')
		case 'fn': {
			// One that only calls another is that, to whoever reads it: `#(+ % 1)` adds.
			const body = ast.body?.kind === 'meta' ? ast.body.expr : ast.body
			return body?.kind === 'call' ? saidOf(body, bodyFrame(ast, env)) : 'Function'
		}
		case 'let':
			return ast.body === null ? several(ast.bindings.length, 'name') : saidOf(ast.body, pushLetFrame(ast, env))
		default:
			return 'Expression'
	}
}

/** The node that `source` means, or null if it is not valid. */
export function parseSource(source: string): AST | null {
	try {
		return parse(source)
	} catch {
		return null
	}
}

/** The values of a union of values written as they are, as `(| "round" "butt")`, or null. */
export function literalsOf(type: TypeValue | null): readonly unknown[] | null {
	const members = membersOf(type)
	if (members === null) return null
	const values = members.map(t => {
		const shape = unwrapLazy(t).shape
		return shape.kind === 'literal' ? shape.value : undefined
	})
	return values.includes(undefined) ? null : values
}

/**
 * What the values of a union of them are shown as, each saying so with `(: v icon: ...)`, in the
 * order they are in. `null` unless all of them do, since a row of icons with a gap in it says nothing.
 */
export function enumIconsOf(type: TypeValue | null): readonly string[] | null {
	if (literalsOf(type) === null) return null
	const said = membersOf(type)!.map(t => textOf(t.meta?.get('icon')))
	return said.includes(null) ? null : (said as string[])
}

/** What a type says to show in place of a value that is not much to read, if it does. */
export const summaryOf = (expected: TypeValue | null): string | null =>
	textOf(expected?.meta?.get('summary'))

/**
 * What to call a type to someone hovering over it: what it says it goes by, or else what
 * sort of thing it is, rather than all that it is made of.
 */
export function typeHintOf(expected: TypeValue | null): string | null {
	if (expected === null) return null
	const said = textOf(expected.meta?.get('name'))
	if (said !== null) return said
	const { kind } = unwrapLazy(expected).shape
	return kind === 'tuple' || kind === 'vector' ? 'vector' : expected.typeName
}

/**
 * A value that is colors along a way, as a gradient of a host's is, whatever else it is: it
 * has its `stops`, and says what it would be with others.
 */
export interface Ramp {
	readonly stops: ReadonlyArray<{ readonly t: number; readonly v: string; readonly ease?: (u: number) => number }>
	withStops(stops: Ramp['stops']): unknown
}

export const rampOf = (value: unknown): Ramp | null =>
	value !== null &&
	typeof value === 'object' &&
	Array.isArray((value as Partial<Ramp>).stops) &&
	typeof (value as Partial<Ramp>).withStops === 'function'
		? (value as Ramp)
		: null

/** The keys of a curve, if that is what `value` is: records that each say a `t` and a `v`. */
export const curveKeysIn = (value: unknown): ReadonlyArray<Readonly<Record<string, unknown>>> | null =>
	Array.isArray(value) &&
	value.length > 0 &&
	value.every(
		key =>
			key !== null &&
			typeof key === 'object' &&
			!Array.isArray(key) &&
			Number.isFinite((key as { t?: unknown }).t) &&
			Number.isFinite((key as { v?: unknown }).v)
	)
		? value
		: null

/** The widget for a value of what is `expected`, whether it is written so or comes to it. */
export function editorOfValue(value: unknown, given: TypeValue | null): Editor | null {
	// What may be left out and is there, is edited as what it is: one of a few is still picked from them.
	const wanted = given !== null && value !== UNIT && isOmittable(given) ? withoutUnit(given) : given
	const options = literalsOf(wanted)
	if (options !== null) {
		const icons = enumIconsOf(wanted)
		return { kind: 'enum', value, options: [...options], ...(icons ? { icons } : {}) }
	}
	const expected = membersOf(wanted)?.find(t => t.fits(value)) ?? (membersOf(wanted) ? null : wanted)
	// A type whose strings a host has a list of is picked from it, with what is written if that is not on it.
	const from = typeof value === 'string' ? textOf(expected?.meta?.get('choicesFrom')) : null
	const offered = from === null ? undefined : choices.get(from)
	if (from !== null && offered !== undefined && offered.length > 0) {
		return { kind: 'enum', value, options: offered.includes(value as string) ? offered : [value, ...offered], from }
	}
	const ramp = rampOf(value)
	if (ramp !== null) return { kind: 'ramp', value: ramp }
	const keys = textOf(expected?.meta?.get('input')) === 'curve' ? curveKeysIn(value) : null
	if (keys !== null) return { kind: 'curve', value: keys }
	if (typeof value === 'number') {
		return { kind: 'number', value, ...(expected?.typeName === 'seed' ? { seed: true as const } : {}) }
	}
	// No color at all is not something a swatch can show: it would look like black.
	if (typeof value === 'string' && value !== 'none' && textOf(expected?.meta?.get('input')) === 'color') {
		return { kind: 'color', value }
	}
	// A type says so of what is expected to be too long to read in a row.
	if (typeof value === 'string' && textOf(expected?.meta?.get('input')) === 'long-text') {
		const icon = textOf(expected?.meta?.get('icon'))
		const language = textOf(expected?.meta?.get('language'))
		return {
			kind: 'longText',
			value,
			label: textOf(expected?.meta?.get('summary')) ?? 'Text',
			...(icon ? { icon } : {}),
			...(language ? { language } : {}),
		}
	}
	if (typeof value === 'string' && textOf(expected?.meta?.get('input')) === 'icon') return { kind: 'icon', value }
	if (typeof value === 'string' && textOf(expected?.meta?.get('input')) === 'bind') return { kind: 'bind', value }
	if (typeof value === 'string') return { kind: 'string', value }
	if (typeof value === 'boolean') return { kind: 'boolean', value }
	return value === UNIT ? { kind: 'unit' } : null
}

/**
 * What is said about the parameters of what a call calls. A parameter is called
 * what its type's metadata or the definition's `params` say, or else by its name.
 */
function parameterInfo(
	head: AST,
	env: Env,
	/** What a host says of the parameters of a function that nothing can be written on, by name. */
	ofHost: Readonly<Record<string, string>> | null = null
): {
	label(name: string): string
	doc(name: string): string | null
	numberOptions(name: string): NumberOptions
} {
	let definition: AST | null = head
	if (head.kind === 'sym') {
		definition = null
		for (let frame = env; frame !== null && definition === null; frame = frame.parent) {
			definition =
				frame.bindings?.get(head.name)?.ast ??
				(frame.ast.kind === 'let'
					? (frame.ast.bindings.find(([bound]) => bound === head.name)?.[1] ?? null)
					: null)
		}
	}
	const metadata = definition?.kind === 'meta' ? definition.metadata : null
	const params = metadata?.get('params')
	const fn = definition?.kind === 'meta' ? definition.expr : definition
	/** What the type of a parameter says where it is written, as `(xs: (: [...T] label: "Items"))`. */
	const metadataOfType = (name: string): RecordAST | null => {
		const type = fn?.kind === 'fn' ? fn.params.find(p => p.name === name)?.type : null
		if (type?.kind !== 'call' || type.head.kind !== 'sym' || type.head.name !== ':' || type.kwargs === undefined) return null
		return new RecordAST([...type.kwargs])
	}
	const fromParams = (name: string): AST | undefined =>
		params?.kind === 'record' ? params.get(name) : undefined
	return {
		label(name) {
			const said = fromParams(name)
			const fromDefinition =
				said?.kind === 'record' ? textOf(said.get('label')) : textOf(said)
			return textOf(metadataOfType(name)?.get('label')) ?? fromDefinition ?? ofHost?.[name] ?? name
		},
		doc(name) {
			const said = fromParams(name)
			return (
				textOf(metadataOfType(name)?.get('doc')) ??
				(said?.kind === 'record' ? textOf(said.get('doc')) : null)
			)
		},
		numberOptions: name => numberOptionsOf(metadataOfType(name)),
	}
}

/** Forms written like a call, with no function to call: these are syntax. */
const FORMS: ReadonlySet<string> = new Set([COERCE, '?', '|>'])

/** Whether a node is the `_` that a match takes as anything else. */
const isWildcard = (ast: AST | undefined): boolean =>
	ast?.kind === 'sym' && ast.name === '_'

/** `(? c true a _ b)`, which is how a match is an if. */
function isIfElse(args: readonly AST[]): boolean {
	const [, yes, , otherwise] = args
	return (
		args.length === 5 && yes?.kind === 'lit' && yes.value === true && isWildcard(otherwise)
	)
}

/** What metadata says something is, as it is to be read. */
const readableDocOf = (metadata: MetaAST['metadata'] | null): string | null => {
	const doc = textOf(metadata?.get('doc'))
	return doc === null ? null : readableDoc(doc, capitalCase)
}

/**
 * What a type is, to someone who sees a value of it: what it is called and what it is, as where
 * it is bound says, and the icon it says it has. Null if it goes by no name to say.
 */
export function aboutType(
	type: TypeValue | null,
	env: Env
): { readonly label: string; readonly doc: string | null; readonly icon: string | null } | null {
	const name = nameOfType(type, env)
	if (name === null) return null
	const about = metadataOf(name, env)
	return {
		label: textOf(about?.get('label')) ?? capitalCase(name),
		doc: readableDocOf(about) ?? readableDocOf(type?.meta ?? null),
		icon: textOf(type?.meta?.get('icon')) ?? textOf(about?.get('icon')),
	}
}

/** What a type goes by where it is seen from, or that of what it says more about. */
export function nameOfType(type: TypeValue | null, env: Env): string | null {
	// What has been given a default of its own is another type, that still says what it goes by.
	const said = textOf(type?.meta?.get('name'))
	if (said !== null && /^[a-zA-Z_]\w*$/.test(said) && lookupBareName(said, env) !== null) {
		if (textOf(resolveTypeSlot(new SymAST(said), env)?.meta?.get('name')) === said) return said
	}
	for (let t: object | null = type; t !== null && 'typeName' in t; t = Object.getPrototypeOf(t)) {
		const named = toAst(t, env)
		// A type with no name to go by is still called something, such as `[...T]`.
		if (named.kind === 'sym' && lookupBareName(named.name, env) !== null) return named.name
	}
	return null
}

/**
 * What is written out as what it is of `type`, if it would not otherwise be taken for that: `[1 2]`
 * goes on being a point only by saying so, once there is no parameter around it to say it for it.
 */
export function writtenAsType(value: AST, type: TypeValue | null, env: Env): AST {
	const written = value.kind === 'meta' ? value.expr : value
	if (written.kind !== 'lit' && written.kind !== 'vec') return value
	const name = nameOfType(type, env)
	if (name === null || nameOfType(infer(value, env), env) === name) return value
	return coerce(value, new SymAST(name))
}

/** What is cast, if `ast` says so of it, as `^T v`. */
const castValueOf = (ast: AST): AST | null => {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	return isCoerce(bare) ? (bare.args[0] ?? null) : null
}

/** What is cast to what a place already says of it, without saying so again. */
export function withoutCastTo(type: TypeValue | null, value: AST, env: Env): AST {
	const inner = castValueOf(value)
	const bare = value.kind === 'meta' ? value.expr : value
	const to = bare.kind === 'call' ? bare.args[1] : undefined
	if (inner === null || to?.kind !== 'sym') return value
	return nameOfType(type, env) === to.name ? inner : value
}

/** `ast`, with what is in the cast it is being `inner`, however it was written. */
function withCastValue(ast: AST, inner: AST): AST {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	if (bare.kind !== 'call') return ast
	const call = new CallAST(bare.head, [inner, ...bare.args.slice(1)], bare.kwargs)
	return ast.kind === 'meta' ? new MetaAST(ast.metadata, call) : call
}

/** A form's parts, under what they are to it. */
function viewOfForm(ast: CallAST, env: Env, name: string): NodeView {
	const inside = enterNode(ast, env)
	const withArgs = (args: readonly AST[]): CallAST =>
		new CallAST(ast.head, [...args], ast.kwargs)
	const part = (i: number, label: string, rest: Partial<Slot> = {}): Slot => ({
		key: `arg${i}`,
		label,
		ast: ast.args[i]!,
		env: inside,
		expected: null,
		replace: child => withArgs(ast.args.map((a, j) => (j === i ? child : a))),
		...rest,
	})
	const has = (i: number) => i < ast.args.length

	if (name === COERCE) {
		// What it is cast to says what control there is, and what that is called: there is
		// nothing else to it to be taken hold of here, and it can be written otherwise as code.
		const type = ast.args[1]
		const expected = type === undefined ? null : resolveTypeSlot(type, inside)
		const named = type?.kind === 'sym' ? capitalCase(type.name) : null
		const about = type?.kind === 'sym' ? metadataOf(type.name, inside) : null
		return {
			...LEAF,
			...(type === undefined
				? {}
				: {
						castTo: {
							label: textOf(about?.get('label')) ?? named,
							doc: readableDocOf(about),
						},
					}),
			// What a number can be is what the type it is cast to says, as it is where a parameter says it.
			slots: has(0) ? [part(0, named ?? 'Value', { expected, numberOptions: numberOptionsOf(expected?.meta) })] : [],
		}
	}

	if (name === '|>') {
		return {
			...LEAF,
			slots: ast.args.map((_, i) =>
				i === 0
					? part(0, 'Input', { role: 'subject', apart: true })
					: part(i, `Step ${i}`, {
							role: 'step',
							display: saidOf(ast.args[i]!, env),
							upTo: withArgs(ast.args.slice(0, i + 1)),
							remove: () => withArgs(ast.args.filter((_, j) => j !== i)),
							sort: {
								index: i - 1,
								count: ast.args.length - 1,
								move: (from, to) =>
									withArgs([ast.args[0]!, ...moved(ast.args.slice(1), from, to)]),
							},
						})
			),
			// One more step is a function of what has come so far, which is chosen, there being none
			// that it is at first: nothing, until it is.
			append: {
				key: `arg${ast.args.length}`,
				label: 'Step',
				choose: true,
				add: () => withArgs([...ast.args, new LitAST(UNIT)]),
				insert: at => withArgs([...ast.args.slice(0, at + 1), new LitAST(UNIT), ...ast.args.slice(at + 1)]),
			},
		}
	}

	// A match.
	if (isIfElse(ast.args)) {
		return {
			...LEAF,
			slots: [
				part(0, 'If', { role: 'subject' }),
				part(2, 'Then', { role: 'result' }),
				part(4, 'Else', { role: 'result' }),
			],
		}
	}
	const slots: Slot[] = has(0) ? [part(0, 'Value', { role: 'subject' })] : []
	let n = 0
	for (let i = 1; i < ast.args.length; i += 2) {
		n++
		if (isWildcard(ast.args[i]) && has(i + 1)) {
			slots.push(part(i + 1, 'Otherwise', { role: 'result' }))
			continue
		}
		slots.push(part(i, `Case ${n}`, { role: 'pattern' }))
		if (has(i + 1)) slots.push(part(i + 1, `Result ${n}`, { role: 'result' }))
	}
	return { ...LEAF, slots }
}

/**
 * A `doc` as a label would say it. A word in backticks stands for a parameter, or is
 * a bit of code: a parameter goes by its label, and code goes without the backticks.
 */
export function readableDoc(doc: string, labelOf: (name: string) => string): string {
	return doc.replace(/`([^`]+)`/g, (_, word: string) => labelOf(word))
}

/** A call's arguments, each under the name its parameter has. */
function viewOfCall(ast: CallAST, env: Env): NodeView {
	if (ast.head.kind === 'sym' && FORMS.has(ast.head.name)) {
		return viewOfForm(ast, env, ast.head.name)
	}

	const definition =
		ast.head.kind === 'sym' ? metadataOf(ast.head.name, env) : null
	const inside = enterNode(ast, env)
	const hasSpread = ast.args.some(arg => arg.kind === 'spread')
	const parameters = hasSpread ? null : callParameters(ast, inside)
	const signature = parameterTypes(ast, inside)
	const withArg = (index: number, child: AST): CallAST => {
		const args = ast.args.slice()
		args[index] = child
		return new CallAST(ast.head, args, ast.kwargs)
	}

	const positional = parameters?.names ?? []
	// What is called by more than a name, as a member of a type is, has what a host said of it with it.
	const held = ast.head.kind === 'sym' ? null : evaluate(ast.head, inside).value
	const info = parameterInfo(ast.head, inside, isTypedHostFn(held) ? ((held as { params?: Readonly<Record<string, string>> }).params ?? null) : null)
	const labelOf = info.label
	const docOf = (name: string): { doc?: string } => {
		const doc = info.doc(name)
		return doc === null ? {} : { doc }
	}
	// A parameter's type may have got what it says from elsewhere, by its name.
	const numberOptionsOfParameter = (name: string): NumberOptions => ({
		...info.numberOptions(name),
		...numberOptionsOf(signature?.(positional.indexOf(name))?.meta),
	})
	const headValue = ast.head.kind === 'sym' ? null : evaluate(ast.head, inside).value
	const doc =
		textOf(definition?.get('doc')) ??
		(isTypedHostFn(headValue) ? ((headValue as { doc?: string }).doc ?? null) : null)
	const title =
		textOf(definition?.get('label')) ??
		(isTypedHostFn(headValue) ? (headValue as { label?: string }).label : undefined) ??
		(ast.head.kind === 'sym' ? ast.head.name : saidOf(ast.head, inside))
	const slots: Slot[] = []
	const missing: MissingArgument[] = []

	ast.args.forEach((arg, i) => {
		const isVariadic = i >= positional.length
		const name = positional[i]
		// With only these, a call's arguments go by their place, as `(* 1 2 3)` does.
		const label = !isVariadic
			? labelOf(name!)
			: positional.length === 0
				? `${i}`
				: `${labelOf(parameters?.variadicName ?? '')} ${i - positional.length}`
		const numberOptions = numberOptionsOfParameter(
			isVariadic ? (parameters?.variadicName ?? '') : name!
		)
		slots.push({
			key: `arg${i}`,
			label,
			...(isVariadic ? {} : { parameter: name! }),
			...(isVariadic && parameters?.variadicName !== undefined
				? {
						variadic: {
							name: parameters.variadicName,
							label: labelOf(parameters.variadicName),
							index: i - positional.length,
						},
					}
				: {}),
			...(!isVariadic && labelOf(name!) !== name ? { labelled: true } : {}),
			ast: arg,
			env: inside,
			expected: signature?.(i) ?? null,
			numberOptions,
			...docOf(isVariadic ? (parameters?.variadicName ?? '') : name!),
			replace: child => withArg(i, child),
			...(isVariadic
				? {
						remove: () =>
							new CallAST(
								ast.head,
								ast.args.filter((_, j) => j !== i),
								ast.kwargs
							),
						...(hasSpread
							? {}
							: {
									sort: {
										index: i - positional.length,
										count: ast.args.length - positional.length,
										move: (from, to) =>
											new CallAST(
												ast.head,
												[
													...ast.args.slice(0, positional.length),
													...moved(ast.args.slice(positional.length), from, to),
												],
												ast.kwargs
											),
									} satisfies SlotSort,
								}),
					}
				: // The last of them, if it can be left out, goes, and the call is the same without it.
					i === ast.args.length - 1 && !hasSpread && isOmittable(signature?.(i) ?? null)
					? { remove: () => new CallAST(ast.head, ast.args.slice(0, -1), ast.kwargs) }
					: {}),
		})
	})

	ast.kwargs?.forEach((arg, name) => {
		slots.push({
			key: `kw:${name}`,
			label: labelOf(name),
			parameter: name,
			numberOptions: numberOptionsOfParameter(name),
			...docOf(name),
			order: positional.indexOf(name),
			ast: arg,
			env: inside,
			expected: signature?.(positional.indexOf(name)) ?? null,
			replace: child =>
				new CallAST(ast.head, ast.args, new Map(ast.kwargs).set(name, child)),
			remove: () => {
				const kwargs = new Map(ast.kwargs)
				kwargs.delete(name)
				return new CallAST(ast.head, ast.args, kwargs.size > 0 ? kwargs : undefined)
			},
		})
	})

	positional.forEach((name, i) => {
		if (i < ast.args.length || ast.kwargs?.has(name)) return
		const expected = signature?.(i) ?? null
		const give = (child: AST): CallAST =>
			new CallAST(ast.head, ast.args, new Map(ast.kwargs ?? []).set(name, child))
		missing.push({
			name: labelOf(name),
			parameter: name,
			expected,
			slot: {
				absent: true,
				order: i,
				key: `kw:${name}`,
				label: labelOf(name),
				parameter: name,
				numberOptions: numberOptionsOfParameter(name),
				...docOf(name),
				ast: defaultFor(expected, inside),
				env: inside,
				expected,
				replace: give,
			},
			add: () => give(addedFor(expected, inside)),
			give,
		})
	})

	const variadicName = parameters?.variadicName
	// One more of those it takes any number of, put at `at` among them: what the function says it
	// starts as, by what they are, or else what its type does.
	const added = (at: number): AST => {
		const index = positional.length + at
		const fallback = () => addedFor(signature?.(index) ?? null, inside)
		const start = (evaluate(ast.head, inside).value as { [INSERTED_START]?: InsertedStart } | null)?.[INSERTED_START]
		if (start === undefined) return fallback()
		const given = ast.args.slice(positional.length).map(arg => evaluate(arg, inside).value)
		const value = start(given, at)
		return value === undefined ? fallback() : toAst(value, inside)
	}
	return {
		...LEAF,
		title,
		head: {
			key: 'head',
			label: title,
			ast: ast.head,
			env: inside,
			expected: null,
			role: 'function',
			icon: textOf(definition?.get('icon')) ?? 'mdi:function-variant',
			...(doc === null ? {} : { doc: readableDoc(doc, labelOf) }),
			replace: child => new CallAST(child, ast.args, ast.kwargs),
		},
		slots,
		missing,
		append:
			variadicName === undefined
				? null
				: {
						label: labelOf(variadicName),
						...docOf(variadicName),
						add: () =>
							new CallAST(ast.head, [...ast.args, added(ast.args.length - positional.length)], ast.kwargs),
						insert: at => {
							const index = positional.length + at
							const args = ast.args.slice()
							args.splice(index, 0, added(at))
							return new CallAST(ast.head, args, ast.kwargs)
						},
					},
	}
}

/**
 * What one more of what a function takes any number of starts as, put at `at` among `given`, as
 * their values: as a polygon's new point is halfway between those it goes between. A host says it.
 */
export type InsertedStart = (given: readonly unknown[], at: number) => unknown
const INSERTED_START = Symbol('glisp.insertedStart')

/** Say what one more of what `fn` takes any number of, or a vector of a type has, starts as, where it is put. */
export function withInsertedStart<F extends object>(fn: F, start: InsertedStart): F {
	Object.defineProperty(fn, INSERTED_START, { value: start })
	return fn
}

/**
 * What a field that a record may leave out starts as, by what the rest of it is: as a handle starts
 * a little to the side of where its anchor is. A host says it of the record's type.
 */
export type FieldStarts = (record: unknown) => Readonly<Record<string, unknown>>
const FIELD_STARTS = Symbol('glisp.fieldStarts')

/** Say what the fields of a record of `type`, that may be left out, start as. */
export function withFieldStarts<T extends TypeValue>(type: T, starts: FieldStarts): T {
	Object.defineProperty(type, FIELD_STARTS, { value: starts })
	return type
}

/** The type of each argument position, where the head says. */
function parameterTypes(
	ast: CallAST,
	env: Env
): ((index: number) => TypeValue | null) | null {
	// A type that is called is its constructor, with what each of its parts is, as `(rect …)` has.
	const head = calledType(ast, env)
	if (head === null) return null
	const shape = unwrapLazy(head).shape
	if (shape.kind !== 'function') return null
	const concrete = (type: TypeValue | undefined): TypeValue | null =>
		type === undefined || type.shape.kind === 'var' ? null : type
	return index =>
		concrete(index < 0 ? undefined : (shape.paramTypes[index] ?? shape.variadicTail))
}

/**
 * The default of what a vector holds: of what its slot says if it says, or else of
 * what its last element is, and never a copy, which an expression would make odd.
 */
function newElement(ast: VecAST, env: Env, expected: TypeValue | null, of: TypeValue | null = null, at = ast.elements.length): AST {
	// What the vector's type says one more starts as, where it is put among what is there.
	const start = (of as { [INSERTED_START]?: InsertedStart } | null)?.[INSERTED_START]
	const said = start?.(ast.elements.map(element => evaluate(element, env).value), at)
	if (said !== undefined) return toAst(said, env)
	if (expected !== null) return defaultFor(expected, env)
	const last = ast.elements.at(-1)
	const type = last === undefined ? null : infer(last, env)
	if (type === null) return new LitAST(0)
	const { kind } = unwrapLazy(type).shape
	// Nothing to go by, in a function or an unknown.
	return kind === 'function' || kind === 'var' || type.typeName === '_'
		? new LitAST(0)
		: defaultFor(type, env)
}

function viewOfVec(
	ast: VecAST,
	env: Env,
	expected: TypeValue | null
): NodeView {
	const inside = enterNode(ast, env)
	const shape = expected === null ? null : unwrapLazy(expected).shape
	const elementType = (i: number): TypeValue | null => {
		if (shape?.kind === 'vector') return shape.element
		if (shape?.kind === 'tuple') return shape.elements[i] ?? shape.rest ?? null
		return null
	}
	// How many there are to be, if its type says, each being what it is by where it is.
	const fixed = shape?.kind === 'tuple' && shape.rest === undefined ? shape.elements.length : null
	const count = ast.elements.length
	return {
		...LEAF,
		slots: ast.elements.map((element, i) => ({
			key: nameOf(element) === null ? `${i}` : `${BINDING}${nameOf(element)}`,
			label: nameOf(element) ?? textOf(elementType(i)?.meta?.get('title')) ?? `${i}`,
			ast: nameOf(element) === null ? element : unnamed(element),
			env: inside,
			expected: elementType(i),
			numberOptions: numberOptionsOf(elementType(i)?.meta),
			replace: child => {
				const elements = ast.elements.slice()
				elements[i] = keepingName(element, child)
				return new VecAST(elements)
			},
			...(fixed !== null && count <= fixed
				? {}
				: { remove: () => new VecAST(ast.elements.filter((_, j) => j !== i)) }),
			...(fixed !== null
				? {}
				: {
						sort: {
							index: i,
							count,
							move: (from: number, to: number) => new VecAST(moved(ast.elements, from, to)),
						},
					}),
		})),
		append:
			fixed !== null && count >= fixed
				? null
				: {
						label: 'Element',
						add: () => new VecAST([...ast.elements, newElement(ast, inside, elementType(count), expected)]),
						insert: at => {
							const elements = ast.elements.slice()
							elements.splice(at, 0, newElement(ast, inside, elementType(at), expected, at))
							return new VecAST(elements)
						},
					},
	}
}

/** What the type of a field says of itself, which is what it is when it is there, where it may be left out. */
const saidOfField = (type: TypeValue | null): RecordAST | undefined =>
	(type !== null && isOmittable(type) ? withoutUnit(type) : type)?.meta
/** What a field is for, where its type says. */
const docOfField = (type: TypeValue | null): { doc?: string } => {
	const doc = textOf(saidOfField(type)?.get('doc'))
	return doc === null ? {} : { doc }
}

function viewOfRecord(ast: RecordAST, env: Env, expected: TypeValue | null = null): NodeView {
	const inside = enterNode(ast, env)
	// What each field is wanted as, where it is wanted as a record that says, as a place's `at` is a point.
	const shape = expected === null ? null : unwrapLazy(expected).shape
	const record = shape?.kind === 'record' ? shape : null
	const fieldType = (name: string): TypeValue | null => record?.fields.get(name) ?? null
	// Where each field goes among them, as the type says them, written or not: what it does not say goes after.
	const order = new Map([...(record?.fields.keys() ?? [])].map((name, i) => [name, i] as const))
	/** What a field written by name is called: what is spread in is called nothing. */
	const nameOfEntry = (entry: (typeof ast.fields)[number]): string | null =>
		Array.isArray(entry) ? (entry as readonly [string, AST])[0] : null
	const slots: Slot[] = []
	ast.fields.forEach((entry, i) => {
		const name = nameOfEntry(entry)
		if (name === null) return
		const type = fieldType(name)
		const at = order.get(name)
		slots.push({
			key: `field:${name}`,
			label: name,
			parameter: name,
			...(at === undefined ? {} : { order: at }),
			...docOfField(type),
			ast: (entry as readonly [string, AST])[1],
			env: inside,
			expected: type,
			numberOptions: numberOptionsOf(saidOfField(type)),
			replace: next => {
				const fields = ast.fields.slice()
				fields[i] = [name, next] as const
				return new RecordAST(fields, ast.optional)
			},
			remove: () =>
				new RecordAST(ast.fields.filter((_, j) => j !== i), ast.optional),
		})
	})
	// What the type says the fields left out start as, by the rest of what is written: asked once, if at all.
	let starts: Readonly<Record<string, unknown>> | undefined
	const startOf = (name: string): unknown =>
		(starts ??= (expected as { [FIELD_STARTS]?: FieldStarts } | null)?.[FIELD_STARTS]?.(evaluate(ast, env).value) ?? {})[name]
	// What may be left out and is, is there to be said, as an argument not given is.
	const written = new Set(ast.fields.map(nameOfEntry))
	const missing: MissingArgument[] = [...order]
		.filter(([name]) => record!.optional.has(name) && !written.has(name))
		.map(([name, at]) => {
			const type = fieldType(name)
			// What the type says it starts as, or else what its own type does.
			const said = startOf(name)
			const start = said === undefined ? defaultFor(type, inside) : toAst(said, inside)
			// Where the type says it, after those it says before it, as it was before it was cleared.
			const give = (child: AST): RecordAST => {
				const after = ast.fields.reduce((last, entry, i) => {
					const said = nameOfEntry(entry)
					const before = said === null ? undefined : order.get(said)
					return before !== undefined && before < at ? i + 1 : last
				}, 0)
				return new RecordAST([...ast.fields.slice(0, after), [name, child] as const, ...ast.fields.slice(after)], ast.optional)
			}
			return {
				name,
				parameter: name,
				expected: type,
				slot: {
					absent: true,
					key: `field:${name}`,
					label: name,
					parameter: name,
					order: at,
					...docOfField(type),
					ast: start,
					env: inside,
					expected: type,
					replace: give,
				},
				add: () => give(start),
				give,
			}
		})
	return { ...LEAF, slots, missing }
}

/** What a block comes to, which it may have or not. */
const RETURN = 'Return'

/**
 * What has been seen of a block, from where. Everything that says where a row is starts from
 * the program's block, so working this out afresh each time grows with the square of its rows.
 */
const viewsOfLets = new WeakMap<LetAST, WeakMap<object, NodeView>>()

function letViewOf(ast: LetAST, env: Env): NodeView {
	if (env === null) return viewOfLet(ast, env)
	let views = viewsOfLets.get(ast)
	if (views === undefined) viewsOfLets.set(ast, (views = new WeakMap()))
	let view = views.get(env)
	if (view === undefined) views.set(env, (view = viewOfLet(ast, env)))
	return view
}

function viewOfLet(ast: LetAST, env: Env): NodeView {
	const inside = pushLetFrame(ast, env)
	const slotOf = (name: string, value: AST): Slot => ({
		key: `binding:${name}`,
		label: name,
		ast: value,
		env: inside,
		expected: null,
		replace: child =>
			new LetAST(
				ast.bindings.map(binding => (binding[0] === name ? ([name, child] as const) : binding)),
				ast.body
			),
		remove: () => withoutBinding(ast, name),
	})
	// What is only bound first, and then what its vector holds, in the order that has.
	const layered = layersVectorOf(ast)
	const slots: Slot[] = ast.bindings
		.filter(([name]) => layered?.name !== name)
		.map(([name, value]) => slotOf(name, value))
	if (layered !== null) {
		const { vector } = layered
		const elements = vector.elements
		const holding = (next: readonly AST[]) => layered.with(new VecAST(next))
		const there = enterNode(vector, inside)
		elements.forEach((element, i) => {
			const name = nameOf(element)
			const bare = name === null ? element : unnamed(element)
			slots.push({
				key: name === null ? `element:${i}` : `${BINDING}${name}`,
				label: name ?? (bare.kind === 'call' || bare.kind === 'sym' ? saidOf(bare, there) : `${i}`),
				ast: bare,
				env: there,
				expected: null,
				replace: child => holding(elements.map((e, j) => (j === i ? keepingName(e, child) : e))),
				remove: () => holding(elements.filter((_, j) => j !== i)),
			})
		})
	} else if (ast.body !== null) {
		slots.push({
			key: 'body',
			label: RETURN,
			ast: ast.body,
			env: inside,
			expected: null,
			replace: child => new LetAST(ast.bindings, child),
			remove: () => new LetAST(ast.bindings, null),
		})
	}
	return {
		...LEAF,
		slots,
		missing:
			ast.body === null && layered === null
				? [
						{
							name: RETURN,
							parameter: RETURN,
							expected: null,
							add: () => new LetAST(ast.bindings, new LitAST(0)),
							give: child => new LetAST(ast.bindings, child),
						},
					]
				: [],
		append: {
			label: 'Binding',
			key: `${BINDING}${freshName(ast)}`,
			add: () =>
				new LetAST(
					[...ast.bindings, [freshName(ast), new LitAST(0)] as const],
					ast.body
				),
			// Where it is shown: with what is only bound, or else in what the vector holds.
			insert: at => {
				const name = freshName(ast)
				const bound = ast.bindings.length - (layered?.name === null || layered === null ? 0 : 1)
				if (layered !== null && at >= bound && layered.vector.elements.length > 0) {
					const before = slots[at]?.key
					const found = layered.vector.elements.findIndex(
						(e, i) => before === `element:${i}` || before === `${BINDING}${nameOf(e)}`
					)
					return withLayerAdded(ast, name, new LitAST(0), found < 0 ? layered.vector.elements.length : found)
				}
				const bindings = ast.bindings.slice()
				bindings.splice(Math.min(at, bindings.length), 0, [name, new LitAST(0)] as const)
				return new LetAST(bindings, ast.body)
			},
		},
	}
}

/** A name that a let does not have yet. */
function freshName(block: LetAST): string {
	const taken = new Set(block.bindings.map(([name]) => name))
	if (!taken.has('x')) return 'x'
	let n = 2
	while (taken.has(`x${n}`)) n++
	return `x${n}`
}

/** Metadata is not shown as a slot of its own: the node inside takes its place. */
function viewOfMeta(
	ast: MetaAST,
	env: Env,
	expected: TypeValue | null
): NodeView {
	const fn = ast.expr.kind === 'fn' ? ast.expr : null
	// A function's own rows only, as what is said of it is this node's to say.
	// Without what is shown of metadata: that is said of this node, which has the metadata.
	const inner = fn === null ? viewOfItself(ast.expr, env, expected) : viewOfFn(fn, env)
	const wrap = (child: AST): AST => new MetaAST(ast.metadata, child)
	const label = textOf(ast.metadata.get('label'))
	const view: NodeView = {
		...inner,
		label,
		numberOptions: numberOptionsOf(ast.metadata),
		title: label ?? inner.title,
		icon: textOf(ast.metadata.get('icon')) ?? inner.icon,
		head:
			inner.head === null
				? null
				: {
						...inner.head,
						replace: child => wrap(inner.head!.replace(child)),
					},
		slots: inner.slots.map(slot => ({
			...slot,
			replace: child => wrap(slot.replace(child)),
			...(slot.remove === undefined
				? {}
				: { remove: () => wrap(slot.remove!()) }),
			...(slot.sort === undefined
				? {}
				: {
						sort: {
							...slot.sort,
							move: (from, to) => wrap(slot.sort!.move(from, to)),
						},
					}),
		})),
		missing: inner.missing.map(m => ({
			...m,
			...(m.slot === undefined
				? {}
				: { slot: { ...m.slot, replace: (child: AST) => wrap(m.slot!.replace(child)) } }),
			add: () => wrap(m.add()),
			give: child => wrap(m.give(child)),
		})),
		append:
			inner.append === null
				? null
				: {
						...inner.append,
						add: () => wrap(inner.append!.add()),
						insert: at => wrap(inner.append!.insert(at)),
					},
	}
	return fn === null ? view : withAbout(view, fn, ast.metadata, env, said => (said === null ? fn : new MetaAST(said, fn)))
}

/**
 * Whether a node comes to something worth showing beside it. A let-block with no
 * trailing expression is only its bindings, and `%` only means something as part
 * of the expression around it.
 */
export function hasValue(ast: AST): boolean {
	const inner = ast.kind === 'meta' ? ast.expr : ast
	if (inner.kind === 'sym') return inner.name !== '%'
	return inner.kind !== 'let' || inner.body !== null
}

/**
 * Whether a node is worked out from something rather than written down: a
 * vector or record of literals is a value, and one that refers to anything is
 * not.
 */
export function isExpression(ast: AST): boolean {
	switch (ast.kind) {
		case 'lit':
			return false
		case 'meta':
			return isExpression(ast.expr)
		case 'vec':
			return ast.elements.some(isExpression)
		case 'record':
			return ast.fields.some(entry =>
				'kind' in entry ? true : isExpression(entry[1])
			)
		default:
			return true
	}
}

/** Whether a type has a type variable anywhere in it, such as `[...T]`. */
export function mentionsTypeVar(type: TypeValue): boolean {
	const seen = new Set<unknown>()
	const visit = (part: unknown): boolean => {
		if (typeof part !== 'object' || part === null || seen.has(part)) return false
		seen.add(part)
		if (Array.isArray(part)) return part.some(visit)
		if (isTypeValue(part)) {
			const { shape } = unwrapLazy(part)
			return shape.kind === 'var' || visit(shape)
		}
		return Object.values(part).some(visit)
	}
	return visit(type)
}

/**
 * What is wrong with a node, if anything: what evaluating it reports, what
 * checking it reports, which includes what never runs, or that it does not fit
 * where it is.
 */
export function problemOf(
	ast: AST,
	env: Env,
	expected: TypeValue | null,
	read: (ast: AST, env: Env) => { readonly diagnostics: readonly Diagnostic[] }
): string | null {
	if (!hasValue(ast)) return null
	const problem = [...read(ast, env).diagnostics, ...check(ast, env)].find(
		diagnostic => diagnostic.level === 'error'
	)
	if (problem !== undefined) return problem.message
	// A slot that is still generic says nothing until the call has been solved,
	// and the call reports what does not fit it.
	if (expected === null || mentionsTypeVar(expected)) return null
	// `()` is taken at any typed slot, as what comes to its default: a place left for something.
	const written = readByName(ast)
	const inner = written.kind === 'meta' ? written.expr : written
	if (inner.kind === 'lit' && inner.value === UNIT) return null
	const type = infer(ast, env)
	return type !== null && !argFits(ast, type, expected)
		? `type mismatch: expected ${expected.typeName}, got ${type.typeName}`
		: null
}

/** Edit what is at `path` of the slots down from `ast`, or null if nothing is. */
function editAt(
	ast: AST,
	env: Env,
	path: readonly string[],
	edit: (node: AST, env: Env) => AST | null
): AST | null {
	const [key, ...rest] = path
	if (key === undefined) return edit(ast, env)
	const view = viewOf(ast, env)
	const slot = slotCalled(view, key)
	if (slot === undefined) return null
	const child = editAt(slot.ast, slot.env, rest, edit)
	return child === null ? null : slot.replace(child)
}

/** Edit the bindings of a let, under any metadata; null if it is not a let. */
function editLet(
	node: AST,
	edit: (bindings: readonly (readonly [string, AST])[]) => (readonly [string, AST])[] | null
): AST | null {
	if (node.kind === 'meta') {
		const inner = editLet(node.expr, edit)
		return inner === null ? null : new MetaAST(node.metadata, inner)
	}
	if (node.kind !== 'let') return null
	const bindings = edit(node.bindings)
	return bindings === null ? null : new LetAST(bindings, node.body)
}

/** `node` with what holds bindings or layers edited, through any metadata, or null if that cannot be. */
function editBlock(node: AST, edit: (block: AST) => AST | null): AST | null {
	if (node.kind === 'meta') {
		const inner = editBlock(node.expr, edit)
		return inner === null ? null : new MetaAST(node.metadata, inner)
	}
	return node.kind === 'let' || node.kind === 'vec' ? edit(node) : null
}

/** What is at the slots `parts` down from `root`, past any metadata, or null if nothing is. */
function nodeAt(root: AST, env: Env, parts: readonly string[]): AST | null {
	let found: AST | null = null
	editAt(root, env, parts, node => {
		found = node.kind === 'meta' ? node.expr : node
		return node
	})
	return found
}

/** Whether `name` is drawn by `holder`, as what its vector holds, rather than only bound. */
function isLayerIn(holder: AST, name: string): boolean {
	return (holder.kind === 'let' || holder.kind === 'vec') && layersOf(holder).includes(name)
}

/** `holder`, without what it binds or holds as `name`, and that, or null if it has none. */
function takenOut(holder: AST, name: string): { readonly rest: AST; readonly value: AST } | null {
	if (holder.kind === 'let' && !isLayerIn(holder, name)) {
		const value = holder.bindings.find(([bound]) => bound === name)?.[1]
		return value === undefined ? null : { rest: withoutBinding(holder, name), value }
	}
	if (holder.kind !== 'let' && holder.kind !== 'vec') return null
	const value = layerOf(holder, name)
	return value === undefined ? null : { rest: withoutBinding(holder, name), value }
}

/**
 * `holder` with `value` as `name`: in its vector, beside what it holds as `anchor`, or else
 * beside its binding of that, or first in its vector, as what is dragged into a group goes.
 */
function putIn(holder: AST, name: string, value: AST, anchor: string | undefined, position: 'before' | 'after' | 'inside'): AST | null {
	if (holder.kind !== 'let' && holder.kind !== 'vec') return null
	const names = new Set([...layersOf(holder), ...(holder.kind === 'let' ? holder.bindings.map(([bound]) => bound) : [])])
	if (names.has(name)) return null
	const elements = holder.kind === 'vec' ? holder.elements : (layersVectorOf(holder)?.vector.elements ?? null)
	if (position === 'inside' || (anchor !== undefined && isLayerIn(holder, anchor))) {
		// Into a block that draws nothing, it is one more binding of it.
		if (elements === null) {
			return position === 'inside' && holder.kind === 'let'
				? new LetAST([...holder.bindings, [name, value] as const], holder.body)
				: null
		}
		const beside = anchor === undefined ? -1 : elements.findIndex(e => nameOf(e) === anchor)
		const at = position === 'inside' ? 0 : beside + (position === 'after' ? 1 : 0)
		return withLayerAdded(holder, name, value, at)
	}
	if (holder.kind !== 'let') return null
	const bound = holder.bindings.findIndex(([other]) => other === anchor)
	if (bound < 0) return null
	const bindings = holder.bindings.slice()
	bindings.splice(bound + (position === 'after' ? 1 : 0), 0, [name, value] as const)
	return new LetAST(bindings, holder.body)
}

/**
 * `root`, with the binding at the path `source` moved to `position` of the one at
 * `target`, as a file moves in a tree, never into itself, and not where the name is taken.
 * Beside what is drawn it is drawn too, and beside what is only bound, only bound. Null if
 * it cannot go there.
 *
 * Paths are slot keys from `root`, joined by `/`. What referred to the binding by
 * name may stop finding it, which then shows as an error, as any edit would.
 */
export function moveBinding(
	root: AST,
	env: Env,
	source: string,
	target: string,
	position: 'before' | 'after' | 'inside'
): AST | null {
	const split = (path: string) => path.split('/').filter(part => part !== '')
	const from = split(source)
	const to = split(target)
	const key = from.at(-1)
	if (key === undefined || !key.startsWith(BINDING)) return null
	const name = key.slice(BINDING.length)
	if (source === target || `${target}/`.startsWith(`${source}/`)) return null

	const anchorKey = to.at(-1)
	const intoPath = position === 'inside' ? to : to.slice(0, -1)
	if (position !== 'inside' && !anchorKey?.startsWith(BINDING)) return null
	const anchor = position === 'inside' ? undefined : anchorKey?.slice(BINDING.length)
	const sameHolder = intoPath.join('/') === from.slice(0, -1).join('/')

	const fromLevels = levelsTo(root, env, from)?.levels
	let moving: AST | undefined
	const removed = editAt(root, env, from.slice(0, -1), node =>
		editBlock(node, holder => {
			const out = takenOut(holder, name)
			moving = out?.value
			return out?.rest ?? null
		})
	)
	if (removed === null || moving === undefined) return null
	const value = moving
	const moved = editAt(removed, env, intoPath, node => editBlock(node, holder => putIn(holder, name, value, anchor, position)))
	if (moved === null || fromLevels === undefined) return moved
	const toLevels = levelsTo(moved, env, [...intoPath, key])?.levels
	if (toLevels === undefined) return moved
	const same = toLevels.length === fromLevels.length && toLevels.every((level, i) => level === fromLevels[i])
	return same || sameHolder ? moved : withPathsMoved(moved, env, fromLevels, toLevels)
}

/**
 * `root`, with the binding at `path` called `name`, or what has that name where it is drawn.
 * See `renameBinding` and `withNamed` in `@glisp/lang`, which do the work, for what can and
 * cannot be.
 */
export function renameBindingAt(
	root: AST,
	env: Env,
	path: string,
	name: string
): AST | null {
	// A row's path is the names on the way to it, between `/`
	if (name.includes('/')) return null
	const parts = path.split('/').filter(part => part !== '')
	const key = parts.at(-1)
	if (key === undefined) return null
	let found: { node: AST; frame: Env } | null = null
	editAt(root, env, parts, (node, frame) => {
		found = { node, frame }
		return node
	})
	/** `next`, in which what went to it by its old name, `old`, goes on going to it by the new one. */
	const followed = (next: AST | null, old: string | null): AST | null => {
		const levels = old === null || next === null || found === null ? null : fromRootTo((found as { frame: Env }).frame)
		return levels === null ? next : withPathsMoved(next!, env, [...levels, old!], [...levels, name])
	}
	// What is not bound is named by what is on it, wherever it is.
	if (!key.startsWith(BINDING)) {
		if (found === null) return null
		const { node } = found as { node: AST }
		return followed(withNamed(root, env, node.kind === 'meta' ? node.expr : node, name), nameOf(node))
	}
	const from = key.slice(BINDING.length)
	const holder = nodeAt(root, env, parts.slice(0, -1))
	if (holder === null) return null
	if (holder.kind === 'let' && !isLayerIn(holder, from)) return renameBindingIn(root, holder, from, name)
	if (holder.kind !== 'let' && holder.kind !== 'vec') return null
	const elements = holder.kind === 'vec' ? holder.elements : (layersVectorOf(holder)?.vector.elements ?? [])
	const element = [...elements].reverse().find(e => nameOf(e) === from)
	return element === undefined ? null : followed(withNamed(root, env, element, name), from)
}

const bareOf = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)

/**
 * The row of what `expected` can take, of what is at `parts`: a type can say, by `holds`,
 * which parameter of a call to it has what it is made from, as a style has a path. There is
 * no taking one thing as another: it is what is in there that is referred to. `parts` if
 * nothing in there fits either.
 */
function heldFor(
	expected: TypeValue | null,
	parts: readonly string[],
	walk: (parts: readonly string[]) => { slot: Slot } | null
): readonly string[] {
	if (expected === null) return parts
	let at = parts
	for (;;) {
		const here = walk(at)?.slot
		if (here === undefined) return parts
		const type = infer(here.ast, here.env)
		if (type === null) return parts
		if (typeFits(type, expected)) return at
		const slot = heldSlotOf(here.ast, here.env)
		if (slot === null) return parts
		at = [...at, slot.key]
	}
}

/** The row at `parts`, and the names and indices a path goes through to reach it. */
function levelsTo(
	root: AST,
	env: Env,
	parts: readonly string[]
): { slot: Slot; levels: (string | number)[] } | null {
	let node = root
	let nodeEnv = env
	let found: Slot | null = null
	const levels: (string | number)[] = []
	for (const key of parts) {
		const bare = bareOf(node)
		const slot = slotCalled(viewOf(node, nodeEnv), key)
		if (slot === undefined) return null
		// What a block draws is shown as its own, and is in the vector it ends with, by that name.
		const layered = bare.kind === 'let' ? layersVectorOf(bare) : null
		const name = key.startsWith(BINDING) ? key.slice(BINDING.length) : null
		const inLayers = layered !== null && (name !== null ? layersOf(bare as LetAST).includes(name) : key.startsWith('element:'))
		if (inLayers) {
			// Only what has a name is reached by a path. What has none is still there to be
			// referred to by a name from, so it goes on, by what no path can go by.
			levels.push(layered.name ?? UNREACHABLE, name ?? UNREACHABLE)
		} else if (key.startsWith(BINDING)) levels.push(key.slice(BINDING.length))
		else if (key.startsWith('field:')) levels.push(keySegment(key.slice('field:'.length)))
		else if (key.startsWith('kw:')) levels.push(keySegment(key.slice('kw:'.length)))
		else if (/^\d+$/.test(key)) levels.push(Number(key))
		// What is said in metadata is no place a path goes to: it is still there to refer from.
		else if (key.startsWith(META)) levels.push(UNREACHABLE)
		else if (key.startsWith('arg') && bare.kind === 'call') {
			const index = Number(key.slice('arg'.length))
			const parameters = callParameters(bare, slot.env)
			const name = parameters?.names[index]
			if (name !== undefined) levels.push(keySegment(name))
			else if (parameters?.variadicName !== undefined) {
				levels.push(keySegment(parameters.variadicName), index - parameters.names.length)
			} else return null
		} else return null
		found = slot
		node = slot.ast
		nodeEnv = slot.env
	}
	return found === null ? null : { slot: found, levels }
}

/**
 * `root`, with what is at the path `source` referring to what is at `target`: by
 * name if that name means it from there, or else by a path. Paths are slot keys
 * from `root`, joined by `/`. Null if it cannot be: what is at `target` holds it, or
 * no name or path reaches what is there.
 */
export function referenceAt(
	root: AST,
	env: Env,
	source: string,
	target: string
): AST | null {
	const split = (path: string) => path.split('/').filter(part => part !== '')
	const from = split(source)
	const picked = split(target)
	if (from.length === 0 || picked.length === 0) return null
	if (`${source}/`.startsWith(`${target}/`)) return null

	const walk = (parts: readonly string[]) => levelsTo(root, env, parts)
	const sourceAt = walk(from)
	if (sourceAt === null) return null
	const to = heldFor(sourceAt.slot.expected, picked, walk)
	const targetAt = walk(to)
	if (targetAt === null) return null
	const wanted = targetAt.slot.ast
	const here = sourceAt.slot.env

	const reference = (): AST | null => {
		const last = to.at(-1)!
		if (last.startsWith(BINDING)) {
			const name = last.slice(BINDING.length)
			const found = lookupBareName(name, here)?.ast
			if (found !== undefined && (found === wanted || unnamed(found) === wanted)) return new SymAST(name)
		}
		let common = 0
		while (common < from.length - 1 && from[common] === to[common]) common++
		const shared = common === 0 ? [] : (walk(to.slice(0, common))?.levels ?? [])
		const segments = [
			...new Array<string>(from.length - 1 - common).fill('..'),
			...targetAt.levels.slice(shared.length),
		]
		const lands = (path: PathAST) => {
			const landed = pathTarget(path.segments, here)
			return !('message' in landed) && bareOf(landed.ast) === bareOf(wanted)
		}
		// Up from where it is written, as far as what both are in, and down from there: a path
		// counts levels a row may not have, as what a block draws is shown as its own.
		const climbed = (): PathAST | null => {
			const target = targetAt.levels
			let climbs = 0
			for (let frame = here; frame !== null; frame = frame.parent, climbs++) {
				const levels = fromRootTo(frame)
				if (levels === null || levels.length > target.length) continue
				if (levels.every((level, i) => level === target[i])) {
					return new PathAST([...new Array<'..'>(climbs).fill('..'), ...target.slice(levels.length)])
				}
			}
			return null
		}
		const landing = (paths: readonly (PathAST | null)[]): PathAST[] =>
			paths.filter((path): path is PathAST => path !== null && lands(path))
		// What is in the same row goes by where it is from here, so that a copy of the row refers to
		// its own, and not back to what it was copied from, as a path from the root would.
		const [near, ...nearer] = common === 0 ? [] : landing([climbed(), new PathAST(segments)])
		if (near !== undefined) return shortestPath(near, ...nearer)
		const [first, ...others] = landing([climbed(), new PathAST(segments), new PathAST(['/', ...targetAt.levels])])
		return first === undefined ? null : shortestPath(first, ...others)
	}
	const next = reference()
	if (next === null) return null
	return editAt(root, env, from, node => {
		// A reference has no rows in it to be open, whatever was there before it had.
		const said = withOpenRow(node, false)
		return said.kind === 'meta' ? new MetaAST(said.metadata, next) : next
	})
}

const givenMissing = (
	root: AST,
	env: Env,
	at: string,
	parameter: string,
	give: (missing: MissingArgument) => AST
): AST | null =>
	editAt(root, env, at.split('/').filter(part => part !== ''), (node, nodeEnv) => {
		const missing = viewOf(node, nodeEnv).missing.find(m => m.parameter === parameter)
		return missing === undefined ? null : give(missing)
	})

/** `root`, with what the call at `at` is not yet given of `parameter` being `code`. */
export function missingWritten(
	root: AST,
	env: Env,
	at: string,
	parameter: string,
	code: AST
): AST | null {
	return givenMissing(root, env, at, parameter, missing => missing.give(code))
}

/** `root`, with what the call at `at` is not yet given of `parameter` referring to `target`. */
export function missingReferringTo(
	root: AST,
	env: Env,
	at: string,
	parameter: string,
	target: string
): AST | null {
	const given = givenMissing(root, env, at, parameter, missing => missing.add())
	return given && referenceAt(given, env, `${at}/kw:${parameter}`, target)
}

/**
 * What refers to the row at `path` from the top of `root`, written out, so that it comes
 * to the same wherever it goes. Null if nothing can reach it.
 */
export function writtenReference(root: AST, env: Env, path: string): string | null {
	const levels = levelsTo(root, env, path.split('/').filter(part => part !== ''))?.levels
	// What has no name is reached by no path, so there is nothing to write.
	if (levels === undefined || levels.includes(UNREACHABLE)) return null
	const [only] = levels
	return print(
		levels.length === 1 && typeof only === 'string' && !isKeySegment(only) ? new SymAST(only) : new PathAST(['/', ...levels])
	)
}

/**
 * Where the name at `path` is bound in `root`, as a path, or null if it is a sym
 * bound outside of it, such as in the prelude, or not a sym at all.
 */
export function referenceTargetOf(
	root: AST,
	env: Env,
	path: string
): string | null {
	const parts = path.split('/').filter(part => part !== '')
	const trail: { node: AST; prefix: string[] }[] = []
	let node = root
	let nodeEnv = env
	const prefix: string[] = []
	for (const key of parts) {
		trail.push({ node, prefix: [...prefix] })
		const slot = slotCalled(viewOf(node, nodeEnv), key)
		if (slot === undefined) return null
		node = slot.ast
		nodeEnv = slot.env
		prefix.push(key)
	}
	const bare = node.kind === 'meta' ? node.expr : node
	if (bare.kind !== 'sym') return null
	for (const { node: ancestor, prefix: at } of trail.reverse()) {
		const block = ancestor.kind === 'meta' ? ancestor.expr : ancestor
		if (block.kind === 'let' && block.bindings.some(([name]) => name === bare.name)) {
			return [...at, `${BINDING}${bare.name}`].join('/')
		}
		// What a vector holds by name is named for all else it holds, as what a block binds is.
		if ((block.kind === 'let' || block.kind === 'vec') && layersOf(block).includes(bare.name)) {
			return [...at, `${BINDING}${bare.name}`].join('/')
		}
	}
	return null
}

/**
 * What an expression starts with, when `=` is typed in a field as in a spreadsheet,
 * or null if it is not at the start of the field and is just a character. A field
 * with no text, such as a switch, starts empty.
 */
export function expressionFromField(
	field: {
		readonly value: string
		readonly selectionStart: number | null
		readonly selectionEnd: number | null
	} | null
): string | null {
	if (field === null || field.selectionStart === null) return ''
	if (field.selectionStart !== 0) return null
	return field.value.slice(field.selectionEnd ?? 0)
}

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value)

/**
 * Whether what a slot shows as `value` is a number, a boolean or a vector of numbers
 * to edit, which then changes what it comes from. Only what is worked out comes from
 * anything, and a vector written out already has its elements to edit.
 */
const isReference = (ast: AST): boolean => {
	const { kind } = bareOf(ast)
	return kind === 'sym' || kind === 'path'
}

export function canSolve(slot: Slot, value: unknown): boolean {
	return (
		!slot.absent &&
		(typeof value === 'boolean' ||
			isFiniteNumber(value) ||
			// Any other way of coming to a string is as good as code, and not undone by typing.
			(typeof value === 'string' && isReference(slot.ast)) ||
			// A gradient, or the like, is edited as a whole, and sent back to what makes it.
			rampOf(value) !== null ||
			(Array.isArray(value) &&
				value.length > 0 &&
				(value.every(isFiniteNumber) || curveKeysIn(value) !== null) &&
				(slot.ast.kind === 'meta' ? slot.ast.expr : slot.ast).kind !== 'vec')) &&
		isExpression(slot.ast) &&
		!isPinned(slot.ast) &&
		!isHidden(slot.ast) &&
		slot.display === undefined &&
		slot.role !== 'function'
	)
}

/** The narrowest an input can be, side by side with others. */
const MIN_INPUT_WIDTH = 64

/**
 * Whether a sequence of `count` can sit side by side in `width`, `gap` apart. A
 * width of 0 is one not measured yet, which is taken to fit, so that nothing opens
 * only to close again.
 */
export function fitsInline(count: number, width: number, gap = 2): boolean {
	if (count === 0) return false
	return width === 0 || count * MIN_INPUT_WIDTH + (count - 1) * gap <= width
}

/**
 * The least a number needs beside its icon to be read, and not be cut off after a digit or two:
 * a place on a canvas is four digits and more.
 */
const READ_INPUT_WIDTH = 84

/** The least a number needs with no icon, to be read all the same. */
const BARE_INPUT_WIDTH = 60

/** How `count` numbers go in a row: as they are, without their icons, or one above another. */
export type NumbersFit = 'side' | 'bare' | 'stacked'

/**
 * What is left of a row for `count` numbers side by side says how they go: with less than each can
 * be read in, they are one above another, where each has the whole of it.
 */
export function numbersFit(count: number, width: number, gap = 2): NumbersFit {
	if (count > 0 && width === 0) return 'side'
	const needs = (each: number): number => count * each + (count - 1) * gap
	return needs(READ_INPUT_WIDTH) <= width ? 'side' : needs(BARE_INPUT_WIDTH) <= width ? 'bare' : 'stacked'
}

/** The most numbers to put one above another, past which a row is more than it is worth. */
const MOST_STACKED = 4

/** Whether what a vector comes to can be numbers one above another, if it has to be. */
export const canStack = (value: unknown): boolean =>
	Array.isArray(value) &&
	value.length > 0 &&
	value.length <= MOST_STACKED &&
	value.every(element => typeof element === 'number')

/**
 * Whether a vector holds what is made of more than one thing, a vector or anything else that is,
 * each with a row of its own to open to: side by side on a row, they would say little.
 */
export const holdsRows = (value: unknown): boolean =>
	Array.isArray(value) && value.some(element => typeof element === 'object' && element !== null)

/**
 * How many a vector of such holds, and of what, which is all there is to say of it on a row: `2
 * shapes`. What one is called is what the type `expected` there says it is, with `item`.
 */
export function countOf(value: unknown, expected: TypeValue | null): string | null {
	if (!holdsRows(value)) return null
	const { length } = value as unknown[]
	const item = textOf(expected?.meta?.get('item')) ?? 'item'
	return `${length} ${item}${length === 1 ? '' : 's'}`
}

/** What a pipe goes by: the triangle of `|>`, as it is written. */
export const PIPE_ICON = 'mdi:play'

/** An icon for what kind of expression a node is, or null if it is not one. */
export function kindIconOf(ast: AST): string | null {
	if (!isExpression(ast)) return null
	switch (ast.kind) {
		case 'meta':
			return kindIconOf(ast.expr)
		case 'call':
			if (ast.head.kind === 'sym') {
				if (ast.head.name === COERCE) return 'mdi:tag-outline'
				if (ast.head.name === '?') return 'mdi:call-split'
				if (ast.head.name === '|>') return PIPE_ICON
			}
			return 'mdi:function'
		case 'let':
			return 'mdi:graph-outline'
		case 'fn':
			return 'mdi:lambda'
		// A reference is a value like any other where it is shown: its mark is a dot, in the color of
		// its type. What it refers to is said by its tooltip, and its link by where it is pulled from.
		case 'sym':
		case 'path':
		case 'access':
			return null
		case 'vec':
			return 'mdi:code-brackets'
		case 'record':
			return 'mdi:code-braces'
		default:
			return null
	}
}

/** What kind of expression a node is, in words, for where its mark is asked about. Null if it is not one. */
export function kindLabelOf(ast: AST): string | null {
	if (!isExpression(ast)) return null
	switch (ast.kind) {
		case 'meta':
			return kindLabelOf(ast.expr)
		case 'call':
			if (ast.head.kind === 'sym') {
				if (ast.head.name === COERCE) return 'Taken as a type'
				if (ast.head.name === '?') return 'One of several, by a condition'
				if (ast.head.name === '|>') return 'Pipe: steps, each taking what the last gave'
			}
			return 'Function call'
		case 'let':
			return 'Block of named values'
		case 'fn':
			return 'Function'
		case 'sym':
		case 'path':
		case 'access':
			return 'Reference'
		default:
			return null
	}
}

/**
 * What can be done to any slot it applies to, by name. A menu, a key and a host's own actions
 * all go by this, so that one of them is written once. `actionsOf` says when each applies.
 */
export const SLOT_COMMANDS = {
	step: { id: 'step', label: 'Evaluate One Step', icon: 'mdi:debug-step-into', keys: ['⌘', 'E'], group: 'edit' },
	all: { id: 'all', label: 'Evaluate All', icon: 'mdi:debug-step-over', keys: ['⌘', '⇧', 'E'], group: 'edit' },
	pin: { id: 'pin', label: 'Lock', icon: 'mdi:lock', keys: ['⌘', 'L'], group: 'edit' },
	hide: { id: 'hide', label: 'Hide', icon: 'mdi:eye-off-outline', keys: ['H'], group: 'edit' },
	value: { id: 'value', label: 'Copy Value', icon: 'mdi:content-copy', group: 'copy' },
	copy: { id: 'copy', label: 'Copy Expression', icon: 'mdi:code-parentheses', keys: ['⌘', 'C'], group: 'copy' },
	delete: { id: 'delete', label: 'Delete', icon: 'mdi:trash-can-outline', keys: ['⌫'], group: 'remove' },
} as const

export type SlotCommand = keyof typeof SLOT_COMMANDS

/** Which of those a key is that says something about a slot, with nothing else being typed. */
export function slotCommandOfKey(event: {
	readonly key: string
	readonly shiftKey: boolean
	readonly metaKey: boolean
	readonly ctrlKey: boolean
	readonly altKey: boolean
}): 'step' | 'all' | 'pin' | 'hide' | null {
	if (event.altKey) return null
	const key = event.key.toLowerCase()
	if (event.metaKey || event.ctrlKey) {
		if (key === 'e') return event.shiftKey ? 'all' : 'step'
		return key === 'l' && !event.shiftKey ? 'pin' : null
	}
	return key === 'h' && !event.shiftKey ? 'hide' : null
}

/** A value as it is outside of a program: a string is its text, and not how it is written. */
export const plainTextOf = (value: unknown, env: Env): string =>
	typeof value === 'string' ? value : print(toAst(value, env))

/** Something that can be done to a slot, for a menu. */
export type SlotAction = {
	readonly label: string
	readonly icon: string
	/** Which one it is, if it is one of `SLOT_COMMANDS`. */
	readonly id?: SlotCommand
	/** The keys that run it, as a menu shows them. */
	readonly keys?: readonly string[]
	/** It adds to what is inside, which then ought to be showing. */
	readonly opens?: boolean
	/** Actions of a group go together, in a menu. */
	readonly group: 'edit' | 'rewrite' | 'copy' | 'remove'
} & (
	| {
			/** The new parent, after doing it. */
			apply(): AST
	  }
	| {
			/** What to put on the clipboard, for taking it somewhere else. */
			copy(): string
			/** What reads back as the same thing, if that is not the same, for pasting it here. */
			written?(): string
	  }
)

/**
 * What puts an argument back to what it would be anyway, if it is not that already: one
 * written by name goes, and one written by its place, which has to be there, becomes the default.
 */
function revertOf(slot: Slot): (() => AST) | null {
	if (isPinned(slot.ast) || slot.parameter === undefined || slot.expected === null) return null
	if (slot.key.startsWith('kw:')) return slot.remove ?? null
	if (!/^arg\d+$/.test(slot.key)) return null
	const fallback = defaultFor(slot.expected, slot.env)
	return print(slot.ast) === print(fallback) ? null : () => slot.replace(fallback)
}

/** Whether all a call has left to come to is itself, as what makes a path from its data does. */
function isSettled(ast: AST, env: Env): boolean {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	if (bare.kind !== 'call' || expand(ast, env) !== ast) return false
	const inside = enterNode(bare, env)
	const isCall = (arg: AST): boolean => (arg.kind === 'meta' ? arg.expr : arg).kind === 'call'
	if (bare.args.some(arg => isCall(arg) && !isPinned(arg) && !isSettled(arg, inside))) return false
	const { value, diagnostics } = evaluate(ast, env)
	if (diagnostics.some(d => d.level === 'error')) return true
	const written = toAst(value, env)
	return written.kind === 'call' && print(written.head) === print(bare.head)
}

/**
 * `ast` one step on. It is what is selected that goes, not what is in it: what a host function
 * has no next rung for comes to its value. Only what comes back as itself, as what makes a path
 * from its data does, or what fails, goes by what it is given, one of them at a time. A vector
 * or a record has no rung of its own, so each of what is worked out in it goes a step together.
 */
function steppedOnce(ast: AST, env: Env): AST {
	// What it is cast to goes on being said, and what there is to work out is what is in it, which
	// is one level in, for a path to go up from there.
	const cast = castValueOf(ast)
	if (cast !== null) {
		return isExpression(cast) ? withCastValue(ast, steppedOnce(cast, enterNode(ast.kind === 'meta' ? ast.expr : ast, env))) : ast
	}
	const bare = ast.kind === 'meta' ? ast.expr : ast
	if (bare.kind === 'vec' || bare.kind === 'record') {
		// What is in it is one level in, as a path in it goes up from there.
		const inside = enterNode(bare, env)
		const steppedIn = (node: AST): AST =>
			node.kind !== 'spread' && isExpression(node) && !isPinned(node) ? steppedOnce(node, inside) : node
		const stepped =
			bare.kind === 'vec'
				? new VecAST(bare.elements.map(steppedIn))
				: new RecordAST(
						bare.fields.map(field => (field instanceof SpreadAST ? field : [field[0], steppedIn(field[1])] as const)),
						bare.optional
					)
		return ast.kind === 'meta' ? new MetaAST(ast.metadata, stepped) : stepped
	}
	const next = expand(ast, env)
	if (next !== ast) return next
	const { value, diagnostics } = evaluate(ast, env)
	const failed = diagnostics.some(d => d.level === 'error')
	const written = failed ? null : toAst(value, env)
	const comesBackAsItself =
		bare.kind === 'call' && written?.kind === 'call' && print(written.head) === print(bare.head)
	if (written !== null && !comesBackAsItself) return written
	if (bare.kind === 'call' && !bare.args.some(arg => arg.kind === 'spread')) {
		const inside = enterNode(bare, env)
		for (const [i, arg] of bare.args.entries()) {
			if ((arg.kind === 'meta' ? arg.expr : arg).kind !== 'call' || isPinned(arg)) continue
			if (isSettled(arg, inside)) continue
			const stepped = steppedOnce(arg, inside)
			const args = bare.args.slice()
			args[i] = stepped
			const call = new CallAST(bare.head, args, bare.kwargs)
			return ast.kind === 'meta' ? new MetaAST(ast.metadata, call) : call
		}
	}
	return written ?? ast
}

/**
 * What can be done to a slot. Nothing is worked out until an action is chosen,
 * so a menu costs nothing to offer.
 */
export function actionsOf(slot: Slot): SlotAction[] {
	if (slot.absent) return []
	const inner = viewOf(slot.ast, slot.env, slot.expected)
	const bare = slot.ast.kind === 'meta' ? slot.ast.expr : slot.ast
	const actions: SlotAction[] = []

	const revert = revertOf(slot)
	if (revert !== null) {
		actions.push({ label: 'Revert to Default', icon: 'mdi:restore', group: 'edit', apply: revert })
	}

	const cast = castValueOf(slot.ast)
	const isOnlyCast = cast !== null && !isExpression(cast)
	// With no parameter to say what it is, it is for what it comes to to say so.
	const typeOfIt = (): TypeValue | null => (slot.expected === null ? infer(slot.ast, slot.env) : null)
	const canStep =
		!isOnlyCast &&
		(bare.kind === 'call' ||
			((bare.kind === 'vec' || bare.kind === 'record') && isExpression(bare)) ||
			((bare.kind === 'sym' || bare.kind === 'path') &&
				hasValue(slot.ast) &&
				slot.role !== 'function'))
	if (canStep) {
		actions.push({
			...SLOT_COMMANDS.step,
			apply: () => slot.replace(writtenAsType(steppedOnce(slot.ast, slot.env), typeOfIt(), slot.env)),
		})
	}
	if (!isOnlyCast && isExpression(slot.ast) && hasValue(slot.ast) && slot.role !== 'function') {
		actions.push({
			...SLOT_COMMANDS.all,
			apply: () => {
				const { value, diagnostics } =
					cast === null ? evaluate(slot.ast, slot.env) : evaluate(cast, enterNode(bare, slot.env))
				if (diagnostics.some(d => d.level === 'error') || typeof value === 'function') return slot.replace(slot.ast)
				const written = toAst(value, slot.env)
				return slot.replace(
					cast === null ? writtenAsType(written, typeOfIt(), slot.env) : withCastValue(slot.ast, written)
				)
			},
		})
	}
	for (const missing of inner.missing) {
		actions.push({
			label: `Add ${missing.name}`,
			icon: 'mdi:plus',
			opens: true,
			group: 'edit',
			apply: () => slot.replace(missing.add()),
		})
	}
	if (inner.append !== null) {
		const append = inner.append
		actions.push({
			label: `Add ${append.label}`,
			icon: 'mdi:plus',
			opens: true,
			group: 'edit',
			apply: () => slot.replace(append.add()),
		})
	}
	if (hasValue(slot.ast) && slot.role !== 'function' && slot.role !== 'step') {
		const pinned = isPinned(slot.ast)
		actions.push({
			...SLOT_COMMANDS.pin,
			...(pinned ? { label: 'Unlock', icon: 'mdi:lock-open-variant' } : {}),
			apply: () => slot.replace(pinned ? unpin(slot.ast) : pin(slot.ast)),
		})
		const hidden = isHidden(slot.ast)
		actions.push({
			...SLOT_COMMANDS.hide,
			...(hidden ? { label: 'Show', icon: 'mdi:eye-outline' } : {}),
			apply: () => slot.replace(hidden ? unhide(slot.ast) : hide(slot.ast)),
		})
	}

	if (
		isExpression(slot.ast) &&
		hasValue(slot.ast) &&
		slot.display === undefined &&
		slot.role !== 'function'
	) {
		actions.push({
			...SLOT_COMMANDS.value,
			copy: () => plainTextOf(evaluate(slot.ast, slot.env).value, slot.env),
		})
	}
	actions.push({
		...SLOT_COMMANDS.copy,
		...(isExpression(slot.ast) ? {} : { label: 'Copy Value', icon: 'mdi:content-copy' }),
		copy: () => {
			const literal = isExpression(slot.ast) ? null : literalOf(slot.ast)
			return literal ? plainTextOf(literal.value, slot.env) : sourceOf(slot.ast)
		},
		written: () => sourceOf(slot.ast),
	})

	if (slot.remove !== undefined) {
		const remove = slot.remove
		actions.push({
			...SLOT_COMMANDS.delete,
			apply: remove,
		})
	} else if (isOmittable(slot.expected) && literalValue(slot.ast) !== UNIT) {
		// What can be left out and cannot go is emptied.
		actions.push({ ...SLOT_COMMANDS.delete, apply: () => slot.replace(new LitAST(UNIT)) })
	}
	return actions
}

/** Another way of writing a call, which comes to the same: one rung up the ladder, or beside it. */
export interface Rewrite {
	/** What it is written as instead, with what was said of what it was. */
	readonly ast: AST
	/** What the function it calls is called. */
	readonly label: string
	/** The function it calls, as written, for a host to know it by. */
	readonly head: string
	readonly way: 'up' | 'across'
}

/** Which way on the ladder another way of writing it goes. */
export const REWRITE_ICONS: Readonly<Record<Rewrite['way'], string>> = {
	up: 'mdi:arrow-up',
	across: 'mdi:swap-horizontal',
}

/**
 * The other ways `ast` can be written, each coming to the same: what it could be one rung up, and
 * what its next rung down could be one rung up, other than a call to what it calls, as a circle by
 * its center is also one through three places on it. Not its next rung down, which evaluating a
 * step is. None for what is not a call.
 */
export function rewritesOf(ast: AST, env: Env): readonly Rewrite[] {
	if (env === null) return findRewrites(ast, env)
	let byEnv = rewrites.get(ast)
	if (byEnv === undefined) rewrites.set(ast, (byEnv = new WeakMap()))
	let found = byEnv.get(env)
	if (found === undefined) byEnv.set(env, (found = findRewrites(ast, env)))
	return found
}

/** Worked out once for a node where it is, as a menu, an inspector and a canvas all ask, and a program is only ever replaced. */
const rewrites = new WeakMap<AST, WeakMap<object, readonly Rewrite[]>>()

function findRewrites(ast: AST, env: Env): Rewrite[] {
	const bare = withoutMeta(ast)
	if (bare.kind !== 'call') return []
	const own = print(bare.head)
	const seen = new Set([print(bare)])
	const found: Rewrite[] = []
	const add = (next: AST, way: Rewrite['way']): void => {
		if (next.kind !== 'call' || seen.has(print(next)) || (way === 'across' && print(next.head) === own)) return
		seen.add(print(next))
		found.push({
			ast: ast.kind === 'meta' ? new MetaAST(ast.metadata, next) : next,
			label: saidOf(next, env),
			head: print(next.head),
			way,
		})
	}
	// Going down is what evaluating a step does: what it goes down to is only for what is beside it.
	const down = expand(bare, env)
	if (down !== bare) seen.add(print(down))
	for (const up of abstract(bare, env)) add(up, 'up')
	if (down !== bare) for (const beside of abstract(down, env)) add(beside, 'across')
	return found
}

/** Replace a literal, keeping metadata around it. */
export function withLiteral(ast: AST, value: number | string | boolean): AST {
	return ast.kind === 'meta'
		? new MetaAST(ast.metadata, new LitAST(value))
		: new LitAST(value)
}

/** The literal a node holds, seeing through metadata. */
export function literalOf(ast: AST): LitAST | null {
	const inner = ast.kind === 'meta' ? ast.expr : ast
	return inner.kind === 'lit' ? inner : null
}

/** What a row is, to head an inspector with. */
export interface Inspection {
	/** What it is called: its name, or the label of what it is an argument for. */
	readonly name: string
	/** The function it is a call of, if it is one. */
	readonly fn: string | null
	/** The row that holds it, if there is one. */
	readonly outer: string | null
}

export function inspectionOf(root: AST, env: Env, path: string): Inspection | null {
	const parts = path.split('/')
	let node = root
	let nodeEnv = env
	let own: Slot | undefined
	for (const key of parts) {
		own = slotCalled(viewOf(node, nodeEnv), key)
		if (own === undefined) return null
		node = own.ast
		nodeEnv = own.env
	}
	return {
		name: titleOf(own!),
		fn: viewOf(node, nodeEnv).head?.label ?? null,
		outer: parts.length > 1 ? parts.slice(0, -1).join('/') : null,
	}
}
