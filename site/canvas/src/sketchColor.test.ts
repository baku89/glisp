import { buildPrelude, parse, resolveTypeSlot } from '@glisp/lang'
import { markOfType, scopeOfType } from '@glisp/tweeq/typeColor'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { cardsOf } from './cards'
import { parse as parseProgram } from './program.testing'

const env = withGraphics(buildPrelude())

describe('what an artboard holds, which can hold itself', () => {
	it('has a color, or none, and does not go round for ever', () => {
		const sketch = resolveTypeSlot(parse('Sketch'), env)
		expect(sketch).not.toBeNull()
		expect(() => scopeOfType(sketch)).not.toThrow()
		expect(() => markOfType(sketch, [])).not.toThrow()
		// A program with an artboard in it is still read through.
		expect(() => cardsOf(parseProgram('[b = (artboard (rect.new [0 0] [10 10]) [a = (path.circle [1 1] 1)])]'), env)).not.toThrow()
	})
})
