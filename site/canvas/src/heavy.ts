/**
 * Work that can take long is done away from the page, so that the page goes on answering and
 * the work can be stopped. Evaluation does not wait for it: a function that asks for work not
 * done yet says so with `awaiting`, and returns what it would be with that step left out. Once
 * the work is done, it is worked out again, and has it.
 *
 * Stopping is only ever asked for. What was stopped stays as it is with the step left out, until
 * it is asked to go on, or until what it is given changes, which is other work.
 */

import { awaiting } from '@glisp/lang'
import { doHeavy, type HeavyJob, type HeavyName, type Path } from './heavyWork'

/** Does a job somewhere else, calling `done` with what it came to, or null. It returns how to stop it. */
export type HeavyRunner = (job: HeavyJob, done: (path: Path | null) => void) => () => void

/** As many vertices as are worked on where they are, as that takes no time to speak of. */
const LIGHT = 300
/** As many results as are kept. */
const KEPT = 64

interface Job {
	readonly id: number
	readonly name: HeavyName
	readonly args: readonly unknown[]
}

let runner: HeavyRunner | null = null
const results = new Map<string, Path>()
/** Work that came to nothing, which is left out for good. */
const failed = new Set<string>()
const jobs = new Map<string, Job>()
/** What is waiting to be done, the last asked for being the next. */
let queue: string[] = []
let running: { readonly key: string; readonly stop: () => void } | null = null
/** What was stopped, and is not done until asked to go on. */
const stopped = new Set<string>()
/** What has been asked for since the page last had a moment, and what of that was stopped. */
let asked = new Set<string>()
let starved = false
let settling = false
let nextId = 0

const doneListeners = new Set<() => void>()
const statusListeners = new Set<() => void>()

export type WorkStatus = 'idle' | 'working' | 'stopped'

/** Whether work is being done, or was stopped and is still wanted. */
export const workStatus = (): WorkStatus => (running !== null || queue.length > 0 ? 'working' : starved ? 'stopped' : 'idle')

/** Calls `listener` when work is done, or asked to go on, for what wanted it to be worked out again. */
export function onWorkDone(listener: () => void): () => void {
	doneListeners.add(listener)
	return () => doneListeners.delete(listener)
}

/** Calls `listener` when {@link workStatus} may have changed. */
export function onWorkStatus(listener: () => void): () => void {
	statusListeners.add(listener)
	return () => statusListeners.delete(listener)
}

let said: WorkStatus = 'idle'
function sayStatus(): void {
	const now = workStatus()
	if (now === said) return
	said = now
	for (const listener of statusListeners) listener()
}

/** Has heavy work done by `run` from now on. With none, it is done where it is asked for. */
export function setHeavyRunner(run: HeavyRunner | null): void {
	stopAll()
	stopped.clear()
	starved = false
	runner = run
	sayStatus()
}

const isPath = (value: unknown): value is Path =>
	typeof value === 'object' && value !== null && Array.isArray((value as { curves?: unknown }).curves)

function weightOf(value: unknown): number {
	if (isPath(value)) return value.curves.reduce((n, curve) => n + curve.vertices.length, 0)
	return Array.isArray(value) ? value.reduce((n: number, each) => n + weightOf(each), 0) : 0
}

/** Two hashes of a text, which together are not the same for two texts anyone will meet. */
function hashOf(text: string): string {
	let a = 0xdeadbeef
	let b = 0x41c6ce57
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i)
		a = Math.imul(a ^ code, 2654435761)
		b = Math.imul(b ^ code, 1597334677)
	}
	a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
	b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
	return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length.toString(36)}`
}

/** What a path is, by what is in it: a path that did not change is read once. */
const pathKeys = new WeakMap<Path, string>()
function keyOfValue(value: unknown): string {
	if (isPath(value)) {
		let key = pathKeys.get(value)
		if (key === undefined) pathKeys.set(value, (key = hashOf(JSON.stringify(value))))
		return key
	}
	return Array.isArray(value) ? `[${value.map(keyOfValue).join()}]` : JSON.stringify(value)
}

function keep(key: string, path: Path): void {
	results.set(key, path)
	for (const old of results.keys()) {
		if (results.size <= KEPT) break
		results.delete(old)
	}
}

/**
 * What `name` comes to for `args`. If that is heavy and not done yet, this is `bypass`, which is
 * what there would be without it, and it says so to the evaluation in progress and has it done.
 */
export function heavyPath(name: HeavyName, args: readonly unknown[], bypass: Path): Path {
	if (runner === null || weightOf(args) <= LIGHT) return doHeavy(name, args)

	const key = `${name}:${keyOfValue(args)}`
	const done = results.get(key)
	if (done !== undefined) {
		// The last used is the last to go.
		results.delete(key)
		results.set(key, done)
		return done
	}
	if (failed.has(key)) return bypass

	awaiting(`work:${key}`)
	ask(key, name, args)
	return bypass
}

function ask(key: string, name: HeavyName, args: readonly unknown[]): void {
	asked.add(key)
	if (!stopped.has(key) && !jobs.has(key)) {
		jobs.set(key, { id: ++nextId, name, args })
		queue.push(key)
	}
	if (settling) return
	settling = true
	// Everything one evaluation asks for is asked in one go, after which it is clear what is wanted.
	queueMicrotask(settle)
}

function settle(): void {
	settling = false
	const wanted = asked
	asked = new Set()
	starved = [...wanted].some(key => stopped.has(key))

	// Work of a kind that is asked for again with something else is no longer what is wanted:
	// a value being dragged asks for each of what it passes, and only the last matters.
	const kinds = new Set([...wanted].map(key => jobs.get(key)?.name))
	const outdated = (key: string): boolean => !wanted.has(key) && kinds.has(jobs.get(key)?.name)
	queue = queue.filter(key => {
		if (!outdated(key)) return true
		jobs.delete(key)
		return false
	})
	if (running !== null && outdated(running.key)) {
		running.stop()
		jobs.delete(running.key)
		running = null
	}
	next()
	sayStatus()
}

function next(): void {
	if (running !== null || runner === null) return
	const key = queue.pop()
	if (key === undefined) return
	const job = jobs.get(key)!
	const stop = runner(job, path => {
		if (running?.key !== key) return
		running = null
		jobs.delete(key)
		if (path === null) failed.add(key)
		else keep(key, path)
		next()
		sayStatus()
		for (const listener of doneListeners) listener()
	})
	running = { key, stop }
}

/** Has what is wanted told anew, once whatever is being worked out has asked for it. */
export function checkWork(): void {
	if (settling) return
	settling = true
	queueMicrotask(settle)
}

function stopAll(): string[] {
	const keys = [...queue, ...(running === null ? [] : [running.key])]
	running?.stop()
	running = null
	queue = []
	jobs.clear()
	return keys
}

/** Stops the work being done and waiting. What wanted it stays as it is without it. */
export function stopWork(): void {
	const keys = stopAll()
	if (keys.length === 0) return
	for (const key of keys) stopped.add(key)
	// Not without end: what was stopped long ago is done after all if it is ever wanted again.
	for (const old of stopped) {
		if (stopped.size <= KEPT) break
		stopped.delete(old)
	}
	starved = true
	sayStatus()
}

/** Has what was stopped done after all. */
export function resumeWork(): void {
	if (stopped.size === 0) return
	stopped.clear()
	starved = false
	sayStatus()
	for (const listener of doneListeners) listener()
}
