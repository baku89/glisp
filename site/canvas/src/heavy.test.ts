import { buildPrelude, type Env, evaluate, parse } from '@glisp/lang'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { checkWork, onWorkDone, resumeWork, setHeavyRunner, stopWork, workStatus } from './heavy'
import { doHeavy, type HeavyJob, type Path } from './heavyWork'

const env: Env = withGraphics(buildPrelude())

/** A runner that does a job only when told to, as a worker gets to it in its own time. */
function runnerByHand() {
	const waiting: { job: HeavyJob; done: (path: Path | null) => void; stopped: boolean }[] = []
	setHeavyRunner((job, done) => {
		const entry = { job, done, stopped: false }
		waiting.push(entry)
		return () => (entry.stopped = true)
	})
	return {
		waiting,
		/** Does the job started last, if it was not stopped. */
		finish(): void {
			const entry = waiting.at(-1)!
			if (!entry.stopped) entry.done(doHeavy(entry.job.name, entry.job.args))
		},
	}
}

const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))
const big = (wavelength: number): string => `(path.zigzag (path.rect [0 0] [200 100]) 2 ${wavelength})`
const shadowOf = (wavelength: number): string => `(path.shadow ${big(wavelength)} [20 20])`
const vertices = (value: unknown): number =>
	(value as { path: Path }).path.curves.reduce((n, curve) => n + curve.vertices.length, 0)
const awaited = (src: string): string[] =>
	evaluate(parse(src), env).diagnostics.flatMap(d => (d.awaiting === undefined ? [] : [d.awaiting]))

describe('heavy work', () => {
	afterEach(() => setHeavyRunner(null))

	it('is done where it is asked for, with nowhere else to do it', () => {
		const { value, diagnostics } = evaluate(parse(shadowOf(1)), env)
		expect(diagnostics).toEqual([])
		expect(vertices(value)).not.toBe(vertices(evaluate(parse(big(1)), env).value))
	})

	describe('with somewhere else to do it', () => {
		let runner: ReturnType<typeof runnerByHand>
		beforeEach(() => {
			runner = runnerByHand()
		})

		it('is done where it is asked for all the same, of a path with little to it', () => {
			const { diagnostics } = evaluate(parse('(path.shadow (path.rect [0 0] [10 10]) [20 20])'), env)
			expect(diagnostics).toEqual([])
			expect(runner.waiting).toEqual([])
		})

		it('is the path as it is without it until it is done, and then what it comes to', async () => {
			const before = evaluate(parse(shadowOf(1)), env)
			expect(before.diagnostics.map(d => d.awaiting?.slice(0, 12))).toEqual(['work:shadow:'])
			expect(vertices(before.value)).toBe(vertices(evaluate(parse(big(1)), env).value))
			await settled()
			expect(workStatus()).toBe('working')

			let told = 0
			const off = onWorkDone(() => told++)
			runner.finish()
			off()
			expect(told).toBe(1)
			expect(workStatus()).toBe('idle')

			const after = evaluate(parse(shadowOf(1)), env)
			expect(after.diagnostics).toEqual([])
			expect(vertices(after.value)).not.toBe(vertices(before.value))
			// And that is kept: asked for again, it is the very same.
			const again = evaluate(parse(shadowOf(1)), env).value as { path: Path }
			expect(again.path).toBe((after.value as { path: Path }).path)
		})

		it('stays as it is without it once stopped, until it is asked to go on', async () => {
			awaited(shadowOf(1.1))
			await settled()
			stopWork()
			expect(runner.waiting.at(-1)!.stopped).toBe(true)
			expect(workStatus()).toBe('stopped')

			// Working it out again does not start it again.
			const jobs = runner.waiting.length
			expect(awaited(shadowOf(1.1))).toHaveLength(1)
			await settled()
			expect(runner.waiting).toHaveLength(jobs)
			expect(workStatus()).toBe('stopped')

			let told = 0
			const off = onWorkDone(() => told++)
			resumeWork()
			off()
			expect(told).toBe(1)
			awaited(shadowOf(1.1))
			await settled()
			expect(runner.waiting).toHaveLength(jobs + 1)
			runner.finish()
			expect(awaited(shadowOf(1.1))).toEqual([])
		})

		it('is other work when what it is given changes, which is done though the last was stopped', async () => {
			awaited(shadowOf(1.2))
			await settled()
			stopWork()
			awaited(shadowOf(1.3))
			await settled()
			expect(workStatus()).toBe('working')
			runner.finish()
			expect(awaited(shadowOf(1.3))).toEqual([])
		})

		it('gives up what is no longer asked for, for what is asked for instead', async () => {
			awaited(shadowOf(1.4))
			await settled()
			const first = runner.waiting.at(-1)!
			awaited(shadowOf(1.5))
			await settled()
			expect(first.stopped).toBe(true)
			expect(runner.waiting.at(-1)).not.toBe(first)
			runner.finish()
			expect(awaited(shadowOf(1.5))).toEqual([])
		})

		it('says it is no longer stopped once nothing wants what was', async () => {
			awaited(shadowOf(1.6))
			await settled()
			stopWork()
			expect(workStatus()).toBe('stopped')
			checkWork()
			await settled()
			expect(workStatus()).toBe('idle')
		})
	})
})
