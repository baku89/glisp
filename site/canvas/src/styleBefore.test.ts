import { buildPrelude, type Env } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { styledByRecord, withPaintRecords } from './styleBefore'

const env: Env = withGraphics(buildPrelude())

describe('a style written before how it draws was a record', () => {
	it('is given what it said as a record', () => {
		expect(withPaintRecords('(style (path.circle [0 0] 1) fill: "#ff0000" width: 2)')).toBe(
			'(style (path.circle [0 0] 1) {fill: "#ff0000" width: 2})'
		)
	})

	it('has what it was given by place said by name', () => {
		expect(withPaintRecords('(style p "#ff0000" "none" 2)')).toBe('(style p {fill: "#ff0000" stroke: "none" width: 2})')
		expect(withPaintRecords('(style p "#ff0000" width: 2)')).toBe('(style p {fill: "#ff0000" width: 2})')
		expect(withPaintRecords('(style p "#ff0000" ../k)')).toBe('(style p {fill: "#ff0000" stroke: ../../k})')
	})

	it('is done within another, and where what it says is not written out', () => {
		expect(withPaintRecords('[(style (path.offset (style p fill: "a (b") 2) stroke: k dash: [4 2])]')).toBe(
			'[(style (path.offset (style p {fill: "a (b"}) 2) {stroke: k dash: [4 2]})]'
		)
	})

	it('stays as it is, written as it is now or saying nothing', () => {
		for (const now of ['(style p {fill: "#ff0000"})', '(style p ink)', '(style p paint: ink)', '(style p)', '(style p {...ink width: 2})']) {
			expect(withPaintRecords(now)).toBe(now)
		}
	})

	it('has a path to what it said go on into the record', () => {
		const before = '{a = (style (path.circle [0 0] 1) fill: "#ff0000" width: 2) b = (style (path.circle [0 0] 2) fill: ../a/fill: width: (* 2 ../../a/width:))}'
		const now = styledByRecord(before, env)
		expect(now).toBe(
			'{a = (style (path.circle [0 0] 1) {fill: "#ff0000" width: 2}) b = (style (path.circle [0 0] 2) {fill: ../../a/paint:/fill: width: (* 2 ../../../a/paint:/width:)})}'
		)
		expect(styledByRecord(now, env)).toBe(now)
	})

	it('leaves a path to what is called the same of something else', () => {
		const other = '{a = {width: 2} b = (path.offset (path.circle [0 0] 1) ../a/width:)}'
		expect(styledByRecord(other, env)).toBe(other)
	})
})
