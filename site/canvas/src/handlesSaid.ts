/**
 * Handles that a program says of a function of its own, as `handles` in the metadata where the
 * function is defined: a function of the same parameters that gives a list of them.
 *
 *     ^{handles: (=> [c: vec2 r: number] [{at: c} {kind: "arrow" at: [(+ c.0 r) c.1] set: (=> [p: vec2] {r: (- p.0 c.0)})}])}
 *
 * A handle is where it is, `at`. Taken somewhere else, `set` says what the parameters come to, by
 * name, and only those it names change. With no `set`, `at` is worked backward, as any expression
 * is, which `@` steers. `{guide: path}` is only there to look at.
 *
 * One that turns something says what it turns around, `pivot`, and the angle it turns, `turn`, in
 * degrees: `{kind: "direction" at: tip pivot: c turn: a}`. Taken around the pivot, the angle is
 * as much more as it was taken round, on past a whole turn, and `turn` is worked backward to that.
 */

import { CallAST, type Env, evaluate, evaluatedRefs, lookupBareName, type FnAST, type GlispClosure, isGlispClosure, LetAST, RecordAST, solve, SymAST, toAst, UNSET, VecAST } from '@glisp/lang'

import { type BoxAnswer, type Change, type Grip, type Handle, type HandleDrag, isPath, type Path, type Vec } from './graphics'

const KINDS: ReadonlySet<string> = new Set(['point', 'translate', 'arrow', 'chevron', 'direction', 'dia', 'slide'])

const isVec = (value: unknown): value is Vec =>
	Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number' && Number.isFinite(n))

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype

const same = (a: unknown, b: unknown): boolean =>
	a === b ||
	(Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => same(item, b[i]))) ||
	(isRecord(a) && isRecord(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => same(a[key], b[key])))

/** How far apart the angles are that what turns goes by, with SHIFT. */
const ANGLE_STEP = 45

/** `to`, as far from `pivot` as it is, at the nearest of the angles that something goes by evenly. */
function evenlyAround(pivot: Vec, to: Vec): Vec {
	const [dx, dy] = [to[0] - pivot[0], to[1] - pivot[1]]
	const step = (ANGLE_STEP * Math.PI) / 180
	const angle = Math.round(Math.atan2(dy, dx) / step) * step
	const far = Math.hypot(dx, dy)
	return [pivot[0] + Math.cos(angle) * far, pivot[1] + Math.sin(angle) * far]
}

/** A number as it is to be written, without what arithmetic leaves behind: 150 for 150.00000000000003, and 0 for 6e-15. */
const tidied = (value: unknown): unknown =>
	typeof value === 'number'
		? Math.abs(value) < 1e-9
			? 0
			: Number(value.toPrecision(12))
		: Array.isArray(value)
			? value.map(tidied)
			: value

/**
 * What has to change, as a function of the program says when called with `given`: the parameters
 * it names, of those called `names`, that come to something other than what `args` has them as.
 */
function changesSaid(says: GlispClosure, given: readonly unknown[], names: readonly string[], args: readonly unknown[]): Change[] {
	let said: unknown
	try {
		said = says(...given)
	} catch {
		return []
	}
	if (!isRecord(said)) return []
	return Object.entries(said).flatMap(([name, worked]): Change[] => {
		const value = tidied(worked)
		const i = names.indexOf(name)
		// What a call leaves unsaid is said by this, where it comes to something.
		return i < 0 || value === undefined || value === null || same(value, args[i]) ? [] : [{ route: [i], value }]
	})
}

/**
 * What a call of a function with `args` says to the box around what is selected, by what `box`
 * says, in the metadata where the function is defined: a function of the same parameters that gives
 *
 *     {angle: a  even: false
 *      scale: (=> [x: number y: number about: point] {...})
 *      turn: (=> [by: angle about: point] {...})}
 *
 * `scale` and `turn` give the parameters that change, by name, as a handle's `set` does. `angle` is
 * how far round it is, for the box to go round with it, and `x` and `y` are along the box so turned.
 */
export function boxSaid(box: unknown, args: readonly unknown[]): BoxAnswer | null {
	if (!isGlispClosure(box) || args.some(arg => arg === undefined || arg === null)) return null
	// Asked as often as the handles are, and the same for the same call.
	const key = keyOf(args)
	const kept = key === null ? null : keptFor(box.ast, box.capturedEnv)
	const found = kept?.get(key!)
	if (found !== undefined) return found as BoxAnswer | null
	const answer = boxWorkedOut(box, args)
	if (kept !== null) {
		if (kept.size >= KEPT_AT_MOST) kept.delete(kept.keys().next().value!)
		kept.set(key!, answer)
	}
	return answer
}

function boxWorkedOut(box: GlispClosure, args: readonly unknown[]): BoxAnswer | null {
	let said: unknown
	try {
		said = box(...args)
	} catch {
		return null
	}
	if (!isRecord(said) || !isGlispClosure(said.scale)) return null
	const names = box.ast.params.map(({ name }) => name)
	const { scale, turn } = said
	return {
		even: said.even === true,
		...(typeof said.angle === 'number' ? { angle: said.angle } : {}),
		scaled: (x, y, about) => changesSaid(scale, [x, y, about], names, args),
		...(isGlispClosure(turn) ? { turned: (degrees: number, about: Vec) => changesSaid(turn, [degrees, about], names, args) } : {}),
	}
}

const nameOfArg = (i: number): string => `__arg${i}`

/** A place to take a handle to, to see what taking it does, which is nowhere it would be by chance. */
const TRIAL: Vec = [37.3, 41.9]

/**
 * How a call of a function with `args` is taken hold of, by what `handles` says, which is seen
 * from `env`: null if it says nothing that can be gone by.
 */
export function gripSaid(handles: unknown, args: readonly unknown[], env: Env): Grip | null {
	if (!isGlispClosure(handles) || args.some(arg => arg === undefined || arg === null)) return null
	// Asked many times over of the same call, as a canvas is drawn and snapped to: what it is given
	// being the same, so is what comes of it, as the function sees nothing else that changes.
	const key = keyOf(args)
	const kept = key === null ? null : keptFor(handles.ast, env)
	const found = kept?.get(key!)
	if (found !== undefined) return found as Grip | null
	const grip = gripWorkedOut(handles, args, env)
	if (kept !== null) {
		if (kept.size >= KEPT_AT_MOST) kept.delete(kept.keys().next().value!)
		kept.set(key!, grip)
	}
	return grip
}

const placesKept = new WeakMap<FnAST, readonly number[]>()

/**
 * For each of what a function of handles lists, the parameter its `at` is written as, or -1: read
 * from what it gives, a list written out, at the end of its body.
 */
function placesWritten(fn: FnAST): readonly number[] {
	const kept = placesKept.get(fn)
	if (kept !== undefined) return kept
	let gives = fn.body
	while (gives instanceof LetAST && gives.body !== null) gives = gives.body
	const names = fn.params.map(({ name }) => name)
	const places =
		gives instanceof VecAST
			? gives.elements.map(element => {
					const at = element instanceof RecordAST ? element.get('at') : undefined
					return at instanceof SymAST ? names.indexOf(at.name) : -1
				})
			: []
	placesKept.set(fn, places)
	return places
}

/** How many calls of one function are kept at a time, the oldest going first. */
const KEPT_AT_MOST = 256

interface Kept {
	/** What each name the function refers to, from outside of itself, was bound to. */
	readonly refers: readonly unknown[]
	readonly grips: Map<string, unknown>
}
const gripsKept = new WeakMap<FnAST, Kept>()

/**
 * What is kept of the calls of `fn`, as it is seen from `env`: for as long as what it refers to is
 * what it was, which an edit somewhere else in the program leaves as it is. Null if it refers to
 * something by a path, which is not followed here.
 */
function keptFor(fn: FnAST, env: Env): Map<string, unknown> | null {
	const { names, paths } = evaluatedRefs(fn)
	if (paths.length > 0) return null
	const refers = [...names].map(name => {
		const bound = lookupBareName(name, env)
		return bound === null || 'message' in bound ? null : bound.ast
	})
	const kept = gripsKept.get(fn)
	if (kept !== undefined && kept.refers.length === refers.length && kept.refers.every((ast, i) => ast === refers[i])) return kept.grips
	const anew: Kept = { refers, grips: new Map() }
	gripsKept.set(fn, anew)
	return anew.grips
}

/** What a call is given, as something to tell it by: null if any of it is more than numbers, text and lists of those. */
function keyOf(args: readonly unknown[]): string | null {
	const plain = (value: unknown): boolean =>
		typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean' || (Array.isArray(value) && value.every(plain))
	return args.every(plain) ? JSON.stringify(args) : null
}

function gripWorkedOut(handles: GlispClosure, args: readonly unknown[], env: Env): Grip | null {
	const fn: FnAST = handles.ast
	// The call, with what it is given written out, for an expression in it to be worked backward.
	const root = new LetAST(
		args.map((arg, i) => [nameOfArg(i), toAst(arg, env)] as [string, ReturnType<typeof toAst>]),
		new CallAST(fn, args.map((_, i) => new SymAST(nameOfArg(i))))
	)
	const listed = evaluate(root, env).value
	if (!Array.isArray(listed)) return null
	const names = fn.params.map(({ name }) => name)

	/** What has to change for `key` of the handle at `index` to be `value`, by working it backward. */
	const backward = (index: number, value: unknown, key = 'at'): Change[] => {
		const wanted = listed.map((_, i) => (i === index ? { ...Object.fromEntries(Object.keys(listed[i] as object).map(other => [other, UNSET])), [key]: value } : UNSET))
		const solved = solve(root, env, root.body!, wanted).ast
		if (!(solved instanceof LetAST)) return []
		return solved.bindings.flatMap(([, ast], i): Change[] => {
			if (ast === root.bindings[i]![1]) return []
			const value = evaluate(ast, env).value
			return same(value, args[i]) ? [] : [{ route: [i], value }]
		})
	}

	/** What has to change, as `set` says of where it is taken to. */
	const bySet = (set: GlispClosure, to: Vec): Change[] => changesSaid(set, [to], names, args)

	// Which parameter each handle's `at` is, where it is written as only that.
	const writtenAs = placesWritten(fn)
	/** What a handle is the place of, by taking it somewhere to see: only one that is where an argument is could be. */
	const placeTried = (index: number, at: Vec, could: boolean): number | undefined => {
		if (!could || !args.some(arg => same(arg, at))) return undefined
		const trial = backward(index, [at[0] + TRIAL[0], at[1] + TRIAL[1]])
		const only = trial.length === 1 ? trial[0]! : null
		return only !== null && same(args[only.route[0]!], at) && same(only.value, [at[0] + TRIAL[0], at[1] + TRIAL[1]]) ? only.route[0]! : undefined
	}

	const made: Handle[] = []
	const guides: Path[] = []
	for (const [index, item] of listed.entries()) {
		if (!isRecord(item)) continue
		if (isPath(item.guide)) guides.push(item.guide.path)
		if (!isVec(item.at)) continue
		const at = item.at
		const set = isGlispClosure(item.set) ? item.set : null
		const kind = typeof item.kind === 'string' && KINDS.has(item.kind) ? (item.kind as Handle['kind']) : 'point'
		const pivot = isVec(item.pivot) ? item.pivot : null
		const turn = typeof item.turn === 'number' ? item.turn : null
		// Written as a parameter and nothing more, it is where that argument is, with nothing to try.
		const written = set === null && turn === null ? (writtenAs[index] ?? -1) : -1
		const to = (taken: Vec, _from?: Vec, how?: HandleDrag): Change[] => {
			// Where an argument is, it is that argument being where it is taken, and nothing to work out.
			if (written >= 0 && written < args.length) return same(args[written], taken) ? [] : [{ route: [written], value: taken }]
			// What turns around something goes by even angles with SHIFT, as any that turns does.
			const target = how?.even && kind === 'direction' && pivot !== null ? evenlyAround(pivot, taken) : taken
			if (turn !== null && pivot !== null && set === null) {
				// As much more as it went round from where it is, the short way, so that going on round adds up.
				const facing = (p: Vec): number => (Math.atan2(p[1] - pivot[1], p[0] - pivot[0]) * 180) / Math.PI
				const swept = ((((facing(target) - facing(at)) % 360) + 540) % 360) - 180
				const next = turn + swept
				return backward(index, how?.even ? Math.round(next / ANGLE_STEP) * ANGLE_STEP : Number(next.toFixed(9)), 'turn')
			}
			return set !== null ? bySet(set, target) : backward(index, target)
		}
		// What it is the place of, if taking it anywhere is that argument being there, and nothing else.
		const place = written >= 0 && written < args.length && same(args[written], at) ? written : placeTried(index, at, set === null && turn === null)
		made.push({
			kind,
			at,
			...(typeof item.angle === 'number' ? { angle: item.angle } : {}),
			...(typeof item.name === 'string' ? { name: item.name } : {}),
			...(pivot !== null ? { pivot } : {}),
			...(place !== undefined ? { place } : { constrained: true }),
			to,
		})
	}
	if (made.length === 0 && guides.length === 0) return null
	// The whole of it goes by what takes the whole of it: the first that is a place of its own.
	const whole = made.find(handle => handle.kind === 'translate') ?? made.find(handle => handle.place !== undefined)
	return {
		handles: made,
		guides,
		...(whole !== undefined ? { move: (delta: Vec) => whole.to([whole.at![0] + delta[0], whole.at![1] + delta[1]], whole.at!) } : {}),
	}
}
