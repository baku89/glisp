import { describe, expect, it } from 'vitest'

import { distanceBetween, evaluate, lineageOf, meansSame, pushLetFrame, type TypeValue } from './eval.js'
import { infer } from './infer.js'
import { parse } from './parse.js'
import { buildPrelude } from './prelude.js'
import type { LetAST } from './types.js'

describe('what a type was made of', () => {
	const env = pushLetFrame(
		parse('{Width = (: number min: 0) StrokeWidth = (: Width label: "Stroke Width") Percent = (: number suffix: "%")}') as LetAST,
		buildPrelude()
	)
	const typeOf = (src: string) => infer(parse(src), env)!
	const wanted = evaluate(parse('StrokeWidth'), env).value as TypeValue
	const far = (src: string) => distanceBetween(typeOf(src), wanted)

	it('goes back to the type that only says which values it has', () => {
		expect(lineageOf(wanted).map(t => t.meta?.print() ?? t.typeName)).toEqual(['{min: 0 label: "Stroke Width"}', '{min: 0}', 'number'])
	})

	it('has what means what is wanted nearest, then what that was made of, then what means something else', () => {
		expect(far('^StrokeWidth 2')).toBe(0)
		expect(far('^Width 2')).toBe(1)
		expect(far('2')).toBe(2)
		expect(far('^Percent 2')).toBe(2.5)
		expect(far('"a"')).toBeGreaterThan(2.5)
	})

	it('says nothing of what fits', () => {
		expect(wanted.fits(-1)).toBe(true)
		expect(meansSame(typeOf('^Width 2'), evaluate(parse('Width'), env).value as TypeValue)).toBe(true)
	})
})
