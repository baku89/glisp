import { buildPrelude, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { canFlip, flippedRelation, relationOf } from './relations'
import { valueOfRow } from './scene'

const env = withGraphics(buildPrelude())

describe('a relation turned round', () => {
	it('has what was offset be what the other is offset from, both staying where they are', () => {
		const root = parse('{main = [a = ^point [100 100] b = (vec2.offset a [30 40])]}')
		expect(canFlip(root, env, 'binding:b')).toBe(true)
		const next = flippedRelation(root, env, 'binding:b')!
		expect(print(next)).toContain('a = (vec2.offset b [-30 -40])')
		expect(print(next)).toContain('b = ^point [130 140]')
		expect(valueOfRow(next, env, 'binding:a')).toEqual([100, 100])
		// And back again, as it was, from either of them.
		expect(print(flippedRelation(next, env, 'binding:a')!)).toBe(print(root))
		expect(relationOf(next, env, 'binding:b')).toBe('binding:a')
	})

	it('goes back across the same line', () => {
		const root = parse('{main = [a = ^point [10 20] l = (line.vertical [50 0]) b = (vec2.reflect a l)]}')
		const next = flippedRelation(root, env, 'binding:b')!
		expect(print(next)).toContain('a = (vec2.reflect b l)')
		expect(print(next)).toContain('b = ^point [90 20]')
		const [x, y] = valueOfRow(next, env, 'binding:a') as [number, number]
		expect([x, y]).toEqual([10, expect.closeTo(20)])
	})

	it('goes back by what is worked out, times -1', () => {
		const root = parse('{main = [d = [5 0] a = [0 0] b = (vec2.offset a d)]}')
		const next = flippedRelation(root, env, 'binding:b')!
		expect(print(next)).toContain('a = (vec2.offset b (vec2.scale d -1))')
		expect(print(next)).toContain('b = [5 0]')
	})

	it('is not, from what is worked out itself, which would lose how it is', () => {
		const root = parse('{main = [p = ^point [0 0] a = (vec2.offset p [1 0]) b = (vec2.offset a [30 40])]}')
		expect(canFlip(root, env, 'binding:b')).toBe(false)
		expect(canFlip(parse('{main = [a = ^point [0 0] b = (vec2.lerp a [10 0] 0.5)]}'), env, 'binding:b')).toBe(false)
	})
})
