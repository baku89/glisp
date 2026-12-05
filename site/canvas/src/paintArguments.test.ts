import { buildPrelude, type Env, print } from '@glisp/lang'
import { parse } from './program.testing'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { paintArgument, paintExtracted, paintMarked, paintPlace, paintReferringTo, paintSaid, paintSource, paintWholeExtracted, paintWritten, withPaintCopied, withPaintReferred, withPaintsSwapped, withPaintThrough } from './paintArguments'
import { paintAt } from './scene'

const env: Env = withGraphics(buildPrelude())
const shape = '(path.rect [0 0] [1 1])'

describe('paintArgument', () => {
	const at = (body: string, key: 'fill' | 'stroke') => paintArgument(parse(`{a = ${body}}`), env, 'binding:a', key)

	it('is what it is said by, by name or by place', () => {
		expect(at(`(style ${shape} paint: {fill: "#ff0000"})`, 'fill')).toBe('binding:a/kw:paint/field:fill')
		expect(at(`(style ${shape} {fill: "#ff0000"})`, 'fill')).toBe('binding:a/arg1/field:fill')
	})

	it('is nothing where it is not said, or there is no style', () => {
		expect(at(`(style ${shape} {fill: "#ff0000"})`, 'stroke')).toBeNull()
		expect(at(shape, 'fill')).toBeNull()
	})
})

describe('paintReferringTo', () => {
	const program = `{a = (style ${shape} {fill: "#ff0000" width: 3}) b = (style ${shape} {fill: "#00ff00"}) c = ${shape}}`
	const refer = (row: string, key: 'fill' | 'stroke' | 'width', target: string) => {
		const next = paintReferringTo(parse(program), env, row, key, target)
		return next === null ? null : next
	}

	it('replaces what it says', () => {
		const next = refer('binding:b', 'fill', 'binding:a/arg1/field:fill')!
		expect(print(next)).toContain('{fill: /a/paint:/fill:}')
		expect(paintAt(next, env, 'binding:b')?.fill).toBe('#ff0000')
	})

	it('says what it did not, and keeps the rest', () => {
		const next = refer('binding:b', 'width', 'binding:a/arg1/field:width')!
		expect(print(next)).toContain('{fill: "#00ff00" width: /a/paint:/width:}')
		expect(paintAt(next, env, 'binding:b')?.width).toBe(3)
	})

	it('has a style come about, if there is none yet', () => {
		const next = refer('binding:c', 'stroke', 'binding:a/arg1/field:fill')!
		expect(paintAt(next, env, 'binding:c')?.stroke).toBe('#ff0000')
	})

	it('does not refer to itself', () => {
		expect(refer('binding:a', 'fill', 'binding:a/arg1/field:fill')).toBeNull()
	})
})

describe('paintSource', () => {
	const source = (body: string, key: 'fill' | 'width') => paintSource(parse(`{b = 1 a = ${body}}`), env, 'binding:a', key)

	it('is only that argument, and not what it is of', () => {
		expect(source(`(style ${shape} {fill: "#ff0000"})`, 'fill')).toBe('"#ff0000"')
		expect(source(`(style ${shape} {fill: "#ff0000" width: (+ 1 2)})`, 'width')).toBe('(+ 1 2)')
	})

	it('is what it comes to, where it is not said', () => {
		expect(source(`(style ${shape} {fill: "#ff0000"})`, 'width')).toBe('1')
	})
})

describe('paintWritten', () => {
	it('is what was written, said before or not', () => {
		const root = parse(`{a = (style ${shape} {fill: "#ff0000"})}`)
		expect(print(paintWritten(root, env, 'binding:a', 'fill', parse('"#0000ff"'))!)).toContain('fill: "#0000ff"')
		expect(print(paintWritten(root, env, 'binding:a', 'width', parse('(+ 1 2)'))!)).toContain('width: (+ 1 2)')
	})
})

describe('paintPlace', () => {
	const root = parse(`[brand = ^color "#a17ec0" k = 3 a = (style ${shape} {stroke: "#000000"})]`)

	it('is where it is said, in the program as it is', () => {
		const place = paintPlace(root, env, 'binding:a', 'stroke')!
		expect(place.said).toBe(true)
		expect(place.program).toBe(root)
		expect(place.at).toBe(paintArgument(root, env, 'binding:a', 'stroke'))
	})

	it('is said first, as what it is, where it is not, for there to be somewhere to put something', () => {
		const place = paintPlace(root, env, 'binding:a', 'fill')!
		expect(place.said).toBe(false)
		expect(print(place.program)).toContain('fill: "none"')
		expect(paintAt(place.program, env, 'binding:a')).toEqual(paintAt(root, env, 'binding:a'))
	})

	it('is where what can be seen from there can go, as a color that is named can be a line or a fill', async () => {
		const { fillersAt, withFilled } = await import('./quickAdd')
		for (const key of ['stroke', 'fill'] as const) {
			const { program, at } = paintPlace(root, env, 'binding:a', key)!
			const fillers = fillersAt(program as never, env, at)
			expect(fillers[0]).toMatchObject({ name: 'brand', group: 'Values', value: true })
			expect(fillers.map(({ name }) => name)).not.toContain('k')
			expect(print(withFilled(program as never, env, at, fillers[0]!, [0, 0])!)).toContain(`${key}: brand`)
		}
	})
})

describe('withPaintThrough', () => {
	const referring = `{a = (style ${shape} {fill: "#ff0000" width: 3}) b = (style ${shape} {fill: /a/paint:/fill: width: /a/paint:/width:})}`

	it('has what it refers to come to it, and goes on referring', () => {
		const next = print(withPaintThrough(parse(referring), env, 'binding:b', { fill: '#0000ff', width: 9 }))
		expect(next).toContain('a = (style (path.rect [0 0] [1 1]) {fill: "#0000ff" width: 9})')
		expect(next).toContain('fill: /a/paint:/fill: width: /a/paint:/width:')
	})

	it('writes what is only a value, or not said at all', () => {
		const next = print(withPaintThrough(parse(referring), env, 'binding:a', { fill: '#0000ff', cap: 'round' }))
		expect(next).toContain('a = (style (path.rect [0 0] [1 1]) {fill: "#0000ff" width: 3 cap: "round"})')
	})
})

describe('withPaintsSwapped', () => {
	const swapped = (body: string, rows = ['binding:a']) => {
		const next = withPaintsSwapped(parse(`{${body}}`), env, rows)
		return (row = 'binding:a') => paintAt(next, env, row)
	}

	it('gives each the color of the other', () => {
		const paint = swapped(`a = (style ${shape} {fill: "#ff0000" stroke: "#0000ff"})`)()
		expect(paint?.fill).toBe('#0000ff')
		expect(paint?.stroke).toBe('#ff0000')
	})

	it('takes none along, keeping what else it says of a line', () => {
		const paint = swapped(`a = (style ${shape} {fill: "#ff0000" width: 3 cap: "round"})`)()
		expect(paint?.fill).toBe('none')
		expect(paint?.stroke).toBe('#ff0000')
		expect(paint?.width).toBe(3)
		expect(paint?.cap).toBe('round')
		const back = swapped(`a = (style ${shape} {stroke: "#ff0000" width: 3})`)()
		expect(back?.fill).toBe('#ff0000')
		expect(back?.stroke).toBe('none')
		expect(back?.width).toBe(3)
	})

	it('gives a line that had no width one to be seen by', () => {
		expect(swapped(`a = (style ${shape} {fill: "#ff0000" width: 0})`)()?.width).toBe(1)
	})

	it('does each of several by itself, and one only once', () => {
		const program = `a = (style ${shape} {fill: "#ff0000"}) b = (style ${shape} {stroke: "#00ff00"})`
		const paint = swapped(program, ['binding:a', 'binding:b', 'binding:a'])
		expect(paint('binding:a')?.stroke).toBe('#ff0000')
		expect(paint('binding:b')?.fill).toBe('#00ff00')
	})

	it('leaves what has neither as it is', () => {
		const root = parse(`{a = (style ${shape} {fill: "none" width: 3})}`)
		expect(withPaintsSwapped(root, env, ['binding:a'])).toBe(root)
	})
})

describe('a paint that is a value of its own', () => {
	const shared = `{ink = {stroke: "#000000" width: 2} a = (style ${shape} ink) b = (style ${shape} ink)}`
	const through = (program: string, part: Parameters<typeof withPaintThrough>[3]) =>
		print(withPaintThrough(parse(program), env, 'binding:b', part))

	it('is how each that refers to it is drawn', () => {
		expect(paintAt(parse(shared), env, 'binding:a')).toMatchObject({ stroke: '#000000', width: 2, fill: 'none' })
	})

	it('changes for all that refer to it, where it says what is changed', () => {
		const next = through(shared, { width: 5 })
		expect(next).toContain('ink = {stroke: "#000000" width: 5}')
		expect(next).toContain(`b = (style ${shape} ink)`)
	})

	it('is said over by the one that changes what it does not say', () => {
		const next = through(shared, { fill: '#ff0000' })
		expect(next).toContain('ink = {stroke: "#000000" width: 2}')
		expect(next).toContain(`b = (style ${shape} {...ink fill: "#ff0000"})`)
		expect(next).toContain(`a = (style ${shape} ink)`)
	})

	it('goes on being spread in, with what is said over it changing there and the rest in it', () => {
		const over = `{ink = {stroke: "#000000" width: 2} b = (style ${shape} {...ink fill: "#ff0000"})}`
		expect(through(over, { fill: '#0000ff' })).toContain(`b = (style ${shape} {...ink fill: "#0000ff"})`)
		const next = through(over, { width: 5 })
		expect(next).toContain('ink = {stroke: "#000000" width: 5}')
		expect(next).toContain(`b = (style ${shape} {...ink fill: "#ff0000"})`)
	})

	it('holds for the rest of it, where a part of it is not what it should be', () => {
		const root = parse(`{b = (style ${shape} {fill: "#ff0000" width: "wide"})}`)
		expect(paintAt(root, env, 'binding:b')).toMatchObject({ fill: '#ff0000', width: 1 })
	})
})

describe('a style taken from another, as an eyedropper does', () => {
	const program = `{ink = {stroke: "#000000" width: 2} a = (style ${shape} {fill: "#ff0000" width: 3}) b = (style ${shape} ink) c = ${shape}}`
	const paintOf = (row: string) => paintAt(parse(program), env, row)!

	it('is a copy of all of it, which takes nothing from elsewhere any more', () => {
		const next = print(withPaintCopied(parse(program), env, 'binding:b', paintOf('binding:a')))
		expect(next).toContain(`b = (style ${shape} {fill: "#ff0000" width: 3})`)
		expect(next).toContain('ink = {stroke: "#000000" width: 2}')
	})

	it('gives a style to what had none, and takes it from what is given none', () => {
		expect(print(withPaintCopied(parse(program), env, 'binding:c', paintOf('binding:a')))).toContain(`c = (style ${shape} {fill: "#ff0000" width: 3})`)
		expect(print(withPaintCopied(parse(program), env, 'binding:a', paintOf('binding:c')))).toContain(`a = ${shape}`)
	})

	it('refers to where it is said, to go on being drawn alike', () => {
		const next = withPaintReferred(parse(program), env, 'binding:c', 'binding:a')!
		expect(print(next)).toContain(`c = (style ${shape} /a/paint:)`)
		expect(paintAt(next, env, 'binding:c')).toEqual(paintOf('binding:a'))
		const changed = withPaintThrough(next, env, 'binding:c', { width: 7 })
		expect(paintAt(changed, env, 'binding:a')?.width).toBe(7)
	})

	it('refers by the name it is said by, where there is one', () => {
		expect(print(withPaintReferred(parse(program), env, 'binding:a', 'binding:b')!)).toContain(`a = (style ${shape} ink)`)
	})

	it('does not refer to what has no style, or to itself', () => {
		expect(withPaintReferred(parse(program), env, 'binding:a', 'binding:c')).toBeNull()
		expect(withPaintReferred(parse(program), env, 'binding:a', 'binding:a')).toBeNull()
	})
})

describe('paintExtracted', () => {
	const extract = (program: string, rows: string[], key: 'fill' | 'width') => {
		const result = paintExtracted(parse(program), env, rows, key)
		return result && print(result.ast)
	}

	it('gives what one says a name ahead of it, which it then refers to', () => {
		const next = extract(`{a = (style ${shape} {fill: "#ff0000" width: 3})}`, ['binding:a'], 'width')!
		// As the width of a line, which it is no longer in a style to be taken for.
		expect(next).toContain('[width = ^StrokeWidth 3 ')
		expect(next).toContain('{fill: "#ff0000" width: width}')
	})

	it('is one name for all that say the same', () => {
		const next = extract(
			`{a = (style ${shape} {fill: "#ff0000"}) b = (style ${shape} {fill: "#ff0000"})}`,
			['binding:a', 'binding:b'],
			'fill'
		)!
		expect(next.match(/"#ff0000"/g)).toHaveLength(1)
		expect(next.match(/fill: fill/g)).toHaveLength(2)
		// As the color it was, which nothing around it says of it any more.
		expect(next).toContain('fill = ^color "#ff0000"')
	})

	it('is a color, of a line as of a fill', () => {
		const result = paintExtracted(parse(`{a = (style ${shape} {stroke: "#00ff00"})}`), env, ['binding:a'], 'stroke')!
		expect(print(result.ast)).toContain('stroke = ^color "#00ff00"')
	})

	it('is nothing where it is not said, they differ, or it is a name already', () => {
		expect(extract(`{a = (style ${shape} {fill: "#ff0000"})}`, ['binding:a'], 'width')).toBeNull()
		expect(
			extract(`{a = (style ${shape} {fill: "#ff0000"}) b = (style ${shape} {fill: "#00ff00"})}`, ['binding:a', 'binding:b'], 'fill')
		).toBeNull()
		expect(extract(`{c = "#ff0000" a = (style ${shape} {fill: c})}`, ['binding:a'], 'fill')).toBeNull()
	})
})

describe('paintWholeExtracted', () => {
	const extract = (program: string, rows: string[]) => {
		const result = paintWholeExtracted(parse(program), env, rows)
		return result && print(result.ast)
	}

	it('gives all a style says a name ahead of it, which it then refers to', () => {
		const result = paintWholeExtracted(parse(`{a = (style ${shape} {fill: "#ff0000" width: 3})}`), env, ['binding:a'])!
		const next = print(result.ast)
		expect(next).toContain(`[${result.name} = ^Paint {fill: "#ff0000" width: 3} `)
		expect(next).toContain(`(style ${shape} ${result.name})`)
		expect(paintAt(result.ast, env, 'binding:a')).toMatchObject({ fill: '#ff0000', width: 3 })
	})

	it('is one name for all that are drawn the same', () => {
		const next = extract(
			`{a = (style ${shape} {fill: "#ff0000"}) b = (style ${shape} paint: {fill: "#ff0000"})}`,
			['binding:a', 'binding:b']
		)!
		expect(next.match(/"#ff0000"/g)).toHaveLength(1)
	})

	it('is nothing where there is no style, they differ, or it is a name already', () => {
		expect(extract(`{a = ${shape}}`, ['binding:a'])).toBeNull()
		expect(
			extract(`{a = (style ${shape} {fill: "#ff0000"}) b = (style ${shape} {fill: "#00ff00"})}`, ['binding:a', 'binding:b'])
		).toBeNull()
		expect(extract(`{p = {fill: "#ff0000"} a = (style ${shape} p)}`, ['binding:a'])).toBeNull()
	})
})

describe('what a style says, locked, hidden or worked out', () => {
	const root = parse('[w = 4 c = (style (path.circle [0 0] 10) {fill: "#ff0000" width: (* w 2)})]')

	it('is told of each, as the end of its row shows', () => {
		expect(paintSaid(root, env, 'binding:c', 'fill')).toEqual({ pinned: false, hidden: false, kind: null })
		expect(paintSaid(root, env, 'binding:c', 'width').kind).not.toBeNull()
		expect(paintSaid(root, env, 'binding:c', 'stroke')).toEqual({ pinned: false, hidden: false, kind: null })
	})

	it('is locked and unlocked where it is said', () => {
		const locked = paintMarked(root, env, 'binding:c', 'fill', 'pin')!
		expect(print(locked)).toContain('{fill: @"#ff0000" width: (* w 2)}')
		expect(paintSaid(locked, env, 'binding:c', 'fill').pinned).toBe(true)
		expect(print(paintMarked(locked, env, 'binding:c', 'fill', 'pin')!)).toContain('{fill: "#ff0000" width: (* w 2)}')
	})

	it('is hidden, which is as if it were not said, and shown again', () => {
		const hidden = paintMarked(root, env, 'binding:c', 'fill', 'hide')!
		expect(paintSaid(hidden, env, 'binding:c', 'fill').hidden).toBe(true)
		expect(paintAt(hidden, env, 'binding:c')!.fill).toBe('none')
		expect(paintAt(paintMarked(hidden, env, 'binding:c', 'fill', 'hide')!, env, 'binding:c')!.fill).toBe('#ff0000')
	})

	it('says what it does not say yet, to lock it as it is', () => {
		const locked = paintMarked(root, env, 'binding:c', 'cap', 'pin')!
		expect(paintSaid(locked, env, 'binding:c', 'cap').pinned).toBe(true)
		expect(paintAt(locked, env, 'binding:c')!.cap).toBe(paintAt(root, env, 'binding:c')!.cap)
	})
})
