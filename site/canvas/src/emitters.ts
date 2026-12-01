/**
 * When things happen, as values of the language: a key pressed, or some time gone by. Each is an
 * `Emitter`, which says so and listens to nothing by being evaluated. Something to do that says
 * one with `^{on: ...}` is done each time it fires, by the application that has the program open.
 */

import { type AST, buildPrelude, CallAST, Emitter, emitterSaid, emitterType, type Env, evaluate, host, infer, type IO, isIO, LetAST, lit, makeTypedFn, MetaAST, parse, print, readByName, RecordAST, type TypeValue, UNIT, withMembers, withTypeMeta } from '@glisp/lang'

import { exposedMeta, type HostEditor, hostEditors } from '@glisp/tweeq/choices'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'

import { actionAsked } from './actionValues'
import { elementsHeldIn } from './scene'

/** Where the things that happen come from: each listens until what it gives back is called. */
export interface EmitterSources {
	/**
	 * A key, keys held together, or a button of a gamepad, each time it is pressed: written as a
	 * bind is, `"command+s"` or `"gamepad:a"`.
	 */
	press(bind: string, next: () => void): () => void
	/** Each time `ms` milliseconds have gone by. */
	interval(ms: number, next: () => void): () => void
	/** Once, when `ms` milliseconds have gone by, unless it is stopped before. */
	timeout(ms: number, next: () => void): () => void
	/** How many milliseconds have gone by, from whenever: only what is between two of them is used. */
	now(): number
}

// Read from the prelude here, rather than from where the canvas keeps its types: that is built on this.
const numberType = evaluate(parse('number'), buildPrelude()).value as TypeValue
const textType = evaluate(parse('string'), buildPrelude()).value as TypeValue

/** Text that is a bind: pressed to be said, where it is edited, rather than typed. */
export const BIND_TYPE: TypeValue = withTypeMeta(textType as TypeValue, new RecordAST([['input', lit('bind')]]))

/** No oftener than this, in milliseconds, however little is asked for: a frame. */
export const SHORTEST_INTERVAL = 16

/** The emitters as values, by the names they go by under `emitter`. */
export function emitterValues(sources: EmitterSources): Record<string, unknown> {
	const press = makeTypedFn(
		[BIND_TYPE],
		emitterType,
		bind => {
			const written = (bind as string).trim()
			// Nothing said yet is nothing to press, and never fires.
			return new Emitter(written === '' ? 'never' : `press ${written}`, next => (written === '' ? () => {} : sources.press(written, next)))
		},
		['bind']
	)
	Object.defineProperty(press, 'label', { value: 'Press' })
	Object.defineProperty(press, 'doc', { value: 'Each time `bind` is pressed: a key, keys held together as `"command+s"`, or a button of a gamepad as `"gamepad:a"`.' })
	const interval = makeTypedFn(
		[numberType as TypeValue],
		emitterType,
		ms => {
			const every = Math.max(SHORTEST_INTERVAL, Number.isFinite(ms as number) ? (ms as number) : SHORTEST_INTERVAL)
			return new Emitter(`every ${every} ms`, next => sources.interval(every, next))
		},
		['ms']
	)
	Object.defineProperty(interval, 'label', { value: 'Interval' })
	Object.defineProperty(interval, 'doc', { value: 'Each time `ms` milliseconds have gone by.' })
	return { press, interval, ...combinators(sources) }
}

/** How long, in milliseconds, as it is given: no less than nothing. */
const span = (ms: unknown): number => (typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, ms) : 0)
/** How many, as it is given: a whole number, no less than nothing. */
const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0)

/**
 * What makes an emitter of others, named as RxJS has them where it has one. Each takes the
 * emitter first, so that they go one after another in a pipe. What one keeps count of, or how
 * long it has been, is kept by each listening to it: the emitter itself is only what it says.
 */
function combinators(sources: Pick<EmitterSources, 'timeout' | 'now'>): Record<string, unknown> {
	const made = (label: string, doc: string, fn: unknown): unknown => {
		Object.defineProperty(fn, 'label', { value: label })
		Object.defineProperty(fn, 'doc', { value: doc })
		return fn
	}
	const number = numberType as TypeValue
	const one = (name: string, params: readonly TypeValue[], names: readonly string[], describe: (...rest: unknown[]) => string, subscribe: (source: Emitter, rest: unknown[], next: () => void) => () => void) =>
		makeTypedFn(
			[emitterType, ...params],
			emitterType,
			(source, ...rest) => new Emitter(`${(source as Emitter).description}, ${describe(...rest)}`, next => subscribe(source as Emitter, rest, next)),
			['emitter', ...names]
		)

	return {
		never: new Emitter('never', () => () => {}),
		timer: made(
			'Timer',
			'Once, when `ms` milliseconds have gone by.',
			makeTypedFn([number], emitterType, ms => new Emitter(`after ${span(ms)} ms`, next => sources.timeout(span(ms), next)), ['ms'])
		),
		merge: made(
			'Merge',
			'Each time any of `emitters` fires.',
			makeTypedFn(
				[],
				emitterType,
				(...emitters) => {
					const all = emitters.filter((each): each is Emitter => each instanceof Emitter)
					return new Emitter(all.map(({ description }) => description).join(' or ') || 'never', next => {
						const stops = all.map(each => each.subscribe(next))
						return () => stops.forEach(stop => stop())
					})
				},
				[],
				emitterType,
				'emitters'
			)
		),
		take: made(
			'Take',
			'The first `count` times `emitter` fires, and no more.',
			one('take', [number], ['count'], n => `the first ${count(n)}`, (source, [n], next) => {
				let left = count(n)
				if (left === 0) return () => {}
				const stop = source.subscribe(() => {
					if (left <= 0) return
					left--
					next()
					if (left === 0) stop()
				})
				return stop
			})
		),
		skip: made(
			'Skip',
			'Each time `emitter` fires, after the first `count` times.',
			one('skip', [number], ['count'], n => `after the first ${count(n)}`, (source, [n], next) => {
				let left = count(n)
				return source.subscribe(() => (left > 0 ? void left-- : next()))
			})
		),
		throttle: made(
			'Throttle',
			'When `emitter` fires, and not again until `ms` milliseconds have gone by.',
			one('throttle', [number], ['ms'], ms => `no oftener than each ${span(ms)} ms`, (source, [ms], next) => {
				let last = -Infinity
				return source.subscribe(() => {
					const now = sources.now()
					if (now - last < span(ms)) return
					last = now
					next()
				})
			})
		),
		debounce: made(
			'Debounce',
			'Once `emitter` has not fired for `ms` milliseconds, after it has.',
			one('debounce', [number], ['ms'], ms => `once quiet for ${span(ms)} ms`, (source, [ms], next) => {
				let waiting: (() => void) | null = null
				const stop = source.subscribe(() => {
					waiting?.()
					waiting = sources.timeout(span(ms), () => {
						waiting = null
						next()
					})
				})
				return () => {
					waiting?.()
					stop()
				}
			})
		),
		delay: made(
			'Delay',
			'`ms` milliseconds after each time `emitter` fires.',
			one('delay', [number], ['ms'], ms => `${span(ms)} ms later`, (source, [ms], next) => {
				const waiting = new Set<() => void>()
				const stop = source.subscribe(() => {
					const cancel = sources.timeout(span(ms), () => {
						waiting.delete(cancel)
						next()
					})
					waiting.add(cancel)
				})
				return () => {
					waiting.forEach(cancel => cancel())
					stop()
				}
			})
		),
	}
}

/** What an emitter is shown by. */
export const EMITTER_ICON = 'mdi:lightning-bolt-outline'

/** The name the emitters are under, as `emitter.key` is. */
export const EMITTERS = 'emitter'

/** A frame over `parent` with the emitters in it, under `emitter`. */
export function withEmitters(parent: Env, sources: EmitterSources): Env {
	const about = new RecordAST([
		['label', lit('Emitters')],
		['doc', lit('When things happen: each is an `Emitter`, which something to do is done by with `^{on: ...}`.')],
	])
	// A type, as `vec2` is, with what makes one going with it: so that each is found among what is
	// added, as `emitter.press` and `emitter.take`, and the type is there to be said where one is wanted.
	const type = withMembers(withTypeMeta(emitterType, new RecordAST([['name', lit(EMITTERS)], ['icon', lit(EMITTER_ICON)]])), emitterValues(sources))
	const bindings = new Map<string, { ast: AST; env: Env }>([[EMITTERS, { ast: new MetaAST(about, host(type)), env: null }]])
	return { ast: new LetAST([], null), parent, bindings }
}

/** Something to do, and what fires it. */
export interface Trigger {
	/** The same for as long as it is the same thing, fired by the same thing: its row, and how each is written. */
	readonly id: string
	readonly row: string
	readonly emitter: Emitter
	/** What is done: an `IO` as it is, or an action that still needs something, by which one it is. */
	readonly io: IO | null
	readonly asks: string | null
}

/**
 * All that a program holds that says what fires it, with `^{on: ...}`, and comes to something to
 * do. What says an emitter and comes to anything else is left: there is nothing of it to do.
 */
export function triggersOf(root: AST, env: Env): Trigger[] {
	return elementsHeldIn(root, env).flatMap((held): Trigger[] => {
		const { ast, env: at, row } = held
		// Only what says so is looked at any further, as most of a program says nothing of it.
		if (ast.kind !== 'meta' || ast.metadata.get('on') === undefined) return []
		const emitter = emitterSaid(ast, at)
		if (emitter === null) return []
		const { value } = evaluate(readByName(ast), at)
		const asks = actionAsked(value)
		if (!isIO(value) && asks === null) return []
		return [{ id: `${row}\n${print(ast)}`, row, emitter, io: isIO(value) ? value : null, asks }]
	})
}

/**
 * What is listened to, brought up to `triggers`: one that is no longer there is stopped, one that
 * is new is listened to, and one that is the same goes on as it was, so that an interval is not
 * begun again by an edit somewhere else. `fire` does what one is of, each time it fires.
 */
export function listening(
	before: ReadonlyMap<string, () => void>,
	triggers: readonly Trigger[],
	fire: (trigger: Trigger) => void
): Map<string, () => void> {
	const next = new Map<string, () => void>()
	for (const trigger of triggers) {
		if (next.has(trigger.id)) continue
		next.set(trigger.id, before.get(trigger.id) ?? trigger.emitter.subscribe(() => fire(trigger)))
	}
	for (const [id, stop] of before) if (!next.has(id)) stop()
	return next
}

/** What fires the row at `row`, as it is written: keys, a button of a gamepad, or something else, as it reads. */
export type TriggerSaid =
	| { readonly kind: 'bind'; readonly bind: string }
	| { readonly kind: 'other'; readonly source: string }

/** The bind that `ast` is an emitter of, if it is written as one: `(emitter.press "command+s")`. */
export function bindWritten(ast: AST): string | null {
	const inner = ast.kind === 'meta' ? ast.expr : ast
	if (inner.kind !== 'call' || print(inner.head) !== `${EMITTERS}.press` || inner.args.length !== 1 || inner.kwargs !== undefined) return null
	const [arg] = inner.args
	return arg?.kind === 'lit' && typeof arg.value === 'string' ? arg.value : null
}

/**
 * What `^{on: ...}` on the row at `row` says fires it, as a bind where it is written as one,
 * which is how a field shows it and takes it: `command+s` for a key, `gamepad:a` for a button.
 * Anything else that is written there, as the name of an emitter kept elsewhere, is given as
 * it reads. Null if it says nothing.
 */
export function triggerSaid(root: AST, env: Env, row: string): TriggerSaid | null {
	const ast = reach(root, env, row)?.chain.at(-1)?.ast
	const said = ast?.kind === 'meta' ? ast.metadata.get('on') : undefined
	if (said === undefined) return null
	const bind = bindWritten(said)
	return bind !== null ? { kind: 'bind', bind } : { kind: 'other', source: print(said) }
}

/** A bind as an emitter is written. */
export function emitterOfBind(bind: string): AST {
	return new CallAST(parse(`${EMITTERS}.press`), [lit(bind)])
}

/**
 * `root`, with the row at `row` fired by `on`, or by nothing with null: what else is said of it
 * stays, and with nothing left to say it is as it is written, with no metadata.
 */
export function withTrigger(root: AST, env: Env, row: string, on: AST | null): AST | null {
	const reached = reach(root, env, row)
	const last = reached?.chain.at(-1)
	if (!reached || !last) return null
	const { ast } = last
	const [fields, inner, optional] = ast.kind === 'meta' ? [ast.metadata.fields, ast.expr, ast.metadata.optional] : [[], ast, undefined]
	const rest = fields.filter(field => 'kind' in field || field[0] !== 'on')
	const kept = on === null ? rest : [...rest, ['on', on] as const]
	const next = kept.length === 0 ? inner : new MetaAST(new RecordAST(kept, optional), inner)
	return withParent(reached.chain, last.replace(next))
}

/** Whether `ast` comes to something to do, or to an action that still needs something, without running what is worked out. */
function isToDo(ast: AST, env: Env): boolean {
	const shape = infer(ast, env)?.shape
	if (shape !== undefined) return shape.kind === 'io' || (shape.kind === 'function' && shape.returnType.shape.kind === 'io')
	// What a host gave as a value says nothing of its type: a name for one is looked up, which runs nothing.
	const inner = ast.kind === 'meta' ? ast.expr : ast
	if (inner.kind !== 'sym' && inner.kind !== 'access' && inner.kind !== 'path') return false
	const { value } = evaluate(inner, env)
	return isIO(value) || actionAsked(value) !== null
}

/**
 * Where an emitter is wanted and none is written, or one of a key or a button is, it is said by
 * pressing: the field beside its name listens, and what is pressed is written as the emitter of
 * that. Any other emitter, as one worked out or referred to, is shown as what it is.
 */
const bindEditor: HostEditor = (ast, _env, expected) => {
	if (expected !== emitterType) return null
	const inner = ast.kind === 'meta' ? ast.expr : ast
	const bind = inner.kind === 'lit' && inner.value === UNIT ? '' : bindWritten(ast)
	if (bind === null) return null
	return { kind: 'bind', value: bind, rewrite: (next: string): AST => (next === '' ? lit(UNIT) : emitterOfBind(next)) }
}

/**
 * Have what fires something to do be a row of it, wherever it is inspected: `^{on: ...}`, under
 * "Trigger". It is a row as any other, so it is filled, referred from and put in a block as one is.
 */
export function exposeTriggers(): void {
	if (!hostEditors.includes(bindEditor)) hostEditors.push(bindEditor)
	exposedMeta.set('on', {
		key: 'on',
		label: 'On',
		icon: 'mdi:lightning-bolt-outline',
		doc: 'What fires it: each time this happens, it is done.',
		section: 'Trigger',
		expected: () => emitterType,
		applies: isToDo,
	})
}

/** The emitters that are added by themselves, from where things are added: each as it starts, and what it is called. */
export const EMITTERS_TO_ADD: readonly { readonly name: string; readonly label: string; readonly icon: string; readonly code: string; readonly aliases: readonly string[] }[] = [
	{ name: 'press', label: 'Press', icon: 'mdi:gesture-tap-button', code: `(${EMITTERS}.press "")`, aliases: ['emitter', 'key', 'hotkey', 'shortcut', 'button', 'gamepad', 'trigger'] },
	{ name: 'interval', label: 'Interval', icon: 'mdi:timer-sync-outline', code: `(${EMITTERS}.interval 1000)`, aliases: ['emitter', 'every', 'repeat', 'tick', 'clock', 'trigger'] },
	{ name: 'timer', label: 'Timer', icon: 'mdi:timer-outline', code: `(${EMITTERS}.timer 1000)`, aliases: ['emitter', 'after', 'once', 'wait', 'trigger'] },
]

/**
 * What is listened to so as to be shown firing, brought up to the emitters at `rows`: as
 * `listening` does for what is done, each the same for as long as it is written the same.
 */
export function watching(
	before: ReadonlyMap<string, () => void>,
	shown: readonly { readonly row: string; readonly emitter: Emitter; readonly written: string }[],
	fired: (row: string) => void
): Map<string, () => void> {
	return listening(
		before,
		shown.map(({ row, emitter, written }) => ({ id: `${row}\n${written}`, row, emitter, io: null, asks: null })),
		({ row }) => fired(row)
	)
}

