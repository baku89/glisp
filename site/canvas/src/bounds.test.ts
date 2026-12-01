import { buildPrelude, type Env, evaluate, parse } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'

const env: Env = withGraphics(buildPrelude())
const RECT = '(path.rect [0 0] [2 3])'
const CIRCLE = '(path.circle [10 10] 5)'

const boundsOf = (source: string) => {
	const { value, diagnostics } = evaluate(parse(`(path.bounds ${source})`), env)
	expect(diagnostics).toEqual([])
	const { origin, size } = value as { origin: number[]; size: number[] }
	return [...origin, ...size].map(n => Math.round(n * 1000) / 1000)
}

describe('path.bounds', () => {
	it('is the area a path just fits in', () => {
		expect(boundsOf(RECT)).toEqual([0, 0, 2, 3])
		expect(boundsOf(CIRCLE)).toEqual([5, 5, 10, 10])
	})

	it('is that of the path in a style, whatever its line is', () => {
		expect(boundsOf(`(style ${RECT} {stroke: "#000000" width: 10})`)).toEqual([0, 0, 2, 3])
	})

	it('is around all of a group together, and of the groups in it', () => {
		expect(boundsOf(`[${RECT} ${CIRCLE}]`)).toEqual([0, 0, 15, 15])
		expect(boundsOf(`[(style ${RECT} {fill: "#ff0000"}) [${CIRCLE}]]`)).toEqual([0, 0, 15, 15])
	})

	it('is around those it names', () => {
		const { value } = evaluate(parse(`{a = (style ${RECT} {fill: "#ff0000"}) b = ${CIRCLE} (path.bounds [a b])}`), env)
		expect(value).toMatchObject({ origin: [0, 0] })
	})

	it('leaves out what has no extent, and is nowhere with nothing in it', () => {
		expect(boundsOf(`[${RECT} [50 50] (path.d "")]`)).toEqual([0, 0, 2, 3])
		expect(boundsOf('[]')).toEqual([0, 0, 0, 0])
	})

	it('is the area of an artboard that cuts off what is on it, and reaches what is on one that does not', () => {
		expect(boundsOf(`(artboard (rect [100 100] [50 50]) [${CIRCLE}])`)).toEqual([100, 100, 50, 50])
		expect(boundsOf(`(artboard (rect [100 100] [50 50]) [(path.circle [60 10] 5)] clip: false)`)).toEqual([100, 100, 65, 50])
	})
})
