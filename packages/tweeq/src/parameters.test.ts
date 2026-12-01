import { buildPrelude, parse, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { parameterAddedAt, parameterRemovedAt, parameterRenamedAt, promotedAt } from './multiRows'
import { viewOf } from './structure'

const env = buildPrelude()
const F = '{f = (=> [] (+ (* 2 3) 1)) a = (f)}'

describe('the parameters of a function, as rows of it', () => {
	it('are each a row called what it is, holding its type', () => {
		const root = parse('{f = (=> [x: number label: string] x)}') as { bindings: readonly (readonly [string, Parameters<typeof viewOf>[0]])[] }
		const slots = viewOf(root.bindings[0]![1], env).slots.filter(({ key }) => key.startsWith('param'))
		expect(slots.map(({ key, label, ast }) => [key, label, print(ast)])).toEqual([
			['param0', 'x', 'number'],
			['param1', 'label', 'string'],
		])
		expect(print(slots[1]!.replace(parse('number')))).toBe('(=> [x: number label: number] x)')
	})

	it('are none for a function of none', () => {
		const root = parse(F) as { bindings: readonly (readonly [string, Parameters<typeof viewOf>[0]])[] }
		expect(viewOf(root.bindings[0]![1], env).slots.filter(({ key }) => key.startsWith('param'))).toEqual([])
	})
})

describe('what is written in a body, promoted', () => {
	it('is a parameter called what its row is, that each call gives', () => {
		const result = promotedAt(parse(F), env, 'binding:f/body/arg0/arg1')!
		expect(print(result.ast)).toBe(`{f = (=> [${result.name}: number] (+ (* 2 ${result.name}) 1)) a = (f 3)}`)
	})

	it('is called something else if that is taken', () => {
		const first = promotedAt(parse(F), env, 'binding:f/body/arg0/arg0')!
		const second = promotedAt(first.ast, env, 'binding:f/body/arg0/arg1')!
		expect(second.name).not.toBe(first.name)
		expect(print(second.ast)).toBe(`{f = (=> [${first.name}: number ${second.name}: number] (+ (* ${first.name} ${second.name}) 1)) a = (f 2 3)}`)
	})

	it('is nothing for what is not in a body, or is all of it', () => {
		expect(promotedAt(parse(F), env, 'binding:a')).toBeNull()
		expect(promotedAt(parse(F), env, 'binding:f/body')).toBeNull()
		expect(promotedAt(parse('{a = (+ 1 2)}'), env, 'binding:a/arg0')).toBeNull()
	})
})

describe('a parameter added, taken away, and called something else, by its row', () => {
	it('is one more, a number, that each call gives as 0', () => {
		const result = parameterAddedAt(parse(F), env, 'binding:f')!
		expect(result.name).toBe('value')
		expect(print(result.ast)).toBe('{f = (=> [value: number] (+ (* 2 3) 1)) a = (f 0)}')
		expect(parameterAddedAt(parse(F), env, 'binding:a')).toBeNull()
	})

	it('is taken away from each call, unless the body refers to it', () => {
		const root = parse('{f = (=> [x: number y: number] x) a = (f 1 2)}')
		expect(print(parameterRemovedAt(root, env, 'binding:f/param1')!)).toBe('{f = (=> [x: number] x) a = (f 1)}')
		expect(parameterRemovedAt(root, env, 'binding:f/param0')).toBeNull()
		expect(parameterRemovedAt(root, env, 'binding:a/arg0')).toBeNull()
	})

	it('is called something else in the body and in each call', () => {
		const root = parse('{f = (=> [x: number] (* x 2)) a = (f x: 1)}')
		expect(print(parameterRenamedAt(root, env, 'binding:f/param0', 'width')!)).toBe('{f = (=> [width: number] (* width 2)) a = (f width: 1)}')
	})
})
