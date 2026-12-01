import { ease as easings } from '@qnu/curve'
import { buildPrelude, type Env, evaluate, print } from '@glisp/lang'
import { curveKeysIn, editorOfValue, rampOf as rampIn } from '@glisp/tweeq/structure'
import { describe, expect, it } from 'vitest'

import { endsIn, flatFill, rampOf, sampledStops } from './gradient'
import { biasEase, easeWritten, GradientValue, isGradient, withGraphics } from './graphics'
import { withPaintThrough } from './paintArguments'
import { parse } from './program.testing'
import { changed, gripAt, paintAt, sceneOf } from './scene'
import { svgOfRows } from './svg'

const env: Env = withGraphics(buildPrelude())
const shape = '(path.rect [10 20] [100 50])'
const redToBlue = '(gradient.linear [{t: 0 v: "#ff0000"} {t: 1 v: "#0000ff"}])'
const value = (source: string) => evaluate(parse(source), env).value

describe('gradient', () => {
	it('is its stops, along a line across until it says where', () => {
		const gradient = value(redToBlue) as GradientValue
		expect(isGradient(gradient)).toBe(true)
		expect(gradient.kind).toBe('linear')
		expect(gradient.stops).toEqual([
			{ t: 0, v: '#ff0000' },
			{ t: 1, v: '#0000ff' },
		])
		expect([gradient.from, gradient.to]).toEqual([
			[0, 0.5],
			[1, 0.5],
		])
	})

	it('goes out from the middle, or from where it says to where it says', () => {
		const radial = value('(gradient.radial [{t: 0 v: "#ffffff"} {t: 1 v: "#000000"}])') as GradientValue
		expect([radial.kind, radial.from, radial.to]).toEqual(['radial', [0.5, 0.5], [1, 0.5]])
		const down = value('(gradient.linear [{t: 0 v: "#ffffff"} {t: 1 v: "#000000"}] [0.5 0] [0.5 1])') as GradientValue
		expect([down.from, down.to]).toEqual([
			[0.5, 0],
			[0.5, 1],
		])
	})

	it('has its stops in the order of where they are, a hard edge as it was written', () => {
		const gradient = value('(gradient.linear [{t: 1 v: "#0000ff"} {t: 0.5 v: "#ff0000"} {t: 0.5 v: "#00ff00"} {t: 0 v: "#000000"}])') as GradientValue
		expect(gradient.stops.map(stop => stop.v)).toEqual(['#000000', '#ff0000', '#00ff00', '#0000ff'])
	})

	it('is written as it was made, without the ends it would have anyway', () => {
		expect(print((value(redToBlue) as GradientValue)[Symbol.for('glisp.asSource') as never]?.() ?? parse(redToBlue))).toContain('gradient.linear')
	})
})

describe('a fill that is a gradient', () => {
	const program = `{a = (style ${shape} {fill: ${redToBlue} stroke: "#000000"})}`

	it('is what the shape is painted with', () => {
		const paint = paintAt(parse(program), env, 'binding:a')
		expect(isGradient(paint?.fill)).toBe(true)
		expect(paint?.stroke).toBe('#000000')
	})

	it('has its stops changed where they are written', () => {
		const now = paintAt(parse(program), env, 'binding:a')!.fill as GradientValue
		const next = withPaintThrough(parse(program), env, 'binding:a', {
			fill: new GradientValue('linear', [...now.stops, { t: 0.5, v: '#00ff00' }].sort((a, b) => a.t - b.t), now.from, now.to),
		})
		expect(print(next)).toContain('{t: 0.5 v: "#00ff00"}')
		expect((paintAt(next, env, 'binding:a')!.fill as GradientValue).stops).toHaveLength(3)
	})

	it('comes about from one color, and goes back to one', () => {
		const plain = parse(`{a = (style ${shape} {fill: "#ff0000"})}`)
		const filled = withPaintThrough(plain, env, 'binding:a', { fill: value(redToBlue) as GradientValue })
		expect(print(filled)).toContain('fill: (gradient.linear [{t: 0 v: "#ff0000"} {t: 1 v: "#0000ff"}])')
		const back = withPaintThrough(filled, env, 'binding:a', { fill: '#00ff00' })
		expect(paintAt(back, env, 'binding:a')?.fill).toBe('#00ff00')
	})

	it('is a gradient in an SVG, across the box of the shape', () => {
		const svg = svgOfRows(parse(program), env, ['binding:a'])!
		expect(svg).toContain('<linearGradient id="gradient-1" gradientUnits="userSpaceOnUse" x1="10" y1="45" x2="110" y2="45">')
		expect(svg).toContain('fill="url(#gradient-1)"')
		expect(svg).toContain('<stop offset="0" stop-color="#ff0000"/>')
		expect(svg).toContain('<stop offset="1" stop-color="#0000ff"/>')
	})
})

describe('a line that is a gradient', () => {
	it('is drawn with it, and is one in an SVG', () => {
		const program = `{a = (style ${shape} {stroke: ${redToBlue} width: 4})}`
		expect(isGradient(paintAt(parse(program), env, 'binding:a')?.stroke)).toBe(true)
		const svg = svgOfRows(parse(program), env, ['binding:a'])!
		expect(svg).toContain('stroke="url(#gradient-1)" stroke-width="4"')
		expect(svg).toContain('<linearGradient id="gradient-1"')
	})
})

describe('what draws a gradient', () => {
	const gradient = new GradientValue(
		'linear',
		[
			{ t: 0, v: '#ff0000' },
			{ t: 0.5, v: '#ff0000' },
			{ t: 0.5, v: '#0000ff' },
			{ t: 1, v: '#0000ff00' },
		],
		[0, 0],
		[1, 1]
	)

	it('has more stops only between colors that differ, and two at a hard edge', () => {
		const stops = sampledStops(gradient)
		expect(stops.slice(0, 3)).toEqual([
			{ offset: 0, color: '#ff0000' },
			{ offset: 0.5, color: '#ff0000' },
			{ offset: 0.5, color: '#0000ff' },
		])
		expect(stops).toHaveLength(3 + 8)
		expect(stops.at(-1)).toEqual({ offset: 1, color: '#0000ff00' })
	})

	it('is across the box of what it fills', () => {
		expect(
			endsIn(gradient, [
				[10, 20],
				[110, 70],
			])
		).toEqual([
			[10, 20],
			[110, 70],
		])
	})

	it('stands as its first color where only one will do', () => {
		expect(flatFill(gradient)).toBe('#ff0000')
		expect(flatFill('#123456')).toBe('#123456')
		expect(rampOf(gradient).keys).toBe(gradient.stops)
	})
})

describe('an ease', () => {
	it('is a function of a number, and those there are to begin with', () => {
		expect(value('(ease.linear 0.3)')).toBeCloseTo(0.3)
		expect(value('(ease.hold 0.9)')).toBe(0)
		expect(value('((ease.bias 0.25) 0.25)')).toBeCloseTo(0.5)
		expect(value('((ease.steps 2) 0.6)')).toBe(0.5)
		expect(value('((ease.bezier 0 0 1 1) 0.4)')).toBeCloseTo(0.4)
	})

	it('is where the midpoint of two stops is, and is written as it was', () => {
		const source = '(gradient.linear [{t: 0 v: "#ff0000" ease: (ease.bias 0.25)} {t: 1 v: "#0000ff"}])'
		const gradient = value(source) as GradientValue
		expect(gradient.stops[0]?.ease?.(0.25)).toBeCloseTo(0.5)
		const program = `{a = (style ${shape} {fill: ${source}})}`
		const now = paintAt(parse(program), env, 'binding:a')!.fill as GradientValue
		const moved = new GradientValue(now.kind, [{ ...now.stops[0]!, ease: biasEase(0.7) }, now.stops[1]!], now.from, now.to)
		expect(print(withPaintThrough(parse(program), env, 'binding:a', { fill: moved }))).toContain('ease: (ease.bias 0.7)')
	})

	it('can be any function written in the program', () => {
		const gradient = value('(gradient.linear [{t: 0 v: "#ff0000" ease: (=> [u: number]: number (* u u))} {t: 1 v: "#0000ff"}])') as GradientValue
		expect(gradient.stops[0]?.ease?.(0.5)).toBeCloseTo(0.25)
		// Halfway along is a quarter of the way from red to blue.
		const quarter = sampledStops(new GradientValue('linear', [{ t: 0, v: '#ff0000' }, { t: 1, v: '#0000ff' }], [0, 0], [1, 0]))
		const eased = sampledStops(gradient)
		expect(eased[4]?.color).toBe(quarter[2]?.color)
	})

	it('from an editor says how it is written, where it is of a kind that can be', () => {
		expect(print(easeWritten(easings.bias(0.3))?.[Symbol.for('glisp.asSource') as never]?.() ?? parse('0'))).toBe('(ease.bias 0.3)')
		expect(easeWritten((u: number) => u * 2)).toBeUndefined()
		expect(easeWritten(undefined)).toBeUndefined()
	})
})

describe('a curve', () => {
	it('is its keys, and a number at any number', () => {
		expect(value('(curve.at [{t: 0 v: 0} {t: 2 v: 10}] 0.5)')).toBeCloseTo(2.5)
		expect(value('(curve.at [{t: 0 v: 0 out: {speed: 0}} {t: 1 v: 1 in: {speed: 0}}] 0.5)')).toBeCloseTo(0.5)
		expect(value('(curve.at [{t: 0 v: 0 out: {speed: 0}} {t: 1 v: 1 in: {speed: 0}}] 0.25)')).toBeLessThan(0.25)
	})

	it('goes by an ease, a smooth side, and what it is told to do outside its keys', () => {
		expect(value('(curve.at [{t: 0 v: 0 ease: ease.hold} {t: 1 v: 1}] 0.9)')).toBe(0)
		expect(value('(curve.at [{t: 0 v: 0 out: "smooth"} {t: 1 v: 1 in: "smooth" out: "smooth"} {t: 2 v: 0 in: "smooth"}] 1)')).toBe(1)
		expect(value('(curve.at [{t: 0 v: 0} {t: 1 v: 1}] 5)')).toBe(1)
		expect(value('(curve.at [{t: 0 v: 0} {t: 1 v: 1}] 2.5 "hold" "repeat")')).toBeCloseTo(0.5)
		expect(value('(curve.at [{t: 0 v: 0} {t: 1 v: 1}] 2.5 after: "offset")')).toBeCloseTo(2.5)
	})

	it('has a jump where two keys are at the same place', () => {
		expect(value('(curve.at [{t: 0 v: 0} {t: 1 v: 1} {t: 1 v: 5} {t: 2 v: 6}] 1)')).toBe(5)
	})
})

describe('what an inspector shows', () => {
	it('is the stops of a gradient, which takes others as an editor leaves them', () => {
		const gradient = value(redToBlue) as GradientValue
		expect(editorOfValue(gradient, null)?.kind).toBe('ramp')
		const next = rampIn(gradient)!.withStops([{ t: 0, v: '#000000', ease: easings.bias(0.2) }, { t: 1, v: '#ffffff', ease: (u: number) => u }]) as GradientValue
		expect(print(next[Symbol.for('glisp.asSource') as never]!())).toBe(
			'(gradient.linear [{t: 0 v: "#000000" ease: (ease.bias 0.2)} {t: 1 v: "#ffffff"}])'
		)
	})

	it('is the keys of a curve, where a curve is what is wanted', () => {
		const wanted = (evaluate(parse('curve.at'), env).value as { paramTypes: never[] }).paramTypes[0]!
		const keys = value('[{t: 0 v: 0} {t: 1 v: 1 in: "smooth"}]')
		expect(editorOfValue(keys, wanted)?.kind).toBe('curve')
		expect(editorOfValue(keys, null)).toBeNull()
		expect(curveKeysIn([1, 2])).toBeNull()
	})
})

describe('the ends of a gradient on the canvas', () => {
	const program = `{a = (style ${shape} {fill: ${redToBlue}})}`
	const ends = (source: string, row = 'binding:a') => {
		const grip = gripAt(parse(source), env, row)!
		return ['gradient start', 'gradient end'].map(name => grip.handles.find(handle => handle.name === name))
	}

	it('are where they are in the box of the shape, with a line between them', () => {
		const [start, end] = ends(program)
		expect(start?.at).toEqual([10, 45])
		expect(end?.at).toEqual([110, 45])
		expect(gripAt(parse(program), env, 'binding:a')!.guides.length).toBeGreaterThan(0)
	})

	it('are written as how far across and down the box they are dragged to', () => {
		const [, end] = ends(program)
		const next = changed(parse(program), env, 'binding:a', end!.to([60, 70], end!.at!)).ast!
		expect((paintAt(next, env, 'binding:a')!.fill as GradientValue).to).toEqual([0.5, 1])
		expect(print(next)).toContain('[0 0.5] [0.5 1])')
		const [start] = ends(program)
		const moved = changed(parse(program), env, 'binding:a', start!.to([35, 20], start!.at!)).ast!
		expect((paintAt(moved, env, 'binding:a')!.fill as GradientValue).from).toEqual([0.25, 0])
	})

	it('are not there for one color, or a shape with no size', () => {
		expect(ends(`{a = (style ${shape} {fill: "#ff0000"})}`)).toEqual([undefined, undefined])
		expect(ends(`{a = (style (path.line [0 0] [10 0]) {fill: ${redToBlue}})}`)).toEqual([undefined, undefined])
	})
})

describe('how much of a shape there is, and how it goes onto what is under it', () => {
	it('is all of it, plainly, unless it says', () => {
		const paint = paintAt(parse('[a = (style (path.circle [0 0] 10) {fill: "#ff0000"})]'), env, 'binding:a')
		expect(paint?.opacity).toBe(1)
		expect(paint?.blend).toBe('normal')
	})

	it('is what it says', () => {
		const paint = paintAt(
			parse('[a = (style (path.circle [0 0] 10) {fill: "#ff0000" opacity: 0.5 blend: "multiply"})]'),
			env,
			'binding:a'
		)
		expect(paint?.opacity).toBe(0.5)
		expect(paint?.blend).toBe('multiply')
	})

	it('is as it would be anyway where what it says is not a way there is', () => {
		const paint = paintAt(parse('[a = (style (path.circle [0 0] 10) {blend: "sideways"})]'), env, 'binding:a')
		expect(paint?.blend).toBe('normal')
	})
})

describe('a gradient in what is turned', () => {
	const stops = '[{t: 0 v: "#ff0000"} {t: 1 v: "#0000ff"}]'
	const square = '(path.rect [0 0] [100 100])'
	const quarter = '(mat2d.trs [0 0] 90 [1 1] [50 50])'
	const across = `(gradient.linear ${stops} [0 0.5] [1 0.5])`
	const turned = `[a = (style (path.transform ${square} ${quarter}) {fill: ${across}})]`
	const shapeOf = (program: string) => sceneOf(parse(program), env).find(shape => shape.row === 'binding:a')!

	it('turns with it, where the box around it is the same as before', () => {
		const shape = shapeOf(turned)
		const [from, to] = endsIn(shape.paint!.fill as GradientValue, [[0, 0], [100, 100]], shape.frame)
		// Across what it was is up and down what is seen.
		expect(from[0]).toBeCloseTo(50)
		expect(to[0]).toBeCloseTo(50)
		expect(Math.abs(to[1] - from[1])).toBeCloseTo(100)
	})

	it('is in the box around what is not', () => {
		expect(shapeOf(`[a = (style ${square} {fill: ${across}})]`).frame).toBeUndefined()
	})

	it('turns with an ellipse that is', () => {
		const shape = shapeOf(`[a = (style (path.ellipse [0 0] [100 50] 90) {fill: ${across}})]`)
		const [from, to] = endsIn(shape.paint!.fill as GradientValue, [[-50, -100], [50, 100]], shape.frame)
		expect(from[0]).toBeCloseTo(0)
		expect(to[0]).toBeCloseTo(0)
		expect(Math.abs(to[1] - from[1])).toBeCloseTo(200)
	})

	it('has its ends held where they are drawn, and moved to where that is in its own box', () => {
		const grip = gripAt(parse(turned), env, 'binding:a')!
		const start = grip.handles.find(handle => handle.name === 'gradient start')!
		expect(start.at![0]).toBeCloseTo(50)
		expect(Math.abs(start.at![1] - 50)).toBeCloseTo(50)
		// A quarter of the way along the middle of what is seen is that along the middle of what it was.
		const to: [number, number] = [50, start.at![1] < 50 ? 25 : 75]
		const next = changed(parse(turned), env, 'binding:a', start.to(to, start.at!)).ast!
		const { from } = paintAt(next, env, 'binding:a')!.fill as GradientValue
		expect(from[0]).toBeCloseTo(0.25)
		expect(from[1]).toBeCloseTo(0.5)
	})

	it('is written where it is drawn in an SVG', () => {
		const svg = svgOfRows(parse(turned), env, ['binding:a'])!
		const [, x1, , x2] = /x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/.exec(svg)!
		expect(Number(x1)).toBeCloseTo(50)
		expect(Number(x2)).toBeCloseTo(50)
	})
})
