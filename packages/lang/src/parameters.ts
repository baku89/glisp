/**
 * Changing what a function is given: a parameter declared, one made of something written in the
 * body, one called something else, and one taken away. Each is an edit of the function and of
 * every call to it at once, so that each call comes to what it came to. See host-api.md (Editing).
 */

import { named, topType, unnamed } from './build.js'
import { enterNode, lookupBareName, printType, type TypeValue } from './eval.js'
import { bodyFrame, infer } from './infer.js'
import { childrenOf, withChildren } from './naming.js'
import { parse } from './parse.js'
import { isBindingName } from './rename.js'
import { freeRefs } from './resolve.js'
import { type AST, CallAST, type Env, FnAST, type FnParam, nameOf, SymAST, withoutMeta } from './types.js'

/** Every node of `root`, without its metadata, with the frame it stands in: into functions too, each body as its function has it. */
function eachNode(root: AST, env: Env, visit: (node: AST, frame: Env) => void): void {
	const go = (ast: AST, frame: Env): void => {
		const node = withoutMeta(ast)
		visit(node, frame)
		if (node.kind === 'fn') {
			if (node.body !== null) go(node.body, bodyFrame(node, frame))
			return
		}
		const isLevel = node.kind === 'let' || node.kind === 'vec' || node.kind === 'call' || node.kind === 'record'
		const inner = isLevel ? enterNode(node, frame) : frame
		for (const child of childrenOf(node)) go(child, inner)
	}
	go(root, env)
}

/** The calls in `root` whose head is a name for `fn`, each with the frame it stands in. */
function callsTo(root: AST, env: Env, fn: FnAST): Map<CallAST, Env> {
	const calls = new Map<CallAST, Env>()
	eachNode(root, env, (node, frame) => {
		if (node.kind !== 'call') return
		const head = withoutMeta(node.head)
		if (head.kind !== 'sym') return
		const target = lookupBareName(head.name, enterNode(node, frame))
		if (target !== null && withoutMeta(target.ast) === fn) calls.set(node, frame)
	})
	return calls
}

/** The frame `node` stands in, if it is somewhere in `root`. */
function frameOf(root: AST, env: Env, node: AST): Env | undefined {
	let found: Env | undefined
	eachNode(root, env, (each, frame) => {
		if (each === withoutMeta(node)) found = frame
	})
	return found
}

const contains = (ast: AST, node: AST): boolean => ast === node || childrenOf(ast).some(child => contains(child, node))

/** `root`, with each node that has an edit having been through it, once what is in it has. */
function edited(root: AST, edits: ReadonlyMap<AST, (rebuilt: AST) => AST>): AST {
	const go = (ast: AST): AST => {
		const rebuilt = withChildren(ast, go)
		return edits.get(ast)?.(rebuilt) ?? rebuilt
	}
	return go(root)
}

/** Whether `name` can be a parameter of `fn` without meaning something else to its body. */
function isFree(fn: FnAST, name: string): boolean {
	if (!isBindingName(name)) return false
	if (fn.params.some(param => param.name === name) || fn.generics.includes(name)) return false
	// What the body already calls that would come to mean the parameter.
	return fn.body === null || !freeRefs(fn.body).names.has(name)
}

/** Where a parameter that every call gives goes: before those a call can leave out or give many of. */
const lastRequired = (fn: FnAST): number => {
	const at = fn.params.findIndex(param => param.optional || param.variadic)
	return at === -1 ? fn.params.length : at
}

/** A call with `argument` given for the parameter at `at`, called `name`. */
function withArgumentAt(call: CallAST, at: number, name: string, argument: AST): CallAST {
	// What is before it being given by name, so is it, as nothing given by place comes after that.
	if (call.args.length < at) return new CallAST(call.head, call.args, new Map([...(call.kwargs ?? []), [name, argument]]))
	return new CallAST(call.head, [...call.args.slice(0, at), argument, ...call.args.slice(at)], call.kwargs)
}

/**
 * `root`, in which the function `fn` has one more parameter, `name` of the type `type`, after
 * those every call gives, and each call to it gives `argument` for it.
 *
 * Null if `name` cannot be a name, is a parameter already, or is something the body refers to,
 * which it would then mean.
 */
export function withParameter(root: AST, env: Env, fn: FnAST, name: string, type: AST, argument: AST): AST | null {
	if (!isFree(fn, name)) return null
	const at = lastRequired(fn)
	const param: FnParam = { name, type }
	const edits = new Map<AST, (rebuilt: AST) => AST>()
	edits.set(fn, rebuilt => {
		const { generics, params, returnType, body } = rebuilt as FnAST
		return new FnAST(generics, [...params.slice(0, at), param, ...params.slice(at)], returnType, body)
	})
	for (const call of callsTo(root, env, fn).keys()) {
		edits.set(call, rebuilt => withArgumentAt(rebuilt as CallAST, at, name, argument))
	}
	return edited(root, edits)
}

/**
 * `root`, in which `node`, something written in the body of the function `fn`, is a parameter
 * of it called `name`: the body refers to the parameter there, and each call gives what was
 * written, so that it comes to what it came to. Its type is `expected`, what its place wants, or
 * else what it is known to be, where that has a name there, and `_` otherwise.
 *
 * Null if `name` cannot be the parameter (see `withParameter`), if `node` is not in the body or
 * is all of it, if it refers to something by a path that climbs out of it, or by a name that
 * means something else where a call is: a parameter, or what is bound in the body.
 */
export function promoted(root: AST, env: Env, fn: FnAST, node: AST, name: string, expected?: AST): AST | null {
	const { body } = fn
	const bare = withoutMeta(node)
	if (body === null || !isFree(fn, name) || withoutMeta(body) === bare || !contains(body, bare)) return null
	const at = frameOf(root, env, node)
	if (at === undefined) return null
	const refs = freeRefs(node)
	if (refs.paths.some(({ up }) => up !== Infinity)) return null
	const calls = callsTo(root, env, fn)
	for (const called of refs.names) {
		const here = lookupBareName(called, at)
		for (const [call, frame] of calls) {
			const there = lookupBareName(called, enterNode(call, frame))
			if ((here?.ast ?? null) !== (there?.ast ?? null)) return null
		}
	}

	const definedIn = frameOf(root, env, fn) ?? env
	const known = infer(bare, at)
	// Only a type that has a name where the function is can be written there: what its place expects, before what it is.
	const isWritable = (written: AST): boolean =>
		written.kind === 'sym'
			? lookupBareName(written.name, definedIn) !== null
			: written.kind === 'vec' && written.elements.length > 0 && written.elements.every(isWritable)
	// A vector of such types is one too, as two numbers are `[number number]`.
	const nameable = (written: AST | undefined): AST | null =>
		written !== undefined && !(written.kind === 'sym' && written.name === topType.name) && isWritable(written) ? written : null
	const type = nameable(expected) ?? nameable(known === null ? undefined : writtenType(known)) ?? topType

	const given = nameOf(node)
	const reference = new SymAST(name)
	// What stands for it in the body, and in each call: `node` is the node as it is held, with its metadata.
	const holder = holderOf(body, bare)
	const position = lastRequired(fn)
	const edits = new Map<AST, (rebuilt: AST) => AST>()
	edits.set(holder, () => (given === null ? reference : named(given, reference)))
	edits.set(fn, rebuilt => {
		const { generics, params, returnType, body: next } = rebuilt as FnAST
		return new FnAST(generics, [...params.slice(0, position), { name, type }, ...params.slice(position)], returnType, next)
	})
	const argument = unnamed(holder)
	for (const call of calls.keys()) {
		// A call in what is promoted is gone with it, into each argument as it was written.
		if (contains(bare, call)) continue
		edits.set(call, rebuilt => withArgumentAt(rebuilt as CallAST, position, name, argument))
	}
	return edited(root, edits)
}

/** A type as it is written, if what that reads as can be read back. */
function writtenType(type: TypeValue): AST | undefined {
	try {
		return parse(printType(type))
	} catch {
		return undefined
	}
}

/** The node of `ast` that is `bare` with whatever metadata is on it there. */
function holderOf(ast: AST, bare: AST): AST {
	if (withoutMeta(ast) === bare) return ast
	for (const child of childrenOf(ast)) if (contains(child, bare)) return holderOf(child, bare)
	return bare
}

/**
 * `root`, in which the parameter of `fn` at `index` is called `name`: the body refers to it by
 * that, and so does each call that gives it by name.
 *
 * Null if there is no such parameter, or `name` cannot be it (see `withParameter`).
 */
export function withParameterRenamed(root: AST, env: Env, fn: FnAST, index: number, name: string): AST | null {
	const before = fn.params[index]
	if (before === undefined || before.name === '') return null
	if (before.name === name) return root
	if (!isFree(fn, name)) return null
	const edits = new Map<AST, (rebuilt: AST) => AST>()
	edits.set(fn, rebuilt => {
		const { generics, params, returnType, body } = rebuilt as FnAST
		return new FnAST(generics, params.map((param, i) => (i === index ? { ...param, name } : param)), returnType, body)
	})
	// Each mention of it in the body, which is one that the function's own frame answers.
	const start = frameOf(root, env, fn)
	if (fn.body !== null && start !== undefined) {
		const inBody = bodyFrame(fn, start)
		eachNode(fn.body, inBody, (node, frame) => {
			if (node.kind !== 'sym' || node.name !== before.name) return
			const target = lookupBareName(node.name, frame)
			if (target !== null && target.env?.ast === fn) edits.set(node, () => new SymAST(name))
		})
	}
	for (const call of callsTo(root, env, fn).keys()) {
		if (!call.kwargs?.has(before.name)) continue
		edits.set(call, rebuilt => {
			const { head, args, kwargs } = rebuilt as CallAST
			return new CallAST(head, args, new Map([...(kwargs ?? [])].map(([key, value]) => [key === before.name ? name : key, value])))
		})
	}
	return edited(root, edits)
}

/**
 * `root`, in which `fn` no longer has the parameter at `index`, and no call gives anything for
 * it. Null if there is no such parameter, or the body refers to it, as it would then refer to
 * nothing.
 */
export function withoutParameter(root: AST, env: Env, fn: FnAST, index: number): AST | null {
	const param = fn.params[index]
	if (param === undefined) return null
	if (fn.body !== null && freeRefs(fn.body).names.has(param.name)) return null
	const edits = new Map<AST, (rebuilt: AST) => AST>()
	edits.set(fn, rebuilt => {
		const { generics, params, returnType, body } = rebuilt as FnAST
		return new FnAST(generics, params.filter((_, i) => i !== index), returnType, body)
	})
	for (const call of callsTo(root, env, fn).keys()) {
		edits.set(call, rebuilt => {
			const { head, args, kwargs } = rebuilt as CallAST
			if (kwargs?.has(param.name)) {
				const rest = new Map([...kwargs].filter(([key]) => key !== param.name))
				return new CallAST(head, args, rest.size > 0 ? rest : undefined)
			}
			// One that can be given many of takes all that is given from there on.
			const given = param.variadic ? args.slice(0, index) : args.filter((_, i) => i !== index)
			return new CallAST(head, given, kwargs)
		})
	}
	return edited(root, edits)
}
