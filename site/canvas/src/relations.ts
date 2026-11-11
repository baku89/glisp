/**
 * A relation between two points, read as a constraint: one is what a function makes of the other,
 * as `b = (vec2.offset a [30 40])` holds `b` that far from `a`. Which of them is worked out from
 * which is a matter of how it is written, and turning that round keeps both where they are.
 */

import { type AST, CallAST, type Env, isCoerce, LetAST, lit, MetaAST, parse, print, SymAST, VecAST } from '@glisp/lang'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'

import { sceneOf, valueOfRow } from './scene'

const bare = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)

/** `ast` as the other way round: of two numbers written, each the other way, and of anything else, times -1. */
function negated(ast: AST): AST {
	const it = bare(ast)
	if (it instanceof VecAST && it.elements.every(element => bare(element).kind === 'lit')) {
		return new VecAST(it.elements.map(element => lit(-((bare(element) as { value: number }).value ?? 0))))
	}
	return new CallAST(parse('vec2.scale'), [ast, lit(-1)])
}

/**
 * Of a function whose first argument is what the rest of it turns into what it comes to, what the
 * rest are of the call that turns that back into its first: across a line and back is across the
 * same line, and moved by as much is moved back by as much the other way.
 */
const FLIPS: Readonly<Record<string, (rest: readonly AST[]) => readonly AST[] | null>> = {
	'vec2.reflect': rest => rest,
	'vec2.offset': ([by]) => (by === undefined ? null : [negated(by)]),
}

const isPlace = (value: unknown): value is readonly [number, number] =>
	Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number' && Number.isFinite(n))

const nameOf = (row: string): string | null => /^binding:([^/]+)$/.exec(row)?.[1] ?? null

/** What is written at `path`, and how to put something else there instead. */
function slotAt(root: AST, env: Env, path: string) {
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (!chain || !slot) return null
	const put = (next: AST): AST => {
		const { ast } = slot
		return withParent(chain, slot.replace(ast.kind === 'meta' ? new MetaAST(ast.metadata, next) : next))
	}
	return { ast: slot.ast, put }
}

/** What the relation at `row` is, if it is one that can be turned round. */
function relationAt(root: AST, env: Env, row: string) {
	const slot = slotAt(root, env, row)
	const call = slot && bare(slot.ast)
	if (!slot || !(call instanceof CallAST)) return null
	const flip = FLIPS[print(call.head)]
	const [from, ...rest] = call.args
	if (flip === undefined || from === undefined || bare(from).kind !== 'sym') return null
	const source = `binding:${(bare(from) as SymAST).name}`
	const written = slotAt(root, env, source)
	// What it is worked out from is a place written out, which is what it comes to be instead.
	const before = written && bare(written.ast)
	const isWritten = (ast: AST | undefined): boolean =>
		ast instanceof VecAST && ast.elements.length === 2 && ast.elements.every(element => bare(element).kind === 'lit')
	const cast = before && isCoerce(before) ? before : null
	if (!written || !before || !(isWritten(before) || (cast !== null && isWritten(bare(cast.args[0]!))))) return null
	const flipped = flip(rest)
	return flipped === null ? null : { call, source, flipped, cast }
}

/** Whether what is at `row` is what a function makes of another point, which can be turned round. */
export const canFlip = (root: AST, env: Env, row: string): boolean => relationAt(root, env, row) !== null

/**
 * The row of the relation that `row` is in, to turn round: itself, if it is one, or else the one
 * row that is made of it, so that what was just turned round is turned back from where it was.
 */
export function relationOf(root: AST, env: Env, row: string): string | null {
	if (canFlip(root, env, row)) return row
	const of = [...new Set(sceneOf(root, env).map(shape => shape.row))].filter(other => relationAt(root, env, other)?.source === row)
	return of.length === 1 ? of[0]! : null
}

/**
 * `root` with the relation at `row` turned round: what it was worked out from is worked out from it,
 * by the function back the other way, and it is a place written out where it is now, as that was.
 * Both stay where they are. Null if it is not such a relation, or it would not come to that.
 */
export function flippedRelation(root: AST, env: Env, row: string): LetAST | null {
	const relation = relationAt(root, env, row)
	const name = nameOf(row)
	if (relation === null || name === null) return null
	const { call, source, flipped, cast } = relation
	const [here, there] = [valueOfRow(root, env, row), valueOfRow(root, env, source)]
	if (!isPlace(here) || !isPlace(there)) return null
	const place = new VecAST(here.map(n => lit(Math.round(n * 1e6) / 1e6)))
	const written = cast === null ? place : new CallAST(cast.head, [place, ...cast.args.slice(1)], cast.kwargs)
	const turned = slotAt(root, env, source)!.put(new CallAST(call.head, [new SymAST(name), ...flipped], call.kwargs))
	const next = slotAt(turned, env, row)?.put(written)
	if (!(next instanceof LetAST)) return null
	// Each is where it was, as near as the numbers written come.
	const [nowHere, nowThere] = [valueOfRow(next, env, row), valueOfRow(next, env, source)]
	const near = (a: unknown, b: readonly [number, number]) => isPlace(a) && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4
	return near(nowHere, here) && near(nowThere, there) ? next : null
}
