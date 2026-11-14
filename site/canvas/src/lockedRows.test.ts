import { buildPrelude } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { isRowLocked, sceneOf } from './scene'

const env = withGraphics(buildPrelude())
const P = (x: number) => `(path.circle [${x} 0] 1)`
const locked = (source: string) => {
	const root = parse(source)
	return Object.fromEntries(sceneOf(root, env).map(({ row }) => [row.replaceAll('binding:', ''), isRowLocked(root, env, row)]))
}

describe('a row that is locked', () => {
	it('is one that is locked as a whole, and no other', () => {
		expect(locked(`[a = @${P(1)} b = ${P(2)}]`)).toEqual({ a: true, b: false })
	})

	it('is not one that only has something locked in it', () => {
		expect(locked(`[a = (path.circle @[1 0] 1)]`)).toEqual({ a: false })
	})

	it('is so under a style too', () => {
		expect(locked(`[a = @(style ${P(1)} {fill: "#ff0000"})]`)).toEqual({ a: true })
		expect(locked(`[a = (style ${P(1)} {fill: "#ff0000"})]`)).toEqual({ a: false })
	})

	it('is all that is in a group that is locked', () => {
		const rows = locked(`[g = @[a = ${P(1)} b = ${P(2)}] c = ${P(3)}]`)
		expect(rows['c']).toBe(false)
		expect(Object.entries(rows).filter(([row]) => row.startsWith('g')).every(([, is]) => is)).toBe(true)
	})
})
