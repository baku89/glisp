import { buildPrelude, print } from '@glisp/lang'
import { withStepKept } from '@glisp/tweeq/keptReferences'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'

const env = withGraphics(buildPrelude())

const SKETCH = `[
  line1 = (path.line [/square1/origin:/0 (+ /square1/origin:/1 /square1/size:)] [(+ /square1/origin:/0 /square1/size:) /square1/origin:/1])
  square1 = (path.square [-200 -250] 100)
]`

/** The program after `times` steps of the square, on one line. */
const stepped = (times: number): string => {
	let now = parse(SKETCH)
	for (let i = 0; i < times; i++) now = withStepKept(now, env, ['binding:square1'], 'step') as typeof now
	return print(now).replace(/\s+/g, ' ')
}

describe('a square worked out a step at a time', () => {
	it('is a rectangle, then a polygon, then the data of a path, and nothing further', () => {
		expect(stepped(1)).toContain('square1 = (path.rect [-200 -250] [100 100])')
		expect(stepped(2)).toContain('square1 = (path.polygon [-200 -250] [-100 -250] [-100 -150] [-200 -150])')
		expect(stepped(3)).toContain('square1 = (path.d "M -200,-250 L -100,-250 L -100,-150 L -200,-150 Z")')
		expect(withStepKept(parse(stepped(3)), env, ['binding:square1'], 'step')).toBeNull()
	})

	it('leaves what referred into it coming to what it did: a link that still does stays one', () => {
		// A rectangle has a place as a square does, and its size is two numbers where that was one.
		expect(stepped(1)).toContain('line1 = (path.line [/square1/origin:/0 (+ /square1/origin:/1 100)] [(+ /square1/origin:/0 100) /square1/origin:/1])')
		// A polygon has neither.
		expect(stepped(2)).toContain('line1 = (path.line [-200 (+ -250 100)] [(+ -200 100) -250])')
		expect(stepped(3)).toContain('line1 = (path.line [-200 (+ -250 100)] [(+ -200 100) -250])')
	})
})
