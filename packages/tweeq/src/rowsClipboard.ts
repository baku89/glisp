/**
 * Bindings on a clipboard: `name = expression`, a line to each, which is what a program
 * is written as too, and so what reads as more of them when it is pasted. A parameter is
 * copied the same way, by its name, and so can find one like it, or be a binding itself.
 */

import {
	argFits,
	type AST,
	type Env,
	infer,
	LetAST,
	LitAST,
	lookupBareName,
	MetaAST,
	nameOf,
	print,
	SymAST,
	type TypeValue,
	UNIT,
	unnamed,
	VecAST,
	writtenName,
} from '@glisp/lang'

import { readProgram } from './programSource'
import {
	actionsOf,
	boundOnlyOf,
	layersOf,
	layersVectorOf,
	type Slot,
	slotCalled,
	viewOf,
	type SlotAction,
	type SlotCommand,
	withLayerAdded,
	withoutCastTo,
	writtenAsType,
} from './structure'

const BINDING = 'binding:'

interface Reached {
	readonly chain: readonly Slot[]
	/** What holds the last of the chain. */
	readonly parent: AST
}

export function reach(root: AST, env: Env, path: string): Reached | null {
	const chain: Slot[] = []
	let node = root
	let nodeEnv = env
	let parent = root
	let expected: TypeValue | null = null
	for (const key of path.split('/')) {
		const slot = slotCalled(viewOf(node, nodeEnv, expected), key)
		if (slot === undefined) return null
		chain.push(slot)
		parent = node
		node = slot.ast
		nodeEnv = slot.env
		expected = slot.expected
	}
	return { chain, parent }
}

/** The program, with what holds the end of `chain` now `next`. */
export function withParent(chain: readonly Slot[], next: AST): AST {
	let node = next
	for (let i = chain.length - 2; i >= 0; i--) node = chain[i]!.replace(node)
	return node
}

/** That one of `SLOT_COMMANDS` as it is for the row at `path`, if it applies there. */
export function slotCommandAt(
	root: AST,
	env: Env,
	path: string,
	command: SlotCommand
): SlotAction | null {
	const slot = reach(root, env, path)?.chain.at(-1)
	return (slot && actionsOf(slot).find(({ id }) => id === command)) ?? null
}

/** Which of `SLOT_COMMANDS` apply to the row at `path`. */
export function slotCommandsAt(root: AST, env: Env, path: string): ReadonlySet<SlotCommand> {
	const slot = reach(root, env, path)?.chain.at(-1)
	return new Set(slot ? actionsOf(slot).flatMap(({ id }) => id ?? []) : [])
}

/** The program with that done to `rows`. Null if that makes no difference to any of them. */
export function withSlotCommand(
	root: AST,
	env: Env,
	rows: readonly string[],
	command: SlotCommand
): AST | null {
	let next = root
	for (const row of rows) {
		if (command === 'delete') {
			next = withoutNearest(next, env, row) ?? next
			continue
		}
		const chain = reach(next, env, row)?.chain
		const action = chain?.at(-1) && actionsOf(chain.at(-1)!).find(({ id }) => id === command)
		if (chain && action && 'apply' in action) next = withParent(chain, action.apply())
	}
	return print(next) === print(root) ? null : next
}

/** What that puts on the clipboard for `rows`, a line to each. */
export function copiedBySlotCommand(
	root: AST,
	env: Env,
	rows: readonly string[],
	command: SlotCommand
): string {
	return rows
		.flatMap(row => {
			const action = slotCommandAt(root, env, row, command)
			return action && 'copy' in action ? [action.copy()] : []
		})
		.join('\n')
}

/**
 * The program with each of the rows at `paths` taken out, or, if it is needed where it is, left
 * empty there: `()`, which a typed slot turns into what it wants, for something to go there
 * again. Null if nothing changes.
 */
export function withBlanks(root: AST, env: Env, paths: readonly string[]): AST | null {
	let next = root
	for (const path of paths) {
		const chain = reach(next, env, path)?.chain
		const slot = chain?.at(-1)
		if (!chain || !slot) continue
		const removed = slot.remove?.()
		if (removed !== undefined) {
			next = withParent(chain, removed)
			continue
		}
		const { ast } = slot
		const bare = ast.kind === 'meta' ? ast.expr : ast
		if (bare.kind === 'lit' && bare.value === UNIT) continue
		next = withParent(chain, slot.replace(ast.kind === 'meta' ? new MetaAST(ast.metadata, BLANK) : BLANK))
	}
	return next === root ? null : next
}

const BLANK = new LitAST(UNIT)

/**
 * The program without the row at `path`, or if that cannot go, without the nearest of
 * what holds it that can: a part that is needed is deleted by deleting what needs it.
 */
export function withoutNearest(root: AST, env: Env, path: string): AST | null {
	const chain = reach(root, env, path)?.chain ?? []
	for (let i = chain.length - 1; i >= 0; i--) {
		const removed = chain[i]!.remove?.()
		if (removed !== undefined) return withParent(chain.slice(0, i + 1), removed)
	}
	return null
}

const isBindingKey = (key: string): boolean => key.startsWith(BINDING)

/** The binding that the row at `path` is in, or is. */
function bindingOfRow(path: string): string | null {
	const keys = path.split('/')
	while (keys.length > 0 && !isBindingKey(keys.at(-1)!)) keys.pop()
	return keys.length === 0 ? null : keys.join('/')
}

const nameOfSlot = (slot: Slot): string | null =>
	isBindingKey(slot.key) ? slot.key.slice(BINDING.length) : (slot.parameter ?? null)

/** What to put on the clipboard for the rows at `paths`: those that go by a name. */
export function copiedRows(root: AST, env: Env, paths: readonly string[]): string {
	return paths
		.flatMap(path => {
			const last = reach(root, env, path)?.chain.at(-1)
			const name = last && nameOfSlot(last)
			return last && name ? [`${writtenName(name)} = ${print(writtenAsType(last.ast, last.expected, last.env))}`] : []
		})
		.join('\n')
}

/** A parameter that a value could be given, under a row. */
interface Place {
	readonly name: string
	readonly expected: TypeValue | null
	readonly env: Env
	/** The program, with the parameter being `value`. */
	put(value: AST): AST
}

const isArgument = (slot: Slot): boolean => /^(arg|kw:|field:)/.test(slot.key)

/** What is said about what is in a place stays there, whatever comes to be in it. */
function keepingMeta(current: AST, next: AST): AST {
	if (current.kind !== 'meta') return next
	return new MetaAST(current.metadata, next.kind === 'meta' ? next.expr : next)
}

/** The parameters of what a row comes to, and of what it is made of, the nearest first. */
function placesIn(row: Slot, program: (node: AST) => AST): Place[] {
	const places: Place[] = []
	const queue = [{ ast: row.ast, env: row.env, expected: row.expected, program }]
	for (const { ast, env, expected, program } of queue) {
		const view = viewOf(ast, env, expected)
		for (const slot of view.slots) {
			if (!isArgument(slot)) continue
			const within = (child: AST) => program(slot.replace(child))
			if (slot.parameter !== undefined) {
				places.push({
					name: slot.parameter,
					expected: slot.expected,
					env: slot.env,
					put: value => within(keepingMeta(slot.ast, withoutCastTo(slot.expected, value, slot.env))),
				})
			}
			queue.push({ ast: slot.ast, env: slot.env, expected: slot.expected, program: within })
		}
		for (const missing of view.missing) {
			places.push({
				name: missing.parameter,
				expected: missing.expected,
				env,
				put: value => program(missing.give(value)),
			})
		}
	}
	return places
}

function fits(value: AST, expected: TypeValue | null, env: Env): boolean {
	if (expected === null) return true
	const type = infer(value, env)
	return type === null || argFits(value, type, expected)
}

/**
 * `value` if it fits, or else the nearest of what it is made of that does and is known to:
 * the path a shape is drawn with, for a place that wants a path. Null if nothing in it fits.
 */
function fittedPart(value: AST, expected: TypeValue | null, env: Env): AST | null {
	if (fits(value, expected, env)) return value
	if (expected === null) return null
	const queue = [{ ast: value, env }]
	for (const { ast, env } of queue) {
		for (const slot of viewOf(ast, env).slots) {
			if (!isArgument(slot)) continue
			const type = infer(slot.ast, slot.env)
			if (type !== null && argFits(slot.ast, type, expected)) return unnamed(slot.ast)
			queue.push({ ast: slot.ast, env: slot.env })
		}
	}
	return null
}

/**
 * The program with `value` where the row at `path` has a place for it. By name, among the
 * parameters of what the row is made of. Or else in the row itself, which was chosen by
 * hand, if `alone` says that nothing else is coming to it too, as much of it as fits there.
 */
function landed(
	root: AST,
	env: Env,
	path: string,
	name: string,
	value: AST,
	alone: boolean
): AST | null {
	const chain = reach(root, env, path)?.chain
	const row = chain?.at(-1)
	if (!chain || !row) return null
	const program = (node: AST) => withParent(chain, row.replace(node))
	const places = placesIn(row, program).filter(place => fits(value, place.expected, place.env))

	const named = places.find(place => place.name === name)
	if (named) return named.put(value)
	if (!alone || isBindingKey(row.key)) return null
	const part = fittedPart(value, row.expected, row.env)
	return part === null ? null : program(keepingMeta(row.ast, part))
}

/**
 * The program with what is on the clipboard given to the rows at `paths`, each of which
 * has a place for all of it, or null if none does.
 */
export function pastedArguments(
	root: AST,
	env: Env,
	paths: readonly string[],
	text: string
): AST | null {
	const reading = readProgram(text)
	if (!('ast' in reading) || reading.ast.kind !== 'let' || reading.ast.bindings.length === 0) return null
	const { bindings } = reading.ast

	let next: AST | null = null
	for (const path of paths) {
		const given: AST | null = bindings.reduce<AST | null>(
			(program, [name, value]) =>
				program && landed(program, env, path, name, value, bindings.length === 1),
			next ?? root
		)
		if (given !== null) next = given
	}
	return next
}

/** The program without the rows at `paths`, those that can go. */
export function withoutRows(root: AST, env: Env, paths: readonly string[]): AST {
	return paths.reduce<AST>((next, path) => {
		const reached = reach(next, env, path)
		const removed = reached?.chain.at(-1)?.remove?.()
		return reached && removed ? withParent(reached.chain, removed) : next
	}, root)
}

/** `name`, or the next of its kind if that is taken: `c` is followed by `c2`. */
function freeName(name: string, isTaken: (name: string) => boolean): string {
	if (!isTaken(name)) return name
	const [, stem, digits] = /^(.*?)(\d*)$/.exec(name)!
	let n = digits === '' ? 2 : Number(digits) + 1
	while (isTaken(`${stem}${n}`)) n++
	return `${stem}${n}`
}

/**
 * The program with what is on the clipboard as more bindings: after the binding that the
 * row at `after` is in, in what holds it, or else at the end. Null if it does not read as
 * bindings. They refer to what they referred to, and to each other under the names they
 * have now, none of which hides anything that can be seen from there.
 */
/**
 * Where what is pasted goes among what is drawn: right after the row selected, as it is written,
 * or in front of what is selected or behind it, which with nothing selected is of everything.
 */
export type PasteWhere = 'after' | 'front' | 'back'

/**
 * Of `rows`, the one in front of the others that the last of them is beside, or the one behind
 * them: what something goes next to, to be in front of all of them or behind all of them.
 */
export function outermostRow(root: AST, env: Env, rows: readonly string[], where: 'front' | 'back'): string | null {
	const bindings = rows.flatMap(row => bindingOfRow(row) ?? [])
	const last = bindings.at(-1)
	if (last === undefined) return null
	const holder = reach(root, env, last)?.parent
	if (holder?.kind !== 'let' && holder?.kind !== 'vec') return last
	const elements = holder.kind === 'vec' ? holder.elements : (layersVectorOf(holder)?.vector.elements ?? [])
	const inside = last.slice(0, last.lastIndexOf('/') + 1)
	const placed = bindings.flatMap(row => {
		if (row.slice(0, row.lastIndexOf('/') + 1) !== inside) return []
		const name = row.slice(inside.length + BINDING.length)
		const at = elements.findIndex(e => nameOf(e) === name)
		return at < 0 ? [] : [{ row, at }]
	})
	if (placed.length === 0) return last
	return placed.reduce((a, b) => ((where === 'front' ? b.at < a.at : b.at > a.at) ? b : a)).row
}

export function pastedRows(
	root: AST,
	env: Env,
	after: string | null,
	text: string,
	where: PasteWhere = 'after'
): { ast: AST; paths: string[] } | null {
	const reading = readProgram(text)
	if (!('ast' in reading)) return null
	// What was copied: what it binds, and what it draws, by name.
	const clip = reading.ast
	const clipLayered = layersVectorOf(clip)
	const items: (readonly [string, AST])[] = [
		...boundOnlyOf(clip),
		...(clipLayered?.vector.elements ?? []).flatMap(element => {
			const name = nameOf(element)
			return name === null ? [] : [[name, unnamed(element)] as const]
		}),
	]
	if (items.length === 0) return null

	const binding = after === null ? null : bindingOfRow(after)
	const reached = binding === null ? null : reach(root, env, binding)
	const holds = (node: AST | undefined) => node?.kind === 'let' || node?.kind === 'vec'
	const holder = holds(reached?.parent) ? reached!.parent : root
	if (holder.kind !== 'let' && holder.kind !== 'vec') return null
	const placed = holds(reached?.parent) ? reached : null

	const own = holder.kind === 'let' ? holder.bindings.map(([name]) => name) : []
	const taken = new Set([...own, ...layersOf(holder)])
	const seenFrom = placed?.chain.at(-1)?.env ?? env
	const isTaken = (name: string) => taken.has(name) || lookupBareName(name, seenFrom) !== null
	const added = items.map(([name, value]) => {
		const free = freeName(name, isTaken)
		taken.add(free)
		return [free, value] as const
	})

	const afterName = placed?.chain.at(-1)?.key.slice(BINDING.length)
	const elements = holder.kind === 'vec' ? holder.elements : (layersVectorOf(holder)?.vector.elements ?? null)
	// Beside what is drawn it is drawn too, right after it, or else in front of all of it.
	const beside = elements?.findIndex(e => nameOf(e) === afterName) ?? -1
	let next: AST
	if (elements !== null && (afterName === undefined || beside >= 0)) {
		// The first is in front. Behind all of it is the only place that is not next to one of them.
		const at = where === 'front' ? Math.max(beside, 0) : where === 'back' && beside < 0 ? elements.length : beside + 1
		next = added.reduceRight<AST>(
			(block, [name, value]) => withLayerAdded(block as LetAST | VecAST, name, value, at),
			holder
		)
	} else {
		if (holder.kind !== 'let') return null
		const found = holder.bindings.findIndex(([name]) => name === afterName)
		const at = found < 0 ? holder.bindings.length : found + 1
		next = new LetAST([...holder.bindings.slice(0, at), ...added, ...holder.bindings.slice(at)], holder.body)
	}

	const prefix = placed ? binding!.split('/').slice(0, -1) : []
	return {
		ast: placed ? withParent(placed.chain, next) : next,
		paths: added.map(([name]) => [...prefix, `${BINDING}${name}`].join('/')),
	}
}
