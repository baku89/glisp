/**
 * Going up from several expressions at once, to a function none of them was a call to yet:
 * what they all say becomes its body, and what they say differently its parameters, so that
 * each is a call to it, coming to what it came to. See eval.md (Going up from several).
 */

import { named as namedAs, topType } from './build.js'
import { desugar } from './desugar.js'
import { enterNode, lookupBareName, namedChildrenOf, pathTarget, toAst } from './eval.js'
import { expectedTypeAt } from './expectedType.js'
import { callParameters } from './infer.js'
import { parse } from './parse.js'
import { childrenOf, withChildren, withReplaced } from './naming.js'
import { isBindingName } from './rename.js'
import { framesIn, fromRootToNode, withPathsFollowed } from './rewrap.js'
import {
	type AST,
	CallAST,
	type Env,
	FnAST,
	type FnParam,
	LetAST,
	nameOf,
	PathAST,
	SymAST,
	UNWRITTEN_RETURN,
	VecAST,
} from './types.js'

/** What the expressions say at one place in them. */
type Template =
	/** The same, as the first has it. */
	| { readonly kind: 'same'; readonly ast: AST }
	/** Something else in each: a parameter. */
	| { readonly kind: 'hole'; readonly each: readonly AST[]; readonly hint: string; readonly type: AST }
	/** The same kind of node, with what is in it gone into. */
	| { readonly kind: 'node'; readonly each: readonly AST[]; readonly parts: readonly Template[] }

const bare = (ast: AST): AST => {
	let node = ast
	while (node.kind === 'meta') node = node.expr
	return node
}

/** Whether two expressions are written the same, whatever space is between. */
function alike(a: AST, b: AST): boolean {
	if (a === b) return true
	if (a.kind !== b.kind) return false
	switch (a.kind) {
		case 'lit':
		case 'host':
			return a.value === (b as typeof a).value
		case 'sym':
			return a.name === (b as SymAST).name
		case 'path': {
			const other = (b as PathAST).segments
			return a.segments.length === other.length && a.segments.every((segment, i) => segment === other[i])
		}
		case 'access':
			if (a.key !== (b as typeof a).key) return false
			break
		case 'call': {
			const other = b as CallAST
			const keys = [...(a.kwargs?.keys() ?? [])]
			const otherKeys = [...(other.kwargs?.keys() ?? [])]
			if (a.args.length !== other.args.length || keys.length !== otherKeys.length) return false
			if (!keys.every((key, i) => key === otherKeys[i])) return false
			break
		}
		case 'record': {
			const other = b as typeof a
			if (a.optional !== other.optional || a.fields.length !== other.fields.length) return false
			const key = (field: (typeof a.fields)[number]) => ('kind' in field ? null : field[0])
			if (!a.fields.every((field, i) => key(field) === key(other.fields[i]!))) return false
			break
		}
		case 'let': {
			const other = b as LetAST
			if (a.bindings.length !== other.bindings.length || (a.body === null) !== (other.body === null)) return false
			if (!a.bindings.every(([name], i) => name === other.bindings[i]![0])) return false
			break
		}
		case 'fn': {
			const other = b as FnAST
			if (a.generics.join(' ') !== other.generics.join(' ') || a.params.length !== other.params.length) return false
			const same = a.params.every((param, i) => {
				const { name, type, optional, variadic } = other.params[i]!
				return param.name === name && !param.optional === !optional && !param.variadic === !variadic && alike(param.type, type)
			})
			if (!same || !alike(a.returnType, other.returnType)) return false
			break
		}
		case 'meta':
			if (!alike(a.metadata, (b as typeof a).metadata)) return false
			break
	}
	const children = childrenOf(a)
	const others = childrenOf(b)
	return children.length === others.length && children.every((child, i) => alike(child, others[i]!))
}

/** Every name written anywhere in `ast`, as a binding, a parameter or a reference. */
function namesIn(ast: AST, into: Set<string> = new Set()): Set<string> {
	if (ast.kind === 'sym') into.add(ast.name)
	if (ast.kind === 'let') for (const [name] of ast.bindings) into.add(name)
	if (ast.kind === 'fn') {
		for (const { name, type } of ast.params) {
			into.add(name)
			namesIn(type, into)
		}
		for (const name of ast.generics) into.add(name)
		namesIn(ast.returnType, into)
	}
	const given = nameOf(ast)
	if (given !== null) into.add(given)
	for (const child of childrenOf(ast)) namesIn(child, into)
	return into
}

const contains = (ast: AST, node: AST): boolean => ast === node || childrenOf(ast).some(child => contains(child, node))

const capitalized = (name: string): string => name.slice(0, 1).toUpperCase() + name.slice(1)

/**
 * `root`, with a function `name` of no parameters bound in it, that `node` is now a call to: its
 * body is `node` as it is written. A path in it that climbs out of it goes from the root there,
 * as the body is somewhere else. Null if a name in it means something else where the function
 * is bound, if a path in it reaches what no path from the root does, or if a path from outside
 * of it reaches into it, as none goes into a function.
 */
/**
 * `called`, with `entries` bound ahead of what first holds one of `instances`: bindings of a
 * block, or, of a vector, what it names ahead of all it holds, where there is no before or after.
 */
function withBoundAhead(
	root: LetAST | VecAST,
	called: LetAST | VecAST,
	entries: readonly (readonly [string, AST])[],
	holds: (value: AST) => boolean
): LetAST | VecAST {
	if (called.kind === 'vec' || root.kind === 'vec') {
		const elements = called.kind === 'vec' ? called.elements : []
		return new VecAST([...entries.map(([name, value]) => namedAs(name, value)), ...elements])
	}
	const at = root.bindings.findIndex(([, value]) => holds(value))
	const index = at === -1 ? root.bindings.length : at
	return new LetAST([...called.bindings.slice(0, index), ...entries, ...called.bindings.slice(index)], called.body)
}

function alone(root: LetAST | VecAST, env: Env, node: AST, name: string, frames: Map<AST, Env>, definedIn: Env): LetAST | VecAST | null {
	const inside = new Set<AST>()
	const gather = (ast: AST): void => {
		inside.add(ast)
		childrenOf(ast).forEach(gather)
	}
	gather(node)

	const fromRoot = new Map<AST, AST>()
	for (const [ast, frame] of frames) {
		if (ast.kind !== 'path') continue
		const target = pathTarget(ast.segments, frame)
		if ('message' in target) continue
		const reaches = bare(target.ast)
		const reachesIn = inside.has(reaches) && reaches !== node
		if (!inside.has(ast)) {
			// What is in the body is not there for a path to reach.
			if (reachesIn) return null
			continue
		}
		if (reachesIn) {
			// From the root, it would go by way of what is a call now.
			if (ast.segments[0] === '/') return null
			continue
		}
		if (ast.segments[0] === '/') continue
		const levels = reaches === node ? null : fromRootToNode(frames.get(reaches) ?? null, reaches)
		if (levels === null) return null
		fromRoot.set(ast, new PathAST(['/', ...levels]))
	}

	/** Whether every name in `ast` that is not bound in it means the same where the function is. */
	const closed = (ast: AST, bound: ReadonlySet<string>): boolean => {
		if (ast.kind === 'sym') {
			if (bound.has(ast.name)) return true
			const there = lookupBareName(ast.name, frames.get(ast) ?? null)
			const here = lookupBareName(ast.name, definedIn)
			return (there?.ast ?? null) === (here?.ast ?? null)
		}
		const inner = new Set(bound)
		if (ast.kind === 'let') for (const [binding] of ast.bindings) inner.add(binding)
		else for (const [given] of namedChildrenOf(ast)) inner.add(given)
		const sugar = desugar(ast)
		if (sugar.kind === 'fn') {
			for (const param of sugar.params) inner.add(param.name)
			for (const generic of sugar.generics) inner.add(generic)
		}
		if (ast.kind === 'fn' && !(ast.params.every(param => closed(param.type, inner)) && closed(ast.returnType, inner))) return false
		return childrenOf(ast).every(child => closed(child, inner))
	}
	if (!closed(node, new Set())) return null

	const made = new FnAST([], [], UNWRITTEN_RETURN, withReplaced(node, fromRoot))
	const called = withReplaced(root, new Map<AST, AST>([[node, new CallAST(new SymAST(name), [])]])) as LetAST | VecAST
	return withBoundAhead(root, called, [[name, made]], value => contains(value, node))
}

/**
 * `root`, with a function `name` bound in it that each of `nodes`, expressions somewhere in it,
 * is now a call to: its body is what they all say, and its parameters what they say differently.
 * Each call comes to what the expression came to, and a path goes on reaching what it reached.
 *
 * What a path reached in what is now the body is bound beside the function, for both to refer to
 * by name, or is a parameter still if it has parameters in it.
 *
 * One node alone goes up to a function of no parameters, whose body it is.
 *
 * Null if `name` is taken or cannot be a name, if a node is not in `root` or is in a function,
 * or if several say nothing in common or nothing differently.
 */
export function generalized<T extends LetAST | VecAST>(root: T, env: Env, nodes: readonly AST[], name: string): T | null {
	const taken = namesIn(root)
	if (!isBindingName(name) || taken.has(name) || nodes.length === 0) return null
	const frames = framesIn(root, env)
	const instances = nodes.map(bare)
	if (new Set(instances).size !== instances.length) return null
	if (instances.some(node => !frames.has(node))) return null
	// One of them in another would be gone by the time the other is a call.
	if (instances.some(a => instances.some(b => a !== b && contains(a, b)))) return null

	const definedIn = enterNode(root, env)
	if (instances.length === 1) return alone(root, env, instances[0]!, name, frames, definedIn) as T | null
	const inInstance = (node: AST): boolean => instances.some(instance => instance !== node && contains(instance, node))

	/** Whether a name means the same in the body as it does where `node` is. */
	const meansTheSame = (called: string, node: AST): boolean => {
		const there = lookupBareName(called, frames.get(node) ?? null)
		const here = lookupBareName(called, definedIn)
		return (there?.ast ?? null) === (here?.ast ?? null)
	}

	/** Whether a path reaches the same from anywhere, and what it reaches stays where it is. */
	const isFixed = (path: PathAST): boolean => {
		if (path.segments[0] !== '/' || !frames.has(path)) return false
		const target = pathTarget(path.segments, frames.get(path) ?? null)
		return !('message' in target) && !inInstance(bare(target.ast))
	}

	/** Whether `ast`, moved as a whole to the body from where `at` is, would mean the same. */
	const isClosed = (ast: AST, at: readonly AST[], bound: ReadonlySet<string> = new Set()): boolean => {
		if (ast.kind === 'sym') return bound.has(ast.name) || at.every(node => meansTheSame(ast.name, node))
		if (ast.kind === 'path') return isFixed(ast)
		const inner = new Set(bound)
		if (ast.kind === 'let') for (const [binding] of ast.bindings) inner.add(binding)
		else for (const [given] of namedChildrenOf(ast)) inner.add(given)
		const sugar = desugar(ast)
		if (sugar.kind === 'fn') {
			for (const param of sugar.params) inner.add(param.name)
			for (const generic of sugar.generics) inner.add(generic)
		}
		if (ast.kind === 'fn') {
			if (!ast.params.every(param => isClosed(param.type, at, inner)) || !isClosed(ast.returnType, at, inner)) return false
		}
		return childrenOf(ast).every(child => isClosed(child, at, inner))
	}

	/** What binds names for what is in it: it goes to the body as a whole, or not at all. */
	const isBinder = (ast: AST): boolean =>
		ast.kind === 'meta' ||
		ast.kind === 'let' ||
		ast.kind === 'fn' ||
		namedChildrenOf(ast).length > 0 ||
		desugar(ast).kind === 'fn'

	const typeAt = (parent: AST | null, slot: number | string | null): AST => {
		if (parent === null || slot === null) return topType
		const expected = expectedTypeAt(parent, slot, enterNode(parent, frames.get(parent) ?? null))
		if (expected === null) return topType
		const written = toAst(expected, definedIn)
		// Only a type that has a name there can be written there.
		return written.kind === 'sym' && lookupBareName(written.name, definedIn) !== null ? written : topType
	}

	/** What is to be a parameter whatever else it is: the first of what is there, of each place. */
	const forced = new Set<AST>()

	const unify = (each: readonly AST[], hint: string, parent: AST | null, slot: number | string | null): Template => {
		const first = each[0]!
		const hole = (): Template => ({ kind: 'hole', each, hint, type: typeAt(parent, slot) })
		const same = (): Template => ({ kind: 'same', ast: first })
		if (forced.has(first) || each.some(node => node.kind !== first.kind)) return hole()
		if (each.some(isBinder)) return each.every(node => alike(node, first)) && isClosed(first, each) ? same() : hole()
		switch (first.kind) {
			case 'lit':
			case 'host':
			case 'sym':
			case 'path':
				return each.every(node => alike(node, first)) && each.every(node => isClosed(node, [node])) ? same() : hole()
		}
		// The same kind of node, holding as much, under the same keys.
		const shell = (node: AST): AST => withChildren(node, () => first)
		if (each.some(node => childrenOf(node).length !== childrenOf(first).length || !alike(shell(node), shell(first)))) return hole()

		const names = first.kind === 'call' ? callParameters(first, enterNode(first, frames.get(first) ?? null))?.names : undefined
		const slots: Array<readonly [string, number | string | null]> =
			first.kind === 'call'
				? [
						[hint, null],
						...first.args.map((_, i) => [names?.[i] ?? hint, i] as const),
						...[...(first.kwargs?.keys() ?? [])].map(key => [key, key] as const),
					]
				: first.kind === 'vec'
					? first.elements.map((_, i) => [hint, i] as const)
					: first.kind === 'record'
						? first.fields.map(field => ('kind' in field ? ([hint, null] as const) : ([field[0], field[0]] as const)))
						: [[hint, null]]
		const parts = slots.map(([partHint, partSlot], i) =>
			unify(
				each.map(node => childrenOf(node)[i]!),
				partHint,
				first,
				partSlot
			)
		)
		// What is spread is not one argument, so what holds it is the parameter.
		if (parts.some(part => part.kind === 'hole' && part.each.some(node => node.kind === 'spread'))) return hole()
		// Nothing of it being in common, it is a parameter as a whole.
		const whole = first.kind !== 'spread' && first.kind !== 'unquote' && parts.length > 0
		if (whole && parts.every(part => part.kind === 'hole')) return hole()
		if (parts.every(part => part.kind === 'same')) return same()
		return { kind: 'node', each, parts }
	}

	/** What each path that comes to anything comes to. */
	const reached = new Map<AST, PathAST[]>()
	for (const [ast, frame] of frames) {
		if (ast.kind !== 'path') continue
		const target = pathTarget(ast.segments, frame)
		if ('message' in target) continue
		const node = bare(target.ast)
		reached.set(node, [...(reached.get(node) ?? []), ast])
	}

	/** What is bound beside the function: its value, by the first of what is there. */
	const beside = new Map<AST, { readonly name: string; readonly paths: PathAST[] }>()

	/** Whether everything a path reaches in the body has somewhere to be reached; else `forced` grows. */
	const settle = (template: Template, isRoot: boolean): boolean => {
		if (template.kind === 'hole') return true
		if (template.kind === 'node') {
			if (!isRoot && template.each.some(node => reached.has(node))) {
				forced.add(template.each[0]!)
				return false
			}
			return template.parts.every(part => settle(part, false))
		}
		/** Through what is the same in each, side by side. */
		const within = (each: readonly AST[], top: boolean): boolean => {
			const first = each[0]!
			const paths = each.flatMap(node => reached.get(node) ?? [])
			if (paths.length > 0 && !(top && isRoot) && first.kind !== 'meta') {
				if (!isClosed(first, each)) return false
				if (!beside.has(first)) {
					const last = paths[0]!.segments.at(-1)
					const slot = typeof last === 'string' && last.endsWith(':') ? last.slice(0, -1) : typeof last === 'string' ? last : 'value'
					const stem = `${name}${capitalized(isBindingName(slot) ? slot : 'value')}`
					let called = stem
					for (let n = 2; taken.has(called); n++) called = `${stem}${n}`
					taken.add(called)
					beside.set(first, { name: called, paths })
				}
				return true
			}
			return childrenOf(first).every((_, i) =>
				within(
					each.map(node => childrenOf(node)[i]!),
					false
				)
			)
		}
		const each = instancesAt.get(template.ast) ?? [template.ast]
		if (within(each, true)) return true
		forced.add(template.ast)
		return false
	}

	/** What each instance has where the first has what is the same in all. */
	const instancesAt = new Map<AST, readonly AST[]>()
	const noteSame = (template: Template, each: readonly AST[]): void => {
		if (template.kind === 'same') instancesAt.set(template.ast, each)
		if (template.kind === 'node') template.parts.forEach((part, i) => noteSame(part, each.map(node => childrenOf(node)[i]!)))
	}

	let template: Template
	for (;;) {
		beside.clear()
		instancesAt.clear()
		template = unify(instances, 'value', null, null)
		noteSame(template, instances)
		if (settle(template, true)) break
	}
	if (template.kind !== 'node') return null

	// The parameters, named for the slots they were in, and for nothing the body refers to.
	const holes: Array<Extract<Template, { kind: 'hole' }>> = []
	const gather = (part: Template): void => {
		if (part.kind === 'hole') holes.push(part)
		if (part.kind === 'node') part.parts.forEach(gather)
	}
	gather(template)
	if (holes.length === 0) return null
	const params = new Map<Template, FnParam>()
	for (const hole of holes) {
		const stem = isBindingName(hole.hint) ? hole.hint : 'value'
		let called = stem
		for (let n = 2; taken.has(called); n++) called = `${stem}${n}`
		taken.add(called)
		params.set(hole, { name: called, type: hole.type })
	}

	const named = new Map<AST, AST>([...beside].map(([first, { name: called }]) => [first, new SymAST(called)]))
	const bodyOf = (part: Template): AST => {
		if (part.kind === 'hole') return new SymAST(params.get(part)!.name)
		if (part.kind === 'same') return withReplaced(part.ast, named)
		let i = 0
		return withChildren(part.each[0]!, () => bodyOf(part.parts[i++]!))
	}
	const made = new FnAST([], [...params.values()], UNWRITTEN_RETURN, bodyOf(template))

	const calls = new Map<AST, AST>(
		instances.map((instance, i) => [instance, new CallAST(new SymAST(name), holes.map(hole => hole.each[i]!))])
	)
	const called = withReplaced(root, calls) as LetAST | VecAST
	const placed = withBoundAhead(
		root,
		called,
		[...[...beside].map(([first, { name: constant }]) => [constant, first] as const), [name, made] as const],
		value => instances.some(instance => contains(value, instance))
	)

	// Paths go on reaching what is still there, and what is bound beside is referred to by name.
	const followed = withPathsFollowed(root, placed, env)
	const byName = new Map<AST, AST>()
	const values = new Map([...beside].map(([first, { name: constant }]) => [first, constant]))
	const was = new Map([...beside.values()].flatMap(({ name: constant, paths }) => paths.map(path => [path, constant] as const)))
	for (const [ast, frame] of framesIn(followed, env)) {
		if (ast.kind !== 'path') continue
		const before = was.get(ast)
		if (before !== undefined) {
			byName.set(ast, new SymAST(before))
			continue
		}
		const target = pathTarget(ast.segments, frame)
		const constant = 'message' in target ? undefined : values.get(bare(target.ast))
		if (constant !== undefined) byName.set(ast, new SymAST(constant))
	}
	return withReplaced(followed, byName) as T
}

/** The names written anywhere in `ast`, for a parameter not to be taken for one of them. */
function symbolsIn(ast: AST, found = new Set<string>()): Set<string> {
	if (ast.kind === 'sym') found.add(ast.name)
	childrenOf(ast).forEach(child => symbolsIn(child, found))
	return found
}

/**
 * `root`, with a function `name` bound in it that the call `node` is now a call to: the arguments
 * at `holes` are its parameters, which the call goes on giving it, and the rest of what the call
 * said is in its body. One parameter alone is written as `%`, where nothing else there is.
 *
 * Null if `name` is taken or cannot be a name, if `node` is not a call in `root`, or if `holes`
 * are not arguments of it, each once.
 */
export function partiallyApplied<T extends LetAST | VecAST>(
	root: T,
	env: Env,
	node: AST,
	holes: readonly number[],
	name: string
): T | null {
	const call = bare(node)
	if (!isBindingName(name) || namesIn(root).has(name) || call.kind !== 'call') return null
	const at = [...new Set(holes)].sort((a, b) => a - b)
	if (at.length === 0 || at.length !== holes.length || at.some(i => !Number.isInteger(i) || i < 0 || i >= call.args.length)) return null
	const frame = framesIn(root, env).get(call)
	if (frame === undefined) return null

	// Each parameter is called what the call's function calls it, as far as that is a name to spare.
	const said = callParameters(call, enterNode(call, frame))?.names
	const used = symbolsIn(call)
	const params = at.map((i, n) => {
		const stem = said?.[i] !== undefined && isBindingName(said[i]) ? said[i] : (['x', 'y', 'z'][n] ?? 'x')
		let called = stem
		for (let k = 2; used.has(called); k++) called = `${stem}${k}`
		used.add(called)
		return called
	})
	// And is of the type wanted where it was, as far as that has a name where the function is bound.
	const definedIn = enterNode(root, env)
	const typeOf = (i: number): AST => {
		const expected = expectedTypeAt(call, i, enterNode(call, frame))
		const written = expected === null ? topType : toAst(expected, definedIn)
		return written.kind === 'sym' && lookupBareName(written.name, definedIn) !== null ? written : topType
	}
	const bodyWith = (names: readonly string[]): CallAST =>
		new CallAST(
			call.head,
			call.args.map((arg, i) => (at.includes(i) ? new SymAST(names[at.indexOf(i)]!) : arg)),
			call.kwargs
		)
	// `%` belongs to the nearest `#`, so it is only for where none is written already.
	const short = at.length === 1 && !used.has('%') && !/[#%]/.test(call.print())
	const made = short
		? parse(`#${bodyWith(['%']).print()}`)
		: new FnAST([], params.map((param, n): FnParam => ({ name: param, type: typeOf(at[n]!) })), UNWRITTEN_RETURN, bodyWith(params))

	const called = withReplaced(root, new Map<AST, AST>([[call, new CallAST(new SymAST(name), at.map(i => call.args[i]!))]])) as LetAST | VecAST
	const placed = withBoundAhead(root, called, [[name, made]], value => contains(value, call))
	return withPathsFollowed(root, placed, env) as T
}
