/**
 * `expand(ast, env)`: one step down the abstraction ladder.
 *
 * A call to a Glisp closure steps to the closure's body with the
 * parameters replaced by the argument expressions. The body is the next
 * rung, so `circle` defined in terms of `ellipse` expands to `ellipse`.
 *
 * `~expr` in the body marks an implementation detail: it is worked out
 * within this step, so its intermediate forms never appear on the ladder.
 * Only what is needed gets computed. A condition of `?` or an argument to
 * a host function is forced, while an argument that is merely passed along
 * stays as written:
 *
 *   pow = (=> [x: number a: number]: number (* ...~(repeat x a)))
 *   (pow (+ 1 1) (+ 1 2))  →  (* (+ 1 1) (+ 1 1) (+ 1 1))
 *
 * A host function can say what its calls expand to with `withExpansion`.

`~` never changes the final value, only where the rungs fall. See
 * docs/spec/eval.md (Multi-step evaluation / Abstraction ladder).
 */

import {
	enterNode,
	evaluate,
	type GlispClosure,
	type HostAbstraction,
	type HostExpansion,
	type HostExpansionContext,
	isGlispClosure,
	isTypedHostFn,
	lookupBareName,
	matchValue,
	pathTarget,
	SAME_AS,
	toAst,
	type TypedHostFn,
} from './eval.js'
import { childrenOf } from './naming.js'
import { print } from './print.js'
import { freeRefs } from './resolve.js'
import {
	AccessAST,
	type AST,
	CallAST,
	type Env,
	FnAST,
	type FnParam,
	HostAST,
	LetAST,
	LitAST,
	MetaAST,
	PathAST,
	RecordAST,
	type RecordEntry,
	SpreadAST,
	SymAST,
	UNIT,
	UnquoteAST,
	VecAST,
} from './types.js'

/**
 * Iterate `expand` from `ast` until a fixed point is reached. Returns the
 * sequence of intermediate ASTs (the "abstraction ladder" per
 * docs/spec/eval.md), starting with the input. The last entry is always
 * the fixed point: calling `expand` again yields the same node.
 *
 * `maxSteps` guards against pathologically slow but non-cyclic expansion.
 * Defaults to 64.
 */
export function expandLadder(
	ast: AST,
	env: Env,
	options?: { readonly maxSteps?: number }
): ReadonlyArray<AST> {
	const max = options?.maxSteps ?? 64
	const ladder: AST[] = [ast]
	let current = ast
	for (let i = 0; i < max; i++) {
		const next = expand(current, env)
		if (next === current) break
		ladder.push(next)
		current = next
	}
	return ladder
}

/**
 * Convenience: same as `expandLadder(ast, env).at(-1)`, only the
 * fully-expanded fixed point.
 */
export function expandAll(
	ast: AST,
	env: Env,
	options?: { readonly maxSteps?: number }
): AST {
	const ladder = expandLadder(ast, env, options)
	return ladder[ladder.length - 1]!
}

/** Forms with custom dispatch, which have no body to step into. */
const NON_EXPANDING = new Set(['|>', ':', 'overload'])

/**
 * One step of expansion. A closure call steps to its body, `?` steps to its
 * selected clause, and a name steps to what it is bound to. Anything else,
 * including a host function call, is a fixed point: its only remaining rung
 * is its value, from `evaluate`.
 *
 * A `~` that recurses without end leaves the call unexpanded, in keeping
 * with the rule that evaluation never throws on user errors.
 */
export function expand(ast: AST, env: Env): AST {
	// Metadata is about what it is on, and stays on it: what is under it steps.
	if (ast.kind === 'meta') {
		const next = expand(ast.expr, env)
		return next === ast.expr ? ast : new MetaAST(ast.metadata, next)
	}
	if (ast.kind === 'sym') return expandName(ast, env)
	if (ast.kind !== 'call') return ast
	if (ast.head.kind === 'sym' && NON_EXPANDING.has(ast.head.name)) return ast
	try {
		return new Step(env).callStep(ast) ?? ast
	} catch (e) {
		if (e instanceof RangeError) return ast
		throw e
	}
}

/**
 * A name steps to the expression it is bound to, without its metadata, which is
 * about the binding. It means the same thing here as it did there. What has no expression, as a host value does not, is a fixed
 * point, and so is one with a path in it, which is relative to where it is.
 */
function expandName(ast: SymAST, env: Env): AST {
	const definition = lookupBareName(ast.name, env)
	if (definition === null) return ast
	const bound = definition.ast.kind === 'meta' ? definition.ast.expr : definition.ast
	if (bound.kind === 'host' || freeRefs(definition.ast).paths.length > 0) return ast
	if (bound.kind === 'sym' && bound.name === ast.name) return ast
	return substitute(bound, new Map(), {
		captured: definition.env,
		caller: env,
		argFrees: new Set(),
	})
}

/**
 * The calls one rung up the ladder that `ast` could be written as, each coming to the same value:
 * what the host function it calls says, if it says. A path in what is passed along goes on reaching
 * what it did, however much further in or out it is now. None, for anything else.
 */
export function abstract(ast: AST, env: Env): AST[] {
	if (ast.kind !== 'call') return []
	const head = evaluate(ast.head, env).value
	if (!isTypedHostFn(head) || head.abstraction === undefined) return []
	try {
		const value = evaluate(ast, env).value
		return new Step(env)
			.abstractHost(head, head.abstraction, ast)
			.filter(up => sameValue(evaluate(up, env).value, value, env))
	} catch (e) {
		if (e instanceof RangeError) return []
		throw e
	}
}

/**
 * `call`, with each path in it that refers to something else in it written as what that comes to:
 * as one corner of a polygon is as high as another, which, written as another call, it need not
 * refer to for that, and has nothing there to refer to.
 */
function settledWithin(call: CallAST, env: Env): CallAST {
	const inside = new Set<AST>()
	const gather = (node: AST): void => {
		inside.add(node)
		childrenOf(node).forEach(gather)
	}
	gather(call)
	const settled = (node: AST, at: Env): AST => {
		if (node.kind === 'path') {
			const target = pathTarget(node.segments, at)
			return !('message' in target) && inside.has(target.ast) ? toAst(evaluate(node, at).value, at) : node
		}
		const within = node.kind === 'call' || node.kind === 'vec' || node.kind === 'record' ? enterNode(node, at) : at
		switch (node.kind) {
			case 'call':
				return new CallAST(node.head, node.args.map(arg => settled(arg, within)), mapValues(node.kwargs, value => settled(value, within)))
			case 'vec':
				return new VecAST(node.elements.map(element => settled(element, within)))
			case 'meta':
				return new MetaAST(node.metadata, settled(node.expr, at))
			default:
				return node
		}
	}
	return settled(call, env) as CallAST
}

/** Whether two values are the same: written the same, or so by what one of them says of the other. */
export function sameValue(a: unknown, b: unknown, env: Env): boolean {
	if (Object.is(a, b)) return true
	const says = (value: unknown, other: unknown): boolean => {
		const same = (value as { [SAME_AS]?: unknown } | null | undefined)?.[SAME_AS]
		return typeof same === 'function' && same.call(value, other) === true
	}
	return says(a, b) || says(b, a) || print(toAst(a, env)) === print(toAst(b, env))
}

/** `name → replacement`, where `null` marks a name bound inside the body. */
type Subst = ReadonlyMap<string, AST | null>

/**
 * State for one `expand` call. `passedAlong` holds the argument expressions
 * bound so far: they belong to the caller, so `~` leaves them unevaluated
 * unless a value is actually required.
 */
class Step {
	private readonly passedAlong = new Set<AST>()
	/** How far in each of what is passed along was from the call, where that is more than a child of it. */
	private readonly passedFrom = new Map<AST, number>()
	/** The vectors made here of what was given to a variadic parameter. */
	private readonly wrapped = new Set<AST>()

	constructor(private readonly env: Env) {}

	/** The next rung of a call, or null when it has none. */
	callStep(ast: CallAST): AST | null {
		const body = this.reduceHead(ast)
		return body === null ? null : this.lower(this.rebased(body))
	}

	/**
	 * `rung`, with a path in an argument going on reaching what it did from the call. An argument
	 * was a child of the call, and the rung stands where the call did: where it is now further in,
	 * or is the rung itself, a path out of it goes up by as much more or less. A vector made of what
	 * was given to a variadic parameter was not there, so what is in it is as if it were a child.
	 */
	private rebased(rung: AST): AST {
		const placed = (node: AST, depth: number, spread = false): AST => {
			if (this.passedAlong.has(node)) {
				const shift = depth - (this.passedFrom.get(node) ?? 1)
				const next = this.wrapped.has(node) && node.kind === 'vec'
					? new VecAST(node.elements.map(element => outward(element, spread ? shift : shift + 1)))
					: outward(node, shift)
				if (next !== node) this.passedAlong.add(next)
				return next
			}
			const level = isLevel(node, spread) ? depth + 1 : depth
			const within = (child: AST): AST => placed(child, level)
			switch (node.kind) {
				case 'call':
					return new CallAST(within(node.head), node.args.map(within), mapValues(node.kwargs, within))
				case 'vec':
					return new VecAST(node.elements.map(within))
				case 'record':
					return new RecordAST(
						node.fields.map(entry =>
							entry instanceof SpreadAST ? new SpreadAST(within(entry.expr)) : ([entry[0], within(entry[1])] as const)
						),
						node.optional
					)
				case 'let':
					return new LetAST(
						node.bindings.map(([n, v]) => [n, within(v)] as const),
						node.body === null ? null : within(node.body)
					)
				case 'meta':
					return new MetaAST(node.metadata, within(node.expr))
				case 'unquote':
					return new UnquoteAST(within(node.expr))
				case 'spread':
					return new SpreadAST(placed(node.expr, level, true))
				case 'access':
					return new AccessAST(within(node.target), node.key)
				default:
					return node
			}
		}
		return placed(rung, 0)
	}

	/** Step a call to its body, resolving any `?` at the body's tail. */
	private reduceHead(ast: CallAST): AST | null {
		if (isMatch(ast)) return this.resolveTail(this.selectClause(ast))
		const head = evaluate(ast.head, this.env).value
		if (isTypedHostFn(head) && head.expansion !== undefined) {
			return this.expandHost(head, head.expansion, ast)
		}
		if (!isGlispClosure(head) || head.ast.body === null) return null
		return this.resolveTail(this.instantiate(head, ast))
	}

	/**
	 * What a host function's arguments are, in the order of its parameters, and how to work them
	 * out: each as it is within the call written at `at`, which a path in it goes up out of.
	 */
	private hostArgs(fn: TypedHostFn, call: CallAST, at: CallAST = call): { args: Array<AST | undefined>; context: HostExpansionContext } | null {
		if (call.args.some(arg => arg.kind === 'spread')) return null
		const args: Array<AST | undefined> = [...call.args]
		fn.paramNames?.forEach((name, i) => {
			args[i] ??= call.kwargs?.get(name)
		})
		const within = enterNode(at, this.env)
		const context: HostExpansionContext = {
			value: ast => evaluate(ast, within).value,
			call: (name, value, callArgs) => {
				const target = lookupBareName(name, this.env)
				const means = target !== null && evaluate(target.ast, target.env).value === value
				return new CallAST(means ? new SymAST(name) : new HostAST(value), [...callArgs])
			},
		}
		return { args, context }
	}

	/**
	 * The calls one rung up that a host function says a call to it could be. All that is in what
	 * was passed is passed along, from as far in as it was, as a part of an argument can go anywhere.
	 */
	abstractHost(fn: TypedHostFn, abstraction: HostAbstraction, call: CallAST): AST[] {
		const given = this.hostArgs(fn, settledWithin(call, this.env), call)
		if (given === null) return []
		const along = (node: AST, depth: number, spread = false): void => {
			this.passedAlong.add(node)
			this.passedFrom.set(node, depth)
			const level = isLevel(node, spread) ? depth + 1 : depth
			for (const child of childrenOf(node)) along(child, level, node.kind === 'spread')
		}
		for (const arg of given.args) if (arg !== undefined) along(arg, 1)
		return abstraction(given.args, given.context).map(up => this.rebased(up))
	}

	/** The next rung that a host function says a call to it has. */
	private expandHost(
		fn: TypedHostFn,
		expansion: HostExpansion,
		call: CallAST
	): AST | null {
		const given = this.hostArgs(fn, call)
		if (given === null) return null
		const { args } = given
		for (const arg of args) {
			if (arg !== undefined) this.passedAlong.add(arg)
		}
		// What it is given may come to nothing it can go by, as what refers to nothing does: then
		// it has no next rung, as stepping no more throws than evaluating does.
		let next: AST | null
		try {
			next = expansion(args, given.context)
		} catch (e) {
			if (e instanceof RangeError) throw e
			return null
		}
		if (next === null) return null
		const along = (from: AST, to: AST) => this.passedAlong.has(from) && this.passedAlong.add(to)
		// What referred to an argument of the call, from within another, refers to where that is now.
		const referring = withOwnReferences(next, fn.paramNames ?? [], args, this.env, along)
		// A copy of what was passed along is as much passed along.
		return apart(referring, along)
	}

	private resolveTail(ast: AST): AST {
		let current = ast
		while (current.kind === 'call' && isMatch(current)) {
			current = this.selectClause(current)
		}
		return current
	}

	private selectClause(ast: CallAST): AST {
		const [valueAst, ...clauses] = ast.args
		if (valueAst === undefined) return new LitAST(UNIT)
		const value = evaluate(valueAst, this.env).value
		for (let i = 0; i + 1 < clauses.length; i += 2) {
			const pattern = clauses[i]!
			if (
				(pattern.kind === 'sym' && pattern.name === '_') ||
				matchValue(value, evaluate(pattern, this.env).value)
			) {
				return clauses[i + 1]!
			}
		}
		return new LitAST(UNIT)
	}

	/** The closure's body with its parameters replaced by the call's args. */
	private instantiate(closure: GlispClosure, call: CallAST): AST {
		const subst = this.bindArgs(closure, call)
		const argFrees = new Set<string>()
		for (const arg of subst.values()) {
			for (const name of freeRefs(arg).names) argFrees.add(name)
		}
		return apart(
			substitute(closure.ast.body!, subst, {
				captured: closure.capturedEnv,
				caller: this.env,
				argFrees,
			}),
			(from, to) => this.passedAlong.has(from) && this.passedAlong.add(to)
		)
	}

	private bindArgs(closure: GlispClosure, call: CallAST): Map<string, AST> {
		const subst = new Map<string, AST>()
		let next = 0
		for (const param of closure.ast.params) {
			let arg: AST
			if (param.variadic) {
				const given = call.kwargs?.get(param.name)
				arg = given ?? new VecAST(call.args.slice(next))
				if (given === undefined) this.wrapped.add(arg)
				next = call.args.length
			} else {
				arg =
					call.args[next++] ??
					call.kwargs?.get(param.name) ??
					new LitAST(UNIT)
			}
			this.passedAlong.add(arg)
			subst.set(param.name, arg)
		}
		return subst
	}

	/** Work out each `~` in a rung, leaving everything around it as written. */
	private lower(ast: AST): AST {
		if (this.passedAlong.has(ast)) return ast
		switch (ast.kind) {
			case 'unquote':
				return this.compute(ast.expr)
			case 'call': {
				// A `~` inside a clause of `?` waits until its clause is selected.
				if (isMatch(ast)) return ast
				return new CallAST(
					this.lower(ast.head),
					this.lowerList(ast.args),
					mapValues(ast.kwargs, v => this.lower(v))
				)
			}
			case 'vec':
				return new VecAST(this.lowerList(ast.elements))
			case 'record':
				return new RecordAST(
					ast.fields.map(entry => this.lowerField(entry)),
					ast.optional
				)
			case 'let':
				return new LetAST(
					ast.bindings.map(([n, v]) => [n, this.lower(v)] as const),
					ast.body === null ? null : this.lower(ast.body)
				)
			case 'access':
				return new AccessAST(this.lower(ast.target), ast.key)
			case 'meta':
				return new MetaAST(ast.metadata, this.lower(ast.expr))
			default:
				return ast
		}
	}

	private lowerField(entry: RecordEntry): RecordEntry {
		if (entry instanceof SpreadAST) {
			return entry.expr instanceof UnquoteAST
				? new SpreadAST(this.compute(entry.expr.expr))
				: entry
		}
		return [entry[0], this.lower(entry[1])] as const
	}

	private lowerList(items: ReadonlyArray<AST>): AST[] {
		return items.flatMap(item => {
			if (item.kind === 'spread' && item.expr.kind === 'unquote') {
				return inlineSpread(this.compute(item.expr.expr))
			}
			return [this.lower(item)]
		})
	}

	/** `~expr`: the operand itself is asked for, so an argument is forced. */
	private compute(ast: AST): AST {
		return this.passedAlong.has(ast) ? this.force(ast) : this.reduce(ast)
	}

	/** Reduce without leaving any rungs, forcing only what requires a value. */
	private reduce(ast: AST): AST {
		if (this.passedAlong.has(ast)) return ast
		switch (ast.kind) {
			case 'lit':
			case 'host':
				return ast
			case 'unquote':
				return this.compute(ast.expr)
			case 'vec':
				return new VecAST(
					ast.elements.flatMap(el =>
						el.kind === 'spread'
							? inlineSpread(this.reduce(el.expr))
							: [this.reduce(el)]
					)
				)
			case 'record':
				return new RecordAST(
					ast.fields.map(entry =>
						entry instanceof SpreadAST
							? new SpreadAST(this.force(entry.expr))
							: ([entry[0], this.reduce(entry[1])] as const)
					),
					ast.optional
				)
			case 'call': {
				const body = this.reduceHead(ast)
				return body === null ? this.force(ast) : this.reduce(body)
			}
			default:
				return this.force(ast)
		}
	}

	private force(ast: AST): AST {
		return toAst(evaluate(ast, this.env).value, this.env)
	}
}

function isMatch(ast: CallAST): boolean {
	return ast.head.kind === 'sym' && ast.head.name === '?'
}

function inlineSpread(ast: AST): AST[] {
	return ast.kind === 'vec' ? [...ast.elements] : [new SpreadAST(ast)]
}

function mapValues(
	map: ReadonlyMap<string, AST> | undefined,
	fn: (v: AST) => AST
): ReadonlyMap<string, AST> | undefined {
	if (map === undefined) return undefined
	return new Map([...map].map(([k, v]) => [k, fn(v)] as const))
}

/**
 * Whether a path counts a node as a level: `./` is the node a path is written in, `../` the one
 * around that. A vector that is spread is not one, as what is in it goes where the vector is.
 */
const isLevel = (ast: AST, spread = false): boolean =>
	ast.kind === 'let' || (ast.kind === 'vec' && !spread) || ast.kind === 'call' || ast.kind === 'record'

/**
 * `ast`, moved `shift` levels further in, so that each relative path in it that reaches out of
 * it goes up that many more levels, or fewer. A path that stays within `ast` is left alone.
 */
function outward(ast: AST, shift: number): AST {
	if (shift === 0) return ast
	const moved = (node: AST, depth: number, spread = false): AST => {
		if (node.kind === 'path') {
			if (node.segments[0] === '/') return node
			const ups = node.segments.findIndex(segment => segment !== '..')
			const up = ups === -1 ? node.segments.length : ups
			if (up < depth) return node
			return new PathAST([...new Array<'..'>(Math.max(0, up + shift)).fill('..'), ...node.segments.slice(up)])
		}
		const level = isLevel(node, spread) ? depth + 1 : depth
		const within = (child: AST): AST => moved(child, level)
		switch (node.kind) {
			case 'call':
				return new CallAST(within(node.head), node.args.map(within), mapValues(node.kwargs, within))
			case 'vec':
				return new VecAST(node.elements.map(within))
			case 'record':
				return new RecordAST(
					node.fields.map(entry =>
						entry instanceof SpreadAST ? new SpreadAST(within(entry.expr)) : ([entry[0], within(entry[1])] as const)
					),
					node.optional
				)
			case 'let':
				return new LetAST(
					node.bindings.map(([n, v]) => [n, within(v)] as const),
					node.body === null ? null : within(node.body)
				)
			case 'meta':
				return new MetaAST(node.metadata, within(node.expr))
			case 'unquote':
				return new UnquoteAST(within(node.expr))
			case 'spread':
				return new SpreadAST(moved(node.expr, level, true))
			case 'access':
				return new AccessAST(within(node.target), node.key)
			default:
				return node
		}
	}
	return moved(ast, 0)
}

interface Scope {
	readonly captured: Env
	readonly caller: Env
	/** Free names of the arguments, which binders in the body must not capture. */
	readonly argFrees: ReadonlySet<string>
}

/**
 * Replace parameters throughout a closure body, keeping names meaningful
 * once the body is moved to the call site:
 *
 * - A free name in the body that the caller has shadowed embeds the value
 *   it meant at the definition, since printing it by name would change it.
 * - A binder in the body that would capture an argument's free name is
 *   renamed.
 */
/**
 * `ast`, with what is in more than one place in it a node of its own in each: as an argument is
 * that a body or a host puts in twice, `[side side]` from a square. Each is then a place of its
 * own to work back to, a width and a height, and changing one is not changing the other.
 */
/** Where `target` is in `call`, each place, as the segments of a path from the call: its argument, and in that. */
function placesIn(call: CallAST, names: readonly string[], target: AST): (string | number)[][] {
	const found: (string | number)[][] = []
	const within = (node: AST, at: (string | number)[]): void => {
		if (node === target) found.push(at)
		else if (node.kind === 'vec') node.elements.forEach((element, i) => within(element, [...at, i]))
	}
	call.args.forEach((arg, j) => {
		const name = names[j]
		if (name !== undefined) within(arg, [`${name}:`])
	})
	for (const [name, arg] of call.kwargs ?? []) within(arg, [`${name}:`])
	return found
}

/**
 * `next`, which a call with `args` for `names` has been expanded to, with what in its arguments
 * referred to one of them by a path going up to the call, as a corner can to a size, referring to
 * where that argument is in `next`: and what went up past it going up as much further as it is in.
 */
function withOwnReferences(
	next: AST,
	names: readonly string[],
	args: readonly (AST | undefined)[],
	env: Env,
	along: (from: AST, to: AST) => void
): AST {
	if (next.kind !== 'call') return next
	const head = evaluate(next.head, env).value
	const nextNames = isTypedHostFn(head) ? (head.paramNames ?? []) : []
	const moved = new Map<string, (string | number)[][]>()
	const deeper = new Map<AST, number>()
	args.forEach((arg, i) => {
		const name = names[i]
		if (arg === undefined || name === undefined) return
		const places = placesIn(next, nextNames, arg)
		if (places.length === 0) return
		moved.set(`${name}:`, places)
		deeper.set(arg, places[0]!.length - 1)
	})
	if (moved.size === 0) return next
	// Of several places it went to, as a side goes to both of a size, the one across or down as what
	// refers to it is: the y of a place halving the height, rather than the width.
	const placeFor = (places: (string | number)[][], lane: number | null) =>
		places.find(place => place.at(-1) === lane) ?? places[0]!
	const walk = (node: AST, level: number, extra: number, lane: number | null = null): AST => {
		const further = deeper.get(node) ?? extra
		const rebuilt = ((): AST => {
			switch (node.kind) {
				case 'path': {
					const ups = node.segments.findIndex(segment => segment !== '..')
					const climbs = ups < 0 ? node.segments.length : ups
					if (climbs === 0) return node
					const toCall = level - further - 1
					const key = node.segments[climbs]
					const places = typeof key === 'string' ? moved.get(key) : undefined
					if (climbs === toCall && places !== undefined) {
						const to = placeFor(places, lane)
						return new PathAST([...new Array<'..'>(level - 1).fill('..'), ...to, ...node.segments.slice(climbs + 1)])
					}
					return climbs >= toCall && further > 0
						? new PathAST([...new Array<'..'>(further).fill('..'), ...node.segments])
						: node
				}
				case 'vec': {
					// Which element of an argument it is in, across or down.
					const elements = node.elements.map((element, i) => walk(element, level + 1, further, level === 1 ? i : lane))
					return elements.every((e, i) => e === node.elements[i]) ? node : new VecAST(elements)
				}
				case 'call': {
					const args = node.args.map(arg => walk(arg, level + 1, further, lane))
					const kwargs = mapValues(node.kwargs, value => walk(value, level + 1, further, lane))
					const same = args.every((a, i) => a === node.args[i]) && (node.kwargs === undefined || [...node.kwargs].every(([k, v]) => kwargs!.get(k) === v))
					return same ? node : new CallAST(node.head, args, kwargs)
				}
				case 'meta': {
					const expr = walk(node.expr, level, further, lane)
					return expr === node.expr ? node : new MetaAST(node.metadata, expr)
				}
				default:
					return node
			}
		})()
		if (rebuilt !== node) along(node, rebuilt)
		return rebuilt
	}
	const args2 = next.args.map(arg => walk(arg, 1, 0))
	const kwargs2 = mapValues(next.kwargs, value => walk(value, 1, 0))
	return new CallAST(next.head, args2, kwargs2)
}

function apart(ast: AST, copiedFrom: (from: AST, to: AST) => void = () => {}): AST {
	const seen = new WeakSet<AST>()
	const walk = (node: AST): AST => {
		if (seen.has(node)) {
			const copy = copied(node)
			copiedFrom(node, copy)
			return copy
		}
		seen.add(node)
		switch (node.kind) {
			case 'vec': {
				const elements = node.elements.map(walk)
				return elements.every((e, i) => e === node.elements[i]) ? node : new VecAST(elements)
			}
			case 'call': {
				const head = walk(node.head)
				const args = node.args.map(walk)
				const kwargs = mapValues(node.kwargs, walk)
				const same = head === node.head && args.every((a, i) => a === node.args[i]) &&
					(node.kwargs === undefined || [...node.kwargs].every(([k, v]) => kwargs!.get(k) === v))
				return same ? node : new CallAST(head, args, kwargs)
			}
			case 'meta': {
				const expr = walk(node.expr)
				return expr === node.expr ? node : new MetaAST(node.metadata, expr)
			}
			default:
				return node
		}
	}
	return walk(ast)
}

/** `ast` as new nodes, where they are what can be worked back to, the same in all else. */
function copied(ast: AST): AST {
	switch (ast.kind) {
		case 'lit':
			return new LitAST(ast.value)
		case 'sym':
			return new SymAST(ast.name)
		case 'vec':
			return new VecAST(ast.elements.map(copied))
		case 'call':
			return new CallAST(copied(ast.head), ast.args.map(copied), mapValues(ast.kwargs, copied))
		case 'record':
			return new RecordAST(
				ast.fields.map(entry =>
					entry instanceof SpreadAST ? new SpreadAST(copied(entry.expr)) : ([entry[0], copied(entry[1])] as const)
				),
				ast.optional
			)
		case 'meta':
			return new MetaAST(copied(ast.metadata) as RecordAST, copied(ast.expr))
		case 'access':
			return new AccessAST(copied(ast.target), ast.key)
		case 'spread':
			return new SpreadAST(copied(ast.expr))
		case 'unquote':
			return new UnquoteAST(copied(ast.expr))
		default:
			return ast
	}
}

function substitute(ast: AST, subst: Subst, scope: Scope): AST {
	const sub = (a: AST): AST => substitute(a, subst, scope)
	switch (ast.kind) {
		case 'sym': {
			const replacement = subst.get(ast.name)
			if (replacement === null) return ast
			if (replacement !== undefined) return replacement
			return resolveFreeName(ast, scope)
		}
		case 'lit':
		case 'host':
		case 'path':
			return ast
		case 'unquote':
			return new UnquoteAST(sub(ast.expr))
		case 'spread':
			return new SpreadAST(sub(ast.expr))
		case 'call':
			return new CallAST(
				sub(ast.head),
				ast.args.map(sub),
				mapValues(ast.kwargs, sub)
			)
		case 'vec':
			return new VecAST(ast.elements.map(sub))
		case 'record':
			return new RecordAST(
				ast.fields.map(entry =>
					entry instanceof SpreadAST
						? new SpreadAST(sub(entry.expr))
						: ([entry[0], sub(entry[1])] as const)
				),
				ast.optional
			)
		case 'access':
			return new AccessAST(sub(ast.target), ast.key)
		case 'meta':
			return new MetaAST(sub(ast.metadata) as RecordAST, sub(ast.expr))
		case 'let': {
			const { inner, rename } = enterScope(
				ast.bindings.map(([n]) => n),
				subst,
				scope
			)
			return new LetAST(
				ast.bindings.map(
					([n, v]) => [rename(n), substitute(v, inner, scope)] as const
				),
				ast.body === null ? null : substitute(ast.body, inner, scope)
			)
		}
		case 'fn': {
			const { inner, rename } = enterScope(
				[...ast.generics, ...ast.params.map(p => p.name)],
				subst,
				scope
			)
			const params: FnParam[] = ast.params.map(p => ({
				...p,
				name: rename(p.name),
				type: substitute(p.type, inner, scope),
			}))
			return new FnAST(
				ast.generics.map(rename),
				params,
				substitute(ast.returnType, inner, scope),
				ast.body === null ? null : substitute(ast.body, inner, scope)
			)
		}
	}
}

function resolveFreeName(ast: SymAST, scope: Scope): AST {
	const definition = lookupBareName(ast.name, scope.captured)
	if (definition === null) return ast
	if (definition === lookupBareName(ast.name, scope.caller)) return ast
	const { value } = evaluate(definition.ast, definition.env)
	return typeof value === 'number' ||
		typeof value === 'string' ||
		typeof value === 'boolean'
		? new LitAST(value)
		: new HostAST(value)
}

function enterScope(
	names: ReadonlyArray<string>,
	subst: Subst,
	scope: Scope
): { inner: Subst; rename: (name: string) => string } {
	const inner = new Map(subst)
	const renamed = new Map<string, string>()
	for (const name of names) {
		if (scope.argFrees.has(name)) {
			const fresh = freshName(name, scope.argFrees, names)
			renamed.set(name, fresh)
			inner.set(name, new SymAST(fresh))
		} else {
			inner.set(name, null)
		}
	}
	return { inner, rename: name => renamed.get(name) ?? name }
}

function freshName(
	name: string,
	taken: ReadonlySet<string>,
	siblings: ReadonlyArray<string>
): string {
	for (let i = 1; ; i++) {
		const candidate = `${name}_${i}`
		if (!taken.has(candidate) && !siblings.includes(candidate)) return candidate
	}
}
