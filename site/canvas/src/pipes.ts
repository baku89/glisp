/**
 * A pipe, `(|> x f g)`, as something to put around what is anywhere, and its steps as what is
 * chosen from among the functions that take what has come so far.
 */

import { type AST, CallAST, type Env, evaluate, MetaAST, parse, print, SymAST, type TypedHostFn, type TypeValue, UNIT, withoutMeta } from '@glisp/lang'
import { callOf, facedFor, type Filter, functionsIn, functionsOfProgram } from '@glisp/tweeq/filters'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { defaultFor, type Program } from '@glisp/tweeq/structure'

const PIPE = '|>'
/** What a function written with `#` is of. */
const HOLE = new SymAST('%')

const isPipe = (ast: AST): ast is CallAST => ast.kind === 'call' && ast.head.kind === 'sym' && ast.head.name === PIPE

/** Whether what is at `path` is a pipe. */
export function isPipeAt(root: AST, env: Env, path: string): boolean {
	const slot = reach(root, env, path)?.chain.at(-1)
	return slot !== undefined && isPipe(withoutMeta(slot.ast))
}

/**
 * `root` with what is at `path` as what a pipe starts from, with no steps yet: `(|> x)`, which
 * comes to `x`. Null if a pipe is there already.
 */
export function withPipeAround(root: AST, env: Env, path: string): AST | null {
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (chain === undefined || slot === undefined) return null
	const inner = withoutMeta(slot.ast)
	if (isPipe(inner)) return null
	const pipe = new CallAST(new SymAST(PIPE), [inner])
	return withParent(chain, slot.replace(slot.ast.kind === 'meta' ? new MetaAST(slot.ast.metadata, pipe) : pipe))
}

/** Where one more step of the pipe at `path` would be, if a pipe is there. */
export function nextStepOf(root: AST, env: Env, path: string): string | null {
	const slot = reach(root, env, path)?.chain.at(-1)
	const pipe = slot === undefined ? null : withoutMeta(slot.ast)
	return pipe !== null && isPipe(pipe) ? `${path}/arg${pipe.args.length}` : null
}

/** A step of a pipe, which may be one more than it has: what holds it, and what has come to it. */
interface Step {
	readonly pipe: CallAST
	/** Which argument of the pipe it is, from 1: as many as it has, for one more. */
	readonly index: number
	/** The pipe with `step` there. */
	readonly with: (step: AST) => AST | null
	/** What comes into the step, as it is written and as what it is. */
	readonly given: AST
	readonly value: unknown
	readonly env: Env
}

function stepAt(root: AST, env: Env, path: string): Step | null {
	const cut = path.lastIndexOf('/')
	const key = /^arg(\d+)$/.exec(path.slice(cut + 1))
	if (cut < 0 || key === null) return null
	const chain = reach(root, env, path.slice(0, cut))?.chain
	const slot = chain?.at(-1)
	if (chain === undefined || slot === undefined) return null
	const pipe = withoutMeta(slot.ast)
	const index = Number(key[1])
	if (!isPipe(pipe) || index < 1 || index > pipe.args.length) return null
	const given = index === 1 ? pipe.args[0]! : new CallAST(pipe.head, pipe.args.slice(0, index))
	return {
		pipe,
		index,
		given,
		value: evaluate(given, slot.env).value,
		env: slot.env,
		with(step) {
			const args = pipe.args.slice()
			args[index] = step
			const next = new CallAST(pipe.head, args, pipe.kwargs)
			return withParent(chain, slot.replace(slot.ast.kind === 'meta' ? new MetaAST(slot.ast.metadata, next) : next))
		},
	}
}

/** Whether `path` is a step of a pipe, or where one more of its steps would be. */
export const isPipeStepAt = (root: AST, env: Env, path: string): boolean => stepAt(root, env, path) !== null

/** A type that knows nothing of what fits it says nothing about being for it. */
const takes = (type: TypeValue | undefined, value: unknown): boolean =>
	type !== undefined && type.typeName !== '_' && type.shape.kind !== 'var' && type.fits(value)

/**
 * Which of what `fn` takes `value` goes in: the first parameter it fits, or `'rest'` for one of
 * those it takes any number of. Null if it takes nothing like it.
 */
function placeIn(fn: TypedHostFn, value: unknown): number | 'rest' | null {
	if (value === undefined || value === null || value === UNIT) return null
	const at = fn.paramTypes.findIndex(type => takes(type, value))
	return at >= 0 ? at : takes(fn.variadicTail, value) ? 'rest' : null
}

/** All that can be called there, what the program says itself before what it is given. */
function callables(root: Program, env: Env): readonly (Filter & { readonly own: boolean })[] {
	const own = functionsOfProgram(root, env)
	const taken = new Set(own.map(({ name }) => name))
	return [...own.map(filter => ({ ...filter, own: true })), ...functionsIn(env).filter(({ name }) => !taken.has(name)).map(filter => ({ ...filter, own: false }))]
}

/**
 * What can be a step at `path`: the functions that take what has come to it, as any one of what
 * they take. Null if `path` is no step of a pipe.
 */
export function stepsAt(root: Program, env: Env, path: string): readonly (Filter & { readonly own: boolean })[] | null {
	const step = stepAt(root, env, path)
	if (step === null) return null
	return callables(root, env)
		.map(filter => ({ ...filter, fn: facedFor(filter.fn, step.value) }))
		.filter(({ fn }) => placeIn(fn, step.value) !== null)
}

/**
 * How `filter` is written as a step that takes `given`, which is `value`. A function of that alone
 * is its name. Any other is a function of `%` that calls it, with `%` where that goes and the rest
 * as it would be at first: `#(path.offset % 10)`.
 */
export function stepOf(filter: Filter, given: AST, value: unknown, env: Env): AST | null {
	const fn = facedFor(filter.fn, value)
	const at = placeIn(fn, value)
	if (at === null) return null
	const faced = { ...filter, fn }
	const named = callOf(faced, [], env)
	if (at === 0 && fn.paramTypes.length === 1 && fn.variadicTail === undefined) return named.head
	const names = fn.paramNames ?? []
	const startsAs = (type: TypeValue, i: number): AST[] => {
		const name = names[i]
		return name !== undefined && fn.optional?.has(name) ? [] : [defaultFor(type, env)]
	}
	const args: AST[] =
		at === 0
			? // What the rest starts as goes by what it is given, as it does around anything else.
				[HOLE, ...callOf(faced, [given], env).args.slice(1)]
			: at === 'rest'
				? [...fn.paramTypes.map(type => defaultFor(type, env)), HOLE, defaultFor(fn.variadicTail!, env)]
				: [
						// Up to where it goes, each has to be there for it to be where it is.
						...fn.paramTypes.slice(0, at).map(type => defaultFor(type, env)),
						HOLE,
						...fn.paramTypes.slice(at + 1).flatMap((type, i) => startsAs(type, at + 1 + i)),
					]
	return parse(`#${print(new CallAST(named.head, args))}`)
}

/** `root` with the function called `name` as the step at `path`, in place of what is there, or as one more. */
export function withStep(root: Program, env: Env, path: string, name: string): AST | null {
	const step = stepAt(root, env, path)
	const filter = callables(root, env).find(other => other.name === name)
	if (step === null || filter === undefined) return null
	const written = stepOf(filter, step.given, step.value, step.env)
	return written === null ? null : step.with(written)
}
