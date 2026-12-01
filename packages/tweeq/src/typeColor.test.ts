import { buildPrelude, infer, parse, resolveTypeSlot } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { colorOfType, isManyType, markOfType, scopeOfType } from './typeColor'

const env = buildPrelude()
const type = (source: string) => infer(parse(source), env)
const scope = (source: string) => scopeOfType(type(source))

describe('the color of a type', () => {
	it('is that of its values as they are written', () => {
		expect(scope('1')).toBe('number')
		expect(scope('"a"')).toBe('string')
		expect(scope('true')).toBe('constant.language')
		expect(scope('()')).toBe('constant.language')
	})

	it('is that of what an expression comes to', () => {
		expect(scope('(+ 1 2)')).toBe('number')
		expect(scope('(< 1 2)')).toBe('constant.language')
	})

	it('is that of a function for anything that is called', () => {
		expect(scope('+')).toBe('function')
		expect(scope('(=> [x: number] x)')).toBe('function')
	})

	it('is the same whatever is said about the type', () => {
		expect(scope('(number min: 0)')).toBe('number')
	})

	it('is what the members of a union share, and none if they do not', () => {
		expect(scope('(| 1 2)')).toBe('number')
		expect(scope('(| number string)')).toBeNull()
	})

	it('is none for what is written with no token of its own, or is not known', () => {
		expect(scope('[1 "a"]')).toBeNull()
		expect(scope('{a: 1}')).toBeNull()
		expect(scopeOfType(null)).toBeNull()
	})

	it('comes from the rules of a theme, the nearest that covers it', () => {
		const rules = [{ token: 'number', foreground: 'ff8800' }, { token: 'constant', foreground: '0000ff' }]
		expect(colorOfType(type('1'), rules)).toBe('#ff8800')
		expect(colorOfType(type('true'), rules)).toBe('#0000ff')
		expect(colorOfType(type('"a"'), rules)).toBeUndefined()
		expect(colorOfType(type('[1 "a"]'), rules)).toBeUndefined()
	})

	it('is that of what a vector holds, which is told from one of them by being many', () => {
		expect(scope('[1 2]')).toBe('number')
		expect(scope('[[1 2] [3 4]]')).toBe('number')
		expect(isManyType(type('[1 2]'))).toBe(true)
		expect(isManyType(type('[1 "a"]'))).toBe(true)
		expect(isManyType(type('1'))).toBe(false)
		expect(isManyType(type('{a: [1]}'))).toBe(false)
		expect(isManyType(null)).toBe(false)
	})

	it('is the hue a type says it goes by, which makes it one thing and not many', () => {
		const point = resolveTypeSlot(parse('(: [number number] hue: "cyan")'), env)!
		expect(scopeOfType(point)).toBe('regexp')
		expect(isManyType(point)).toBe(false)
		// Many of them are still many, of that hue.
		const points = resolveTypeSlot(parse('[...(: [number number] hue: "cyan")]'), env)!
		expect(scopeOfType(points)).toBe('regexp')
		expect(isManyType(points)).toBe(true)
		// A hue that no palette has says nothing.
		const odd = resolveTypeSlot(parse('(: [number number] hue: "beige")'), env)!
		expect(scopeOfType(odd)).toBe('number')
	})
})

describe('how a type is marked', () => {
	const RULES = [
		{ token: 'number', foreground: 'aa0000' },
		{ token: 'string', foreground: '00aa00' },
		{ token: 'function', foreground: '0000aa' },
	]
	const mark = (source: string) => markOfType(type(source), RULES)
	const slot = (source: string) => markOfType(resolveTypeSlot(parse(source), env), RULES)
	const NUMBER = colorOfType(type('1'), RULES)
	const STRING = colorOfType(type('"a"'), RULES)

	it('is a value for what is one thing, in its color', () => {
		expect(mark('1')).toEqual({ kind: 'value', color: NUMBER })
		expect(NUMBER).toBeDefined()
	})

	it('is many for a vector, in the color of what it holds', () => {
		expect(mark('[1 2 3]')).toEqual({ kind: 'many', color: NUMBER })
	})

	it('is a function, by what it takes and what it gives', () => {
		expect(mark('(=> [x: number]: string "a")')).toEqual({ kind: 'function', takes: NUMBER, gives: STRING })
		expect(mark('(=> [x: number] x)')).toMatchObject({ kind: 'function', takes: NUMBER })
	})

	it('is what holds a value of another type, in that type\'s color', () => {
		expect(slot('(IO number)')).toEqual({ kind: 'holds', color: NUMBER })
		expect(slot('(IO string)')).toEqual({ kind: 'holds', color: STRING })
	})

	it('is a value with no color where nothing is known', () => {
		expect(markOfType(null, RULES)).toEqual({ kind: 'value' })
	})
})
