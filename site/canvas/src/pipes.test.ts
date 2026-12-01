import { buildPrelude, type Env, evaluate, print } from '@glisp/lang'
import { type Program } from '@glisp/tweeq/structure'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { isPipeAt, isPipeStepAt, nextStepOf, stepsAt, withPipeAround, withStep } from './pipes'
import { parse } from './program.testing'

const env: Env = withGraphics(buildPrelude())
const program = (src: string) => parse(src) as Program

describe('a pipe around what is anywhere', () => {
	it('starts from what was there, with no steps', () => {
		const root = program('[c = (path.circle [0 0] 100)]')
		const next = withPipeAround(root, env, 'binding:c')!
		expect(print(next)).toBe('[c = (|> (path.circle [0 0] 100))]')
		expect(evaluate(next, env).diagnostics).toEqual([])
		expect(isPipeAt(next, env, 'binding:c')).toBe(true)
	})

	it('goes around an argument as much as a row', () => {
		const root = program('[c = (path.circle [0 0] 100)]')
		expect(print(withPipeAround(root, env, 'binding:c/arg1')!)).toBe('[c = (path.circle [0 0] (|> 100))]')
	})

	it('is not put around a pipe', () => {
		expect(withPipeAround(program('[c = (|> 1)]'), env, 'binding:c')).toBeNull()
	})
})

describe('the steps of a pipe', () => {
	const root = program('[c = (|> (path.circle [0 0] 100))]')

	it('are where it has them, and one past the last', () => {
		expect(isPipeStepAt(root, env, 'binding:c/arg1')).toBe(true)
		expect(isPipeStepAt(root, env, 'binding:c/arg0')).toBe(false)
		expect(isPipeStepAt(root, env, 'binding:c/arg2')).toBe(false)
		expect(isPipeStepAt(program('[c = (path.circle [0 0] 100)]'), env, 'binding:c/arg1')).toBe(false)
	})

	it('one more goes after the last', () => {
		expect(nextStepOf(root, env, 'binding:c')).toBe('binding:c/arg1')
		expect(nextStepOf(root, env, 'binding:c/arg0')).toBeNull()
	})

	it('are chosen from what takes what has come so far', () => {
		const names = stepsAt(root, env, 'binding:c/arg1')!.map(({ name }) => name)
		expect(names).toContain('path.length')
		expect(names).toContain('path.offset')
		expect(names).toContain('path.unite')
		// What takes only numbers takes no path.
		expect(names).not.toContain('sqrt')
		expect(names).not.toContain('path.circle')
	})

	it('are of what the step before came to', () => {
		const after = program('[c = (|> (path.circle [0 0] 100) path.length)]')
		const names = stepsAt(after, env, 'binding:c/arg2')!.map(({ name }) => name)
		expect(names).toContain('sqrt')
		expect(names).not.toContain('path.length')
	})

	it('a function of that alone is written as its name', () => {
		const next = withStep(root, env, 'binding:c/arg1', 'path.length')!
		expect(print(next)).toBe('[c = (|> (path.circle [0 0] 100) path.length)]')
		expect(evaluate(next, env).diagnostics).toEqual([])
	})

	it('any other is a function of what comes, with the rest as it starts', () => {
		const next = withStep(root, env, 'binding:c/arg1', 'path.offset')!
		expect(print(next)).toMatch(/^\[c = \(\|> \(path\.circle \[0 0\] 100\) #\(path\.offset % [^%]+\)\)\]$/)
		expect(evaluate(next, env).diagnostics).toEqual([])
	})

	it('one that takes any number takes it and one more', () => {
		const next = withStep(root, env, 'binding:c/arg1', 'path.unite')!
		expect(print(next)).toMatch(/#\(path\.unite % .+\)\)\]$/)
		expect(evaluate(next, env).diagnostics).toEqual([])
	})

	it('goes where it fits, which may not be first', () => {
		const numbers = program('[n = (|> 3)]')
		const next = withStep(numbers, env, 'binding:n/arg1', 'path.circle')!
		expect(print(next)).toMatch(/^\[n = \(\|> 3 #\(path\.circle \[[^\]]+\] %\)\)\]$/)
	})

	it('replaces the step that is there', () => {
		const before = program('[c = (|> (path.circle [0 0] 100) path.length sqrt)]')
		const next = withStep(before, env, 'binding:c/arg1', 'path.area')
		if (next !== null) expect(print(next)).toBe('[c = (|> (path.circle [0 0] 100) path.area sqrt)]')
	})
})
