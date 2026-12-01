/**
 * `solve`: working backward from a value to an edit. Evaluation changes nothing,
 * and neither does this: it makes a new AST.
 *
 * It goes down from the node to something it can change, the way a value would
 * have come up. Only a literal changes, so a name leads to what it is bound to,
 * and a call to a closure leads through its body to the arguments. A function's
 * own literals stay, since other calls share them.
 *
 * Spec: spec/eval.md — Working backward
 */

import { isHidden, isPinned, lit, unnamed } from './build.js'
import { desugar } from './desugar.js'
import { childrenOf } from './naming.js'
import { callParameters } from './infer.js'
import {
	enterNode,
	evaluate,
	type GlispClosure,
	isGlispClosure,
	coerceTo,
	type HostInverse,
	isTypedHostFn,
	type TypedHostFn,
	UNSET,
	isTypeValue,
	writtenTypeOf,
	constructorOf,
	lookupBareName,
	pathTarget,
	pushLetFrame,
} from './eval.js'
import {
	AccessAST,
	type AST,
	CallAST,
	type Diagnostic,
	type Env,
	type Frame,
	FnAST,
	LetAST,
	type LitAST,
	MetaAST,
	RecordAST,
	SpreadAST,
	UnquoteAST,
	VecAST,
} from './types.js'

export interface Solved {
	/** The new root, or null if there is no way to the value. */
	readonly ast: AST | null
	readonly diagnostics: readonly Diagnostic[]
}

/** Literals to change, and what to. */
type Edits = ReadonlyMap<LitAST, unknown>

const NOTHING: Edits = new Map()
/** What a reference that is followed back to itself is stopped with, as evaluating it says. */
const CIRCULAR = 'circular reference: this refers back to itself'
const MAX_DEPTH = 200

/** Whether a frame is only where a node is, each name in it being read from itself, with no arguments of a call. */
const isOfNode = (frame: Frame): boolean => {
	for (const { env } of frame.bindings?.values() ?? []) if (env !== frame) return false
	return true
}

/**
 * Whether two envs are the same place in the tree. A frame is made anew each time a node is
 * entered, so those of the same nodes are the same; one of a call is itself only.
 */
const samePlace = (a: Env, b: Env): boolean => {
	for (; a !== b; a = a.parent, b = b.parent) {
		if (a === null || b === null || a.ast !== b.ast || !isOfNode(a) || !isOfNode(b)) return false
	}
	return true
}
const MAX_STEPS = 10_000
const TOLERANCE = 1e-9
const SIGNIFICANT_DIGITS = 12

export interface SolveOptions {
	/**
	 * Nodes that stay as they are for this edit, as if pinned: what a host has just set, for the
	 * rest of what it does not to move it.
	 */
	readonly held?: ReadonlySet<AST>
	/**
	 * Functions a host has gone into, by a call to each: what is written in their bodies can be
	 * changed, for every call to them. Otherwise it stays, as other calls share it.
	 */
	readonly open?: ReadonlySet<FnAST>
	/**
	 * Where `node` is in a root, for one in the body of a function, which is somewhere only by
	 * way of a call: the node there now, and what it sees.
	 */
	readonly at?: (root: AST) => { readonly node: AST; readonly env: Env } | null
}

/**
 * `root` in `env`, edited so that `node`, somewhere in it, evaluates to `value`.
 * What is unchanged stays `===`.
 */
export function solve(root: AST, env: Env, node: AST, value: unknown, options: SolveOptions = {}): Solved {
	const held = options.held ?? new Set<AST>()
	const locks = new Map<AST, AST>()
	const named = new Map<AST, AST>()
	const places = placesIn(root, env, locks, named)
	// What is named among others is asked of by what it is without its name, which is nowhere in
	// the root itself: it is the element that has the name.
	node = named.get(node) ?? node
	const nodeEnv = places.has(node) ? places.get(node) : options.at?.(root)?.env
	if (nodeEnv === undefined) {
		return failure(node, env, 'not a node that can be edited')
	}
	const opened = new Set<AST>()
	const open = (ast: AST): void => {
		opened.add(ast)
		childrenOf(ast).forEach(open)
	}
	for (const fn of options.open ?? []) if (fn.body !== null) open(fn.body)
	// What is in something locked is locked too, as a path into it is.
	const lockedBy = locks.get(node)
	if (lockedBy !== undefined) return failure(lockedBy, env, 'locked')

	/** Set while working out what to call a function with: all that may change. */
	let probe: LitAST | null = null

	let steps = 0
	let reason: { ast: AST; env: Env; message: string } | null = null
	const stop = (ast: AST, at: Env, message: string): null => {
		reason ??= { ast, env: at, message }
		return null
	}

	const merge = (all: readonly (Edits | null)[]): Edits | null => {
		const merged = new Map<LitAST, unknown>()
		for (const edits of all) {
			if (edits === null) return null
			for (const [literal, next] of edits) {
				if (merged.has(literal) && !same(merged.get(literal), next)) {
					return stop(literal, env, 'used in places that want different values')
				}
				merged.set(literal, next)
			}
		}
		return merged
	}

	/** The references being followed now, each with where it is read from. */
	const following = new Map<AST, Env[]>()
	/** What `follow` comes to, unless `ast` in `at` is already being followed, which goes nowhere. */
	const followed = (ast: AST, at: Env, follow: () => Edits | null): Edits | null => {
		const from = following.get(ast) ?? []
		if (from.some(env => samePlace(env, at))) return stop(ast, at, CIRCULAR)
		following.set(ast, from)
		from.push(at)
		try {
			return follow()
		} finally {
			from.pop()
		}
	}

	const back = (ast: AST, at: Env, wanted: unknown, depth: number): Edits | null => {
		if (++steps > MAX_STEPS || depth > MAX_DEPTH) {
			return stop(ast, at, 'too far to work backward')
		}
		if (same(evaluate(ast, at).value, wanted)) return NOTHING
		if (held.has(ast)) return stop(ast, at, 'held where it is by this edit')
		const next = (child: AST, childEnv: Env, childWanted: unknown) =>
			back(child, childEnv, childWanted, depth + 1)

		switch (ast.kind) {
			case 'lit':
				if (probe !== null ? ast !== probe : !places.has(ast) && !opened.has(ast)) {
					return stop(ast, at, 'part of a function, which other calls share')
				}
				return typeof ast.value === typeof wanted
					? new Map([[ast, wanted]])
					: stop(ast, at, 'cannot hold that type of value')
			case 'meta':
				if (isHidden(ast)) return stop(ast, at, 'bypassed')
				return isPinned(ast)
					? stop(ast, at, 'locked')
					: next(ast.expr, at, wanted)
			case 'unquote':
				return next(ast.expr, at, wanted)
			case 'sym': {
				const target = lookupBareName(ast.name, at)
				return target === null
					? stop(ast, at, `unresolvable name: ${ast.name}`)
					: followed(ast, at, () => next(target.ast, target.env, wanted))
			}
			case 'path': {
				const target = pathTarget(ast.segments, at)
				if ('message' in target) return stop(ast, at, target.message)
				// What it goes through being pinned, what is in it is as well.
				for (const step of stepsOf(ast.segments, at)) {
					if (isPinned(step.parent) && step.parent !== target.ast) return stop(step.parent, at, 'locked')
				}
				return followed(ast, at, () => next(target.ast, target.env, wanted))
			}
			case 'let':
				return ast.body === null
					? stop(ast, at, 'has no value to change')
					: next(ast.body, pushLetFrame(ast, at), wanted)
			case 'vec': {
				if (!Array.isArray(wanted) || wanted.length !== ast.elements.length) {
					return stop(ast, at, 'cannot become a value of another shape')
				}
				if (ast.elements.some(element => element.kind === 'spread')) {
					return stop(ast, at, 'has a spread, so its elements are not its own')
				}
				const inside = enterNode(ast, at)
				return merge(ast.elements.map((e, i) => next(e, inside, wanted[i])))
			}
			case 'record': {
				const keys = isRecord(wanted) ? Object.keys(wanted) : null
				if (
					keys === null ||
					keys.length !== ast.fields.length ||
					ast.fields.some(f => f instanceof SpreadAST || !keys.includes(f[0]))
				) {
					return stop(ast, at, 'cannot become a value of another shape')
				}
				const inside = enterNode(ast, at)
				return merge(
					ast.fields.map(field => {
						const [key, child] = field as readonly [string, AST]
						return next(child, inside, (wanted as Record<string, unknown>)[key])
					})
				)
			}
			case 'access': {
				const target = evaluate(ast.target, at).value
				return isRecord(target)
					? next(ast.target, at, { ...target, [ast.key]: wanted })
					: stop(ast, at, 'not a field of a record')
			}
			case 'call':
				return backCall(ast, at, wanted, next)
			default:
				return stop(ast, at, 'cannot be worked backward')
		}
	}

	const backCall = (
		ast: CallAST,
		at: Env,
		wanted: unknown,
		next: (child: AST, childEnv: Env, childWanted: unknown) => Edits | null
	): Edits | null => {
		const inside = enterNode(ast, at)
		if (ast.head.kind === 'sym') {
			if (ast.head.name === '^') {
				const [expr] = ast.args
				return expr === undefined
					? stop(ast, at, 'has nothing to change')
					: next(expr, inside, wanted)
			}
			if (['?', '|>', 'overload'].includes(ast.head.name)) {
				return stop(ast, at, `cannot be worked backward through ${ast.head.name}`)
			}
		}
		if (desugar(ast).kind === 'fn') return stop(ast, at, 'is a function')
		if (ast.args.some(arg => arg.kind === 'spread')) {
			return stop(ast, at, 'has a spread, so its arguments are not its own')
		}

		const head = evaluate(ast.head, inside).value
		if (isGlispClosure(head)) {
			if (head.ast.body === null) return stop(ast, at, 'has no body')
			return next(head.ast.body, bodyEnv(head, ast, inside), wanted)
		}
		const type = writtenTypeOf(ast.head, inside) ?? (isTypeValue(head) && head.apply === undefined ? head : null)
		const made = type === null ? null : constructorOf(type)
		if (made !== null) return backConstruct(ast, at, inside, made, wanted, next)
		const inverse = isTypedHostFn(head) ? head.inverse : undefined
		if (inverse === undefined) return stop(ast, at, 'has no way back')

		// As the function itself would get them, with what failed being the default.
		const { paramTypes, variadicTail, alsoTakes } = head as TypedHostFn
		const args = ast.args.map((arg, i) => {
			const { value } = evaluate(arg, inside)
			const type = paramTypes[i] ?? variadicTail
			return type === undefined || alsoTakes?.fits(value) === true ? value : coerceTo(type, value)
		})
		for (const index of argumentOrder(ast.args, inside)) {
			const needed = askInverse(inverse, index, wanted, args)
			if (needed === undefined || !isUsable(needed)) continue
			const edits = next(ast.args[index]!, inside, needed)
			if (edits !== null) return edits
		}
		return stop(ast, at, 'no argument can make that value')
	}

	/**
	 * A value made by calling its type goes back to what it was given for each part of it, all at
	 * once, as its constructor's way back says what each part is. What was not given is the
	 * default, and stays so.
	 */
	const backConstruct = (
		ast: CallAST,
		at: Env,
		inside: Env,
		made: TypedHostFn,
		wanted: unknown,
		next: (child: AST, childEnv: Env, childWanted: unknown) => Edits | null
	): Edits | null => {
		const names = made.paramNames ?? []
		const current = evaluate(ast, at).value
		if (Array.isArray(current) && (!Array.isArray(wanted) || wanted.length !== current.length)) {
			return stop(ast, at, 'cannot become a value of another shape')
		}
		const count = Math.max(names.length, made.variadicTail === undefined ? 0 : ast.args.length)
		const edits: Array<Edits | null> = []
		for (let i = 0; i < count; i++) {
			const part = askInverse(made.inverse!, i, wanted, [])
			if (part === undefined) return stop(ast, at, 'cannot become a value of another shape')
			const arg = (i < names.length ? ast.kwargs?.get(names[i]!) : undefined) ?? ast.args[i]
			if (arg !== undefined) edits.push(next(arg, inside, part))
			else if (!same(askInverse(made.inverse!, i, current, []), part)) {
				return stop(ast, at, 'has nothing written for what would change')
			}
		}
		return merge(edits)
	}

	/** What an inverse says, one that fails on what it is given having nothing to say. */
	const askInverse = (
		inverse: HostInverse,
		index: number,
		result: unknown,
		args: readonly unknown[]
	): unknown => {
		try {
			return inverse(index, result, args, { invert })
		} catch {
			return undefined
		}
	}

	const invert = (fn: unknown, result: unknown, current: unknown): unknown => {
		const outer = probe
		const argument = lit(current as never) as LitAST
		probe = argument
		try {
			let edits: Edits | null = null
			if (isGlispClosure(fn) && fn.ast.body !== null) {
				const call = new CallAST(argument, [argument])
				edits = back(fn.ast.body, bodyEnv(fn, call, null), result, 0)
			} else if (isTypedHostFn(fn) && fn.inverse !== undefined) {
				const needed = askInverse(fn.inverse, 0, result, [current])
				return needed === undefined || !isUsable(needed) ? undefined : needed
			}
			if (edits === null) return undefined
			return edits.has(argument) ? edits.get(argument) : current
		} finally {
			probe = outer
		}
	}

	const edits = back(node, nodeEnv, value, 0)
	if (edits === null) {
		const { ast, env: at, message } = reason ?? { ast: node, env, message: 'no way' }
		return failure(ast, at, message)
	}
	if (edits.size === 0) return { ast: root, diagnostics: [] }

	// What is wanted as it already is was not asked to change, and can follow what was: as what
	// refers to a part that is moved does, which wanting it to stay would never allow.
	const before = evaluate(node, nodeEnv).value
	const asked = whereChanged(value, before)

	/** The root with these edits, if it does come to the value. */
	const attempt = (edits: Edits): AST | null => {
		const rebuilt = new Map<AST, AST>()
		const next = withEdits(root, edits, rebuilt)
		const now = rebuilt.get(node) ?? node
		const after = placesIn(next, env)
		// What is in a function is where the host says it is, in what it sees there now.
		const there = after.has(now) ? null : options.at?.(next)
		const got = there ? evaluate(there.node, there.env).value : evaluate(now, after.get(now) ?? nodeEnv).value
		return same(got, value) || (asked !== value && same(got, asked)) ? next : null
	}
	const ast = attempt(withoutNoise(edits)) ?? attempt(edits)
	return ast === null
		? failure(node, nodeEnv, 'used in places that do not add up to that value')
		: { ast, diagnostics: [] }
}

/**
 * `wanted`, with each part of it that is as it is in `before` left to come to whatever it does:
 * `wanted` itself if no part of it is, or if all of it is.
 */
function whereChanged(wanted: unknown, before: unknown): unknown {
	const part = (value: unknown, was: unknown): unknown => {
		if (value === UNSET || same(was, value)) return UNSET
		if (Array.isArray(value) && Array.isArray(was) && value.length === was.length) {
			return value.map((each, i) => part(each, was[i]))
		}
		if (isRecord(value) && isRecord(was) && Object.keys(value).length === Object.keys(was).length) {
			return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, key in was ? part(each, was[key]) : each]))
		}
		return value
	}
	const loosened = part(wanted, before)
	// All of it as it was is nothing to do, and none of it is what was asked as it was asked.
	return loosened === UNSET || !hasUnset(loosened, wanted) ? wanted : loosened
}

/** Whether `loosened` leaves something to come to whatever it does that `wanted` does not. */
function hasUnset(loosened: unknown, wanted: unknown): boolean {
	if (loosened === UNSET) return wanted !== UNSET
	if (Array.isArray(loosened) && Array.isArray(wanted)) return loosened.some((each, i) => hasUnset(each, wanted[i]))
	if (isRecord(loosened) && isRecord(wanted)) return Object.keys(loosened).some(key => hasUnset(loosened[key], wanted[key]))
	return false
}

/** The edits, without what arithmetic left in the last digits of a number. */
function withoutNoise(edits: Edits): Edits {
	return new Map(
		[...edits].map(([literal, value]) => [
			literal,
			typeof value === 'number' && Number.isFinite(value)
				? Number(value.toPrecision(SIGNIFICANT_DIGITS))
				: value,
		])
	)
}

function failure(ast: AST, env: Env, message: string): Solved {
	return {
		ast: null,
		diagnostics: [{ level: 'error', message, source: { ast, env } }],
	}
}

/** What a closure's body sees when called with these arguments as written. */
export function bodyEnv(closure: GlispClosure, call: CallAST, callEnv: Env): Env {
	const bindings = new Map<string, { ast: AST; env: Env }>()
	closure.ast.params.forEach((param, i) => {
		const arg = call.kwargs?.get(param.name) ?? call.args[i]
		if (arg !== undefined) bindings.set(param.name, { ast: arg, env: callEnv })
	})
	return { ast: closure.ast, parent: closure.capturedEnv, bindings }
}

/**
 * Which argument to try changing first: a literal, as that changes nothing else, then what
 * refers to a parameter that says to be changed first, and then a later one before an
 * earlier one, as what comes later is less of what a call is.
 */
const isLiteralArg = (arg: AST) =>
	arg.kind === 'meta' ? !isPinned(arg) && arg.expr.kind === 'lit' : arg.kind === 'lit'

function argumentOrder(args: readonly AST[], env: Env): number[] {
	const isLiteral = isLiteralArg
	const later = args.map((_, i) => args.length - 1 - i)
	const others = later.filter(i => !isLiteral(args[i]!))
	const first = others.filter(i => leadsToChangedFirst(args[i]!, env))
	return [
		...later.filter(i => isLiteral(args[i]!)),
		...first,
		...others.filter(i => !first.includes(i)),
	]
}

/** The key of what a type says, for what is in a parameter of it to be changed first. */
const CHANGES_FIRST = 'changesFirst'

/** Where each step down of a path gets to, and what it was in. */
function* stepsOf(
	segments: ReadonlyArray<'..' | string | number>,
	env: Env
): Generator<{ readonly parent: AST; readonly parentEnv: Env; readonly ast: AST }> {
	for (let i = 1; i < segments.length; i++) {
		const segment = segments[i]
		if (segment === '/' || segment === '..') continue
		const parent = pathTarget(segments.slice(0, i), env)
		const child = pathTarget(segments.slice(0, i + 1), env)
		if ('message' in parent || 'message' in child) return
		yield { parent: parent.ast, parentEnv: parent.env, ast: child.ast }
	}
}

/**
 * Whether working back through `arg` comes first to what is to be changed first: a path through such
 * a parameter, or a call whose argument it would go into first does, as `(+ ../a/center:/0 ../a/radius:)`
 * comes to the center. A literal in it comes first, and changes nothing else.
 */
function leadsToChangedFirst(arg: AST, env: Env, depth = 0): boolean {
	if (depth > MAX_DEPTH) return false
	if (arg.kind === 'meta') return !isPinned(arg) && leadsToChangedFirst(arg.expr, env, depth + 1)
	if (arg.kind === 'path') return refersToChangedFirst(arg, env)
	if (arg.kind !== 'call') return false
	const inside = enterNode(arg, env)
	const [first] = argumentOrder(arg.args, inside)
	return first !== undefined && !isLiteralArg(arg.args[first]!) && leadsToChangedFirst(arg.args[first]!, inside, depth + 1)
}

/** Whether the path `arg` goes through a parameter whose type says to be changed first. */
function refersToChangedFirst(arg: AST, env: Env): boolean {
	const path = arg.kind === 'meta' ? arg.expr : arg
	if (path.kind !== 'path') return false
	for (const { parent, parentEnv, ast } of stepsOf(path.segments, env)) {
		const call = parent.kind === 'meta' ? parent.expr : parent
		if (call.kind !== 'call') continue
		const inside = enterNode(call, parentEnv)
		const head = evaluate(call.head, inside).value
		if (!isTypedHostFn(head)) continue
		const named = [...(call.kwargs ?? [])].find(([, value]) => value === ast)?.[0]
		const index =
			named === undefined
				? call.args.indexOf(ast)
				: (callParameters(call, inside)?.names.indexOf(named) ?? -1)
		const said = (head.paramTypes[index] ?? head.variadicTail)?.meta?.get(CHANGES_FIRST)
		if (index >= 0 && said?.kind === 'lit' && said.value === true) return true
	}
	return false
}

/**
 * The nodes of `root` that an edit can reach, with the env of each. A function
 * literal's insides are not among them, and neither is what `%` makes one of.
 */
/**
 * Each node of `root` that can be edited, with the env it stands in. Into `locks`, if given, what
 * of them is inside something locked, by the outermost `@` around it.
 */
function placesIn(root: AST, env: Env, locks?: Map<AST, AST>, named?: Map<AST, AST>): Map<AST, Env> {
	const places = new Map<AST, Env>()
	let lock: AST | null = null
	const visit = (ast: AST, at: Env): void => {
		if (ast.kind !== 'fn' && desugar(ast).kind === 'fn') return
		places.set(ast, at)
		const bare = unnamed(ast)
		if (bare !== ast && bare !== (ast as MetaAST).expr) named?.set(bare, ast)
		if (lock !== null) locks?.set(ast, lock)
		if (ast.kind === 'meta' && isPinned(ast) && lock === null) {
			lock = ast
			visit(ast.expr, at)
			lock = null
			return
		}
		switch (ast.kind) {
			case 'let': {
				const inside = pushLetFrame(ast, at)
				for (const [, value] of ast.bindings) visit(value, inside)
				if (ast.body !== null) visit(ast.body, inside)
				return
			}
			case 'vec': {
				const inside = enterNode(ast, at)
				for (const element of ast.elements) visit(element, inside)
				return
			}
			case 'record': {
				const inside = enterNode(ast, at)
				for (const field of ast.fields) {
					visit(field instanceof SpreadAST ? field.expr : field[1], inside)
				}
				return
			}
			case 'call': {
				const inside = enterNode(ast, at)
				visit(ast.head, inside)
				for (const arg of ast.args) visit(arg, inside)
				for (const value of ast.kwargs?.values() ?? []) visit(value, inside)
				return
			}
			case 'meta':
			case 'unquote':
			case 'spread':
				return visit(ast.expr, at)
			case 'access':
				return visit(ast.target, at)
			default:
				return
		}
	}
	visit(root, env)
	return places
}

/** `ast` with the edits made, noting in `rebuilt` what became what. */
function withEdits(ast: AST, edits: Edits, rebuilt: Map<AST, AST>): AST {
	const go = (node: AST): AST => {
		const next = rebuild(node)
		if (next !== node) rebuilt.set(node, next)
		return next
	}
	const changed = (before: readonly AST[], after: readonly AST[]) =>
		after.some((node, i) => node !== before[i])
	const rebuild = (node: AST): AST => {
		switch (node.kind) {
			case 'lit':
				return edits.has(node) ? lit(edits.get(node) as never) : node
			case 'let': {
				const values = node.bindings.map(([, value]) => go(value))
				const body = node.body === null ? null : go(node.body)
				return body === node.body &&
					!changed(node.bindings.map(([, value]) => value), values)
					? node
					: new LetAST(
							node.bindings.map(([name], i) => [name, values[i]!] as const),
							body
						)
			}
			case 'vec': {
				const elements = node.elements.map(go)
				return changed(node.elements, elements) ? new VecAST(elements) : node
			}
			case 'record': {
				let kept = true
				const fields = node.fields.map(field => {
					if (field instanceof SpreadAST) return field
					const value = go(field[1])
					if (value === field[1]) return field
					kept = false
					return [field[0], value] as const
				})
				return kept ? node : new RecordAST(fields, node.optional)
			}
			case 'call': {
				const args = node.args.map(go)
				const kwargs =
					node.kwargs === undefined
						? undefined
						: new Map([...node.kwargs].map(([key, value]) => [key, go(value)]))
				const kept =
					!changed(node.args, args) &&
					[...(kwargs ?? [])].every(([key, value]) => value === node.kwargs?.get(key))
				return kept ? node : new CallAST(node.head, args, kwargs)
			}
			case 'meta': {
				const expr = go(node.expr)
				return expr === node.expr ? node : new MetaAST(node.metadata, expr)
			}
			case 'unquote': {
				const expr = go(node.expr)
				return expr === node.expr ? node : new UnquoteAST(expr)
			}
			case 'access': {
				const target = go(node.target)
				return target === node.target ? node : new AccessAST(target, node.key)
			}
			case 'fn': {
				const body = node.body === null ? null : go(node.body)
				return body === node.body ? node : new FnAST(node.generics, node.params, node.returnType, body)
			}
			default:
				return node
		}
	}
	return go(ast)
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUsable(value: unknown): boolean {
	return typeof value !== 'number' || Number.isFinite(value)
}

/** Whether two values are the same, allowing for what arithmetic rounds off. */
function same(a: unknown, b: unknown): boolean {
	if (a === b || b === UNSET) return true
	if (typeof a === 'number' && typeof b === 'number') {
		return Math.abs(a - b) <= TOLERANCE * Math.max(1, Math.abs(a), Math.abs(b))
	}
	if (Array.isArray(a) && Array.isArray(b)) {
		return a.length === b.length && a.every((value, i) => same(value, b[i]))
	}
	if (isRecord(a) && isRecord(b)) {
		const keys = Object.keys(a)
		return (
			keys.length === Object.keys(b).length &&
			keys.every(key => key in b && same(a[key], b[key]))
		)
	}
	return false
}
