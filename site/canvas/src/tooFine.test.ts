import { buildPrelude, type Env, evaluate, parse } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'

const env: Env = withGraphics(buildPrelude())
const LINE = '(path.line [0 0] [1000 0])'
const pointsOf = (src: string): number => {
	const { value } = evaluate(parse(src), env)
	return JSON.stringify(value).length
}

describe('what is asked for more finely than can be drawn', () => {
	it('is a zigzag of no more turns than can be, however short its wavelength', () => {
		const fine = pointsOf(`(path.zigzag ${LINE} 5 0.2)`)
		expect(pointsOf(`(path.zigzag ${LINE} 5 0.000000001)`)).toBe(fine)
		// One that is not too fine is as it is said.
		expect(pointsOf(`(path.zigzag ${LINE} 5 100)`)).toBeLessThan(fine)
	})

	it('is a path divided no more times than can be', () => {
		expect(pointsOf(`(path.subdivide ${LINE} 1000000000)`)).toBe(pointsOf(`(path.subdivide ${LINE} 1000)`))
	})
})
