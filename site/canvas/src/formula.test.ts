import { buildPrelude, check, evaluate, parse, print, toAst } from '@glisp/lang'
import type { Path } from 'pave'
import { length } from 'pave/path/metrics'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { sceneOf } from './scene'
import { parse as program } from './program.testing'

const env = withGraphics(buildPrelude())
const pathOf = (source: string): Path => {
	const { value, diagnostics } = evaluate(parse(source), env)
	expect(diagnostics).toEqual([])
	return (value as { path: Path }).path
}
const ends = (path: Path) => path.curves.map(({ vertices }) => [vertices[0]!.point, vertices.at(-1)!.point].map(p => p.map(n => Math.round(n * 1000) / 1000)))

describe('path.formula', () => {
	it('goes where its function goes, from 0 to 1 unless it is said', () => {
		const line = pathOf('(path.formula #[(* 100 %) 0])')
		expect(ends(line)).toEqual([[[0, 0], [100, 0]]])
		expect(length(line)).toBeCloseTo(100)
		expect(ends(pathOf('(path.formula #[% (* % %)] from: -1 to: 2)'))).toEqual([[[-1, 1], [2, 4]]])
	})

	it('is a smooth curve through its pieces, as near to it as can be told', () => {
		// A circle of radius 50, whose length is known.
		const circle = pathOf('(path.formula #[(* 50 (cos (* tau %))) (* 50 (sin (* tau %)))] count: 8)')
		expect(length(circle)).toBeCloseTo(2 * Math.PI * 50, 0)
		expect(circle.curves[0]!.vertices.length).toBe(9)
		expect(circle.curves[0]!.vertices.slice(1).every(({ command }) => command === 'C')).toBe(true)
	})

	it('is a circle at first, until it is said what it is', () => {
		const first = pathOf('(path.formula)')
		expect(length(first)).toBeCloseTo(2 * Math.PI * 50, 0)
	})

	it('goes on from the next place it has where its function has none', () => {
		// No square root below 0: only the part above it is drawn.
		const half = pathOf('(path.formula #[% (sqrt %)] from: -1 to: 1 count: 20)')
		expect(half.curves.length).toBe(1)
		expect(ends(half)[0]![0]![0]).toBeGreaterThanOrEqual(0)
	})

	it('says why it has no place, only where it has one nowhere', () => {
		const { value, diagnostics } = evaluate(parse('(path.formula #[% (sqrt %)] from: -2 to: -1 count: 20)'), env)
		expect(diagnostics.map(({ message }) => message)).toEqual(['a negative number has no square root'])
		// Nothing, for what takes it to go by what it would be itself.
		expect(print(toAst(value, env))).toBe('()')
	})

	it('is drawn with no more pieces than can be drawn', () => {
		const many = pathOf('(path.formula #[% 0] count: 100000)')
		expect(many.curves[0]!.vertices.length).toBe(1001)
	})

	it('is checked as a path of a function of a number that gives a point', () => {
		expect(check(parse('(path.formula #[% %])'), env)).toEqual([])
		expect(check(parse('(path.formula 5)'), env).length).toBeGreaterThan(0)
	})

	it('is drawn on the canvas, and written back as it was', () => {
		const root = program('[f = (path.formula #[(* 10 %) 0])]')
		expect(sceneOf(root, env).map(({ row, draw }) => [row, draw])).toEqual([['binding:f', 'path']])
		expect(print(root)).toContain('(path.formula #[(* 10 %) 0])')
	})
})
