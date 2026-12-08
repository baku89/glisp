import { readFileSync } from 'node:fs'

import { buildPrelude, check, evaluate, type LetAST, parse, print, Runtime, toAst } from '@glisp/lang'
import { bounds } from 'pave/path/metrics'
import { beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_FONT, forgetFont, provideFont } from './fonts'
import { isText, type TextValue, withGraphics } from './graphics'
import { reach } from '@glisp/tweeq/rowsClipboard'
import { iconOf } from '@glisp/tweeq/icons'
import { memberChoicesOf, memberOf, rowsWithAbsent, summaryOf, viewOf } from '@glisp/tweeq/structure'
import { changed, gripAt, kerningAfterTyping, kerningCopied, kerningPasted, markOfShape, nameFromText, sceneOf, typedAs, typedBetween, typedInto, withTextExpanded, withTextTyped } from './scene'

const env = withGraphics(buildPrelude())
const NOTO = readFileSync(
	new URL('../../../dev_modules/typography/test/fonts/NotoSansJP-Regular.subset.otf', import.meta.url)
)
const value = (source: string): TextValue => evaluate(parse(source), env).value as TextValue

describe('path.text', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('is a path of the outlines, from its origin on the baseline', () => {
		const text = value('(path.text [100 200] "文字" {size: 50})')
		expect(isText(text)).toBe(true)
		const [[left, top], [right, bottom]] = bounds(text.path)
		expect(left).toBeGreaterThanOrEqual(100)
		expect(right).toBeLessThanOrEqual(200)
		expect(top).toBeGreaterThan(140)
		expect(bottom).toBeLessThan(215)
	})

	it('is still the text it was set from', () => {
		const text = value('(path.text [0 0] "Glisp" {size: 48})')
		expect(text.text).toBe('Glisp')
		expect(text.glyphs?.glyphs.map(g => g.index)).toEqual([0, 1, 2, 3, 4])
		expect(print(toAst(text, null))).toBe(`(path.text [0 0] "Glisp" {size: 48 font: "${DEFAULT_FONT}"})`)
	})

	it('goes where a path is wanted', () => {
		const { value: around, diagnostics } = evaluate(parse('(path.bounds (path.offset (path.text [0 0] "A" {size: 100}) 1))'), env)
		expect(diagnostics).toEqual([])
		expect((around as { size: number[] }).size[0]).toBeGreaterThan(30)
	})

	it('has bounds that are around its lines, however much of them its letters fill', () => {
		const boundsOf = (source: string) => evaluate(parse(`(path.bounds ${source})`), env).value as { origin: number[]; size: number[] }
		const { glyphs } = value('(path.text [100 200] "文字" {size: 50})')
		const { ascent, descent, lineHeight } = glyphs!
		expect(boundsOf('(path.text [100 200] "文字" {size: 50})')).toEqual({ origin: [100, 200 - ascent], size: [100, ascent + descent] })
		// As tall for a full stop as for anything, and as wide as its longest line.
		expect(boundsOf('(path.text [100 200] "。" {size: 50})').size).toEqual([50, ascent + descent])
		expect(boundsOf('(path.text [100 200] "文\\n字組版" {size: 50})')).toEqual({
			origin: [100, 200 - ascent],
			size: [150, lineHeight + ascent + descent],
		})
		// Once it is only a path, its bounds are those of what is drawn.
		expect(boundsOf('(path.offset (path.text [100 200] "。" {size: 50}) 0.01)').size[1]).toBeLessThan(20)
	})

	it('spaces its characters', () => {
		const width = (source: string) => value(source).glyphs!.width
		expect(width('(path.text [0 0] "abc" {size: 48 letterSpacing: 10})')).toBeCloseTo(width('(path.text [0 0] "abc" {size: 48})') + 30)
	})
})

describe('a font that is yet to come', () => {
	it('leaves nothing to draw, says what it awaits, and is set once it is here, with no edit', () => {
		forgetFont(DEFAULT_FONT)
		const runtime = new Runtime(env)
		runtime.setRoot(parse('{t = (path.text [0 0] "A" {size: 100}) (path.bounds t)}'))

		const before = runtime.evaluate()
		expect(before.diagnostics.map(d => d.awaiting)).toContain(`font:${DEFAULT_FONT}`)
		expect((before.value as { size: number[] }).size).toEqual([0, 0])

		provideFont(DEFAULT_FONT, NOTO)
		const after = runtime.evaluate()
		expect(after.diagnostics).toEqual([])
		expect((after.value as { size: number[] }).size[0]).toBeGreaterThan(30)
	})

	it('is set in the font that comes with the app meanwhile', () => {
		provideFont(DEFAULT_FONT, NOTO)
		const { value: text, diagnostics } = evaluate(parse('(path.text [0 0] "A" {size: 100 font: "No Such Font"})'), env)
		expect(diagnostics.map(d => d.awaiting)).toEqual(['font:No Such Font'])
		expect((text as TextValue).glyphs).not.toBeNull()
	})
})

describe('what text is taken hold of by', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	const SOURCE = '{c = (path.text [100 200] "文字" {size: 50})}'
	const pulled = (source: string, name: string, to: [number, number]): string => {
		const root = parse(source)
		const handle = gripAt(root, env, 'binding:c')!.handles.find(h => h.name === name)!
		return print(changed(root, env, 'binding:c', handle.to(to, handle.at!, {})).ast!)
	}
	const at = (name: string): readonly number[] =>
		gripAt(parse(SOURCE), env, 'binding:c')!.handles.find(h => h.name === name)!.at!

	it('is moved by where it starts', () => {
		expect(pulled(SOURCE, 'origin', [110, 220])).toBe('{c = (path.text [110 220] "文字" {size: 50})}')
	})

	it('is sized by how far up its capitals reach', () => {
		const [x, y] = at('size')
		expect(x).toBe(100)
		// Twice as far above the baseline is twice the size.
		expect(pulled(SOURCE, 'size', [x!, 200 - (200 - y!) * 2])).toBe('{c = (path.text [100 200] "文字" {size: 100})}')
	})

	it('is spaced from the end of its line, by as much for each character', () => {
		const [x, y] = at('letter spacing')
		expect([x, y]).toEqual([200, 200])
		expect(pulled(SOURCE, 'letter spacing', [220, 200])).toBe('{c = (path.text [100 200] "文字" {size: 50 letterSpacing: 10})}')
	})

	describe('scaled by the box around it', () => {
		const scaled = (source: string, by = 2, about: [number, number] = [0, 0]): string => {
			const root = parse(source)
			return print(changed(root, env, 'binding:c', gripAt(root, env, 'binding:c')!.box!.scaled(by, by, about)).ast!)
		}
		const boundsOfC = (source: string) => bounds((evaluate(parse(source), env).value as TextValue).path)

		it('is as much larger, from where the box is held, with the rest of its style as it was', () => {
			expect(scaled('{c = (path.text [100 200] "文字" {size: 50 align: "center"})}')).toBe(
				'{c = (path.text [200 400] "文字" {size: 100 align: "center"})}'
			)
			const [[l, t], [r, b]] = boundsOfC(SOURCE)
			const [[sl, st], [sr, sb]] = boundsOfC(scaled(SOURCE, 2, [10, 20]))
			for (const [is, was] of [[sl, 10 + (l - 10) * 2], [st, 20 + (t - 20) * 2], [sr, 10 + (r - 10) * 2], [sb, 20 + (b - 20) * 2]]) {
				expect(is).toBeCloseTo(was!)
			}
		})

		it('has what is added between its characters go by as much, if there is any', () => {
			expect(scaled('{c = (path.text [0 0] "文字" {size: 50 letterSpacing: 10})}')).toBe(
				'{c = (path.text [0 0] "文字" {size: 100 letterSpacing: 20})}'
			)
		})

		it('says the size of what said none, which is what it was by then', () => {
			expect(scaled('{c = (path.text [0 0] "文字")}')).toBe('{c = (path.text [0 0] "文字" {size: 96})}')
			expect(scaled('{c = (path.text [0 0] "文字" {font: "Noto Sans JP"})}', 0.5)).toBe(
				'{c = (path.text [0 0] "文字" {font: "Noto Sans JP" size: 24})}'
			)
		})

		it('scales a box of text with the box it is set in', () => {
			expect(scaled('{c = (path.textBox (path.rect [0 0] [100 200]) "東京の文字組版" {size: 24})}')).toBe(
				'{c = (path.textBox (path.rect [0 0] [200 400]) "東京の文字組版" {size: 48})}'
			)
			expect(scaled('{c = (path.textBox (path.rect [0 0] [100 200]) "東京の文字組版")}')).toBe(
				'{c = (path.textBox (path.rect [0 0] [200 400]) "東京の文字組版" {size: 48})}'
			)
		})
	})

	it('has its baseline and the heights of its letters to snap to', () => {
		const { snaps } = gripAt(parse(SOURCE), env, 'binding:c')!
		expect(snaps?.lines?.map(line => line.name)).toEqual(['baseline', 'x-height', 'cap height', 'ascender', 'descender'])
		expect(snaps?.points?.map(point => point.at)).toEqual([[100, 200], [200, 200]])
	})
})

describe('typing into text', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('says what it says, and how to have it say something else, through its style too', () => {
		const root = parse('{c = (style (path.text [100 200] "文字" {size: 50}) {fill: "#000000"})}')
		const { text } = gripAt(root, env, 'binding:c')!
		expect(text?.value).toBe('文字')
		expect(text?.origin).toEqual([100, 200])
		expect(print(changed(root, env, 'binding:c', text!.set('組版')).ast!)).toBe(
			'{c = (style (path.text [100 200] "組版" {size: 50}) {fill: "#000000"})}'
		)
	})

	it('is added as a layer, filled, where it was begun', () => {
		const { ast, name } = typedAs(parse('[]') as LetAST, [10, 20], 'あ "い"', '#ff0000')
		expect(name).toBe('text1')
		expect(print(ast)).toContain('text1 = (style (path.text [10 20] "あ \\"い\\"") {fill: "#ff0000"})')
		const { text } = gripAt(ast, env, 'binding:text1')!
		expect(text?.value).toBe('あ "い"')
	})
})

describe('kerning that is copied with its characters', () => {
	it('is what is between them, by where each is among them', () => {
		// Of "abcdef" kerned before b, c and e, copying "cde" takes what is before d and e: not what is before c.
		const kerning = new Map([[1, 10], [2, 20], [4, -30]])
		expect(kerningCopied(kerning, 2, 5)).toEqual([[2, -30]])
		expect(kerningCopied(kerning, 0, 6)).toEqual([[1, 10], [2, 20], [4, -30]])
	})

	it('goes where they are pasted, among what was there', () => {
		// "xy", kerned before y, with "cde" put in between: what was after x still is, and e is kerned as it was.
		const moved = kerningAfterTyping(new Map([[1, 5]]), 1, 0, 3)
		expect([...kerningPasted(moved, 1, [[2, -30]])].sort(([a], [b]) => a - b)).toEqual([[1, 5], [3, -30]])
	})
})

describe('typing onto a path', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('has the path be the outline of a box of text, as it was written, and no longer painted', () => {
		const root = parse('[a = (style (path.rect [0 0] [200 100]) {fill: "#ffffff" stroke: "#000000"})]')
		const next = typedInto(root, env, 'binding:a', 'あ', '#ff0000', '{size: 30 align: "center"}')!
		expect(print(next)).toBe(
			'[a = (style (path.textBox (path.rect [0 0] [200 100]) "あ" {size: 30 align: "center"}) {fill: "#ff0000"})]'
		)
		const { text } = gripAt(next, env, 'binding:a')!
		expect(text?.value).toBe('あ')
		expect(print(changed(next, env, 'binding:a', text!.set('あい')).ast!)).toContain('"あい"')
	})

	it('takes a path that is not painted, and one that is only referred to', () => {
		const root = parse('[a = (path.circle [0 0] 50) b = a]')
		expect(print(typedInto(root, env, 'binding:a', 'A', '#000', '{}')!)).toContain(
			'a = (style (path.textBox (path.circle [0 0] 50) "A") {fill: "#000"})'
		)
		expect(print(typedInto(root, env, 'binding:b', 'A', '#000')!)).toContain(
			'b = (style (path.textBox a "A") {fill: "#000"})'
		)
	})

	it('is not for a line that does not close, or for text', () => {
		const root = parse('[a = (path.line [0 0] [10 0]) t = (path.text [0 0] "A")]')
		expect(typedInto(root, env, 'binding:a', 'A', '#000')).toBeNull()
		expect(typedInto(root, env, 'binding:t', 'A', '#000')).toBeNull()
	})

	it('sets text begun anywhere else as the tool says', () => {
		const { ast } = typedAs(parse('[]') as LetAST, [10, 20], 'A', '#000', '{size: 30 font: "Noto Sans JP"}')
		expect(print(ast)).toContain('(path.text [10 20] "A" {size: 30 font: "Noto Sans JP"})')
	})
})

describe('path.textBox', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	const linesOf = (source: string) => {
		const text = value(source)
		return text.glyphs!.lines.map(({ from, to }) => text.text.slice(from, to))
	}

	it('breaks its lines to stay inside a rect', () => {
		expect(linesOf('(path.textBox (path.rect [0 0] [100 200]) "東京の文字組版" {size: 24})')).toEqual(['東京の文', '字組版'])
	})

	it('is set from the top of the outline, inside it', () => {
		const text = value('(path.textBox (path.rect [300 400] [100 200]) "東京の文字組版" {size: 24})')
		const [[left, top], [right, bottom]] = bounds(text.path)
		expect(left).toBeGreaterThanOrEqual(300)
		expect(right).toBeLessThanOrEqual(400)
		expect(top).toBeGreaterThanOrEqual(400)
		expect(bottom).toBeLessThan(470)
	})

	it('takes a rect itself for its outline, as a path does', () => {
		expect(linesOf('(path.textBox (rect [0 0] [100 200]) "東京の文字組版" {size: 24})')).toEqual(['東京の文', '字組版'])
	})

	it('has shorter lines where a circle is narrower', () => {
		const text = value('(path.textBox (path.circle [100 100] 100) "文字文字文字文字文字文字文字文字文字文字文字文字" {size: 24})')
		const widths = text.glyphs!.lines.map(line => line.to - line.from)
		expect(widths.length).toBeGreaterThan(2)
		expect(widths[0]!).toBeLessThan(widths[1]!)
		// Every glyph is within the circle, a little short of its edge.
		for (const { position: [x, y] } of text.glyphs!.glyphs) {
			expect(Math.hypot(x - 100, y + text.origin[1] - 100)).toBeLessThan(101)
		}
	})

	it('leaves out what there is no room for', () => {
		const text = value('(path.textBox (path.rect [0 0] [100 40]) "東京の文字組版" {size: 24})')
		expect(text.glyphs!.lines).toHaveLength(1)
		expect(text.glyphs!.overflow).toBe(4)
	})

	it('is typed into as text is, and shows its outline to be taken by', () => {
		const root = parse('{c = (path.textBox (path.rect [0 0] [100 200]) "文字" {size: 24})}')
		const grip = gripAt(root, env, 'binding:c')!
		expect(grip.text?.value).toBe('文字')
		expect(grip.sources).toHaveLength(1)
		expect(print(changed(root, env, 'binding:c', grip.text!.set('組版')).ast!)).toBe(
			'{c = (path.textBox (path.rect [0 0] [100 200]) "組版" {size: 24})}'
		)
		expect(grip.handles.length).toBeGreaterThan(0)
	})

	it('goes back to being written as it was', () => {
		const text = value('(path.textBox (path.rect [0 0] [100 200]) "文字" {size: 24})')
		expect(print(toAst(text, null))).toContain('path.textBox')
	})
})

describe('what marks text as selected', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	const shapeOf = (source: string) => sceneOf(parse(`[c = ${source}]`), env)[0]!

	it('is the baseline of each of its lines, and not the outline of every letter', () => {
		const shape = shapeOf('(style (path.text [100 200] "文字\\n組版文字" {size: 50}) {fill: "#000000"})')
		const mark = markOfShape(shape) as { curves: { vertices: { point: number[] }[] }[] }
		expect(mark.curves.map(curve => curve.vertices.map(v => v.point))).toEqual([
			[[100, 200], [200, 200]],
			[[100, 200 + value('(path.text [0 0] "文" {size: 50})').glyphs!.lineHeight], [300, 200 + value('(path.text [0 0] "文" {size: 50})').glyphs!.lineHeight]],
		])
		// What is drawn of it is still all of it.
		expect((shape.value as { curves: unknown[] }).curves.length).toBeGreaterThan(4)
	})

	it('is all of its line for anything else, as for what comes of text', () => {
		const rect = shapeOf('(path.rect [0 0] [10 10])')
		expect(markOfShape(rect)).toBe(rect.value)
		const offset = shapeOf('(path.offset (path.text [0 0] "文" {size: 50}) 1)')
		expect(markOfShape(offset)).toBe(offset.value)
	})
})

describe('text expanded to its outlines', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('is the same shape as a path, and text no more, with its style kept', () => {
		const root = parse('[c = (style (path.text [100 200] "文" {size: 50}) {fill: "#ff0000"}) d = (path.rect [0 0] [1 1])]')
		const before = sceneOf(root, env).find(shape => shape.row === 'binding:c')!
		const next = withTextExpanded(root, env, ['binding:c', 'binding:d'])!
		expect(print(next)).toMatch(/c = \(style \(path\.d "M[^"]+"\) \{fill: "#ff0000"\}\) d = \(path\.rect \[0 0\] \[1 1\]\)/)
		const after = sceneOf(next, env).find(shape => shape.row === 'binding:c')!
		expect(bounds(after.value as never)).toEqual(bounds(before.value as never))
		expect(gripAt(next, env, 'binding:c')?.text).toBeUndefined()
		expect(markOfShape(after)).toBe(after.value)
	})

	it('is nothing to do where no text is selected', () => {
		expect(withTextExpanded(parse('[d = (path.rect [0 0] [1 1])]'), env, ['binding:d'])).toBeNull()
	})

	it('expands a box of text too', () => {
		const next = withTextExpanded(parse('[c = (path.textBox (path.rect [0 0] [100 200]) "文字" {size: 24})]'), env, ['binding:c'])!
		expect(print(next)).toMatch(/c = \(path\.d "M/)
	})
})

describe('kerning', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('adds before the characters it says, in thousandths of an em', () => {
		const plain = value('(path.text [0 0] "文字組版" {size: 100})').glyphs!
		const kerned = value('(path.text [0 0] "文字組版" {size: 100} kerning: [[1 -50] [3 200]])').glyphs!
		expect(kerned.glyphs.map(g => g.position[0])).toEqual([0, 95, 195, 315])
		expect(kerned.width).toBeCloseTo(plain.width + 15)
	})

	it('is written as a canvas says it is to be, however long or short it gets, with the text if that changes too', () => {
		const root = parse('[c = (style (path.text [0 0] "文字" {size: 50}) {fill: "#000000"})]')
		expect([...gripAt(root, env, 'binding:c')!.text!.kerning]).toEqual([])
		const one = withTextTyped(root, env, 'binding:c', '文字', new Map([[1, -40]])).ast!
		expect(print(one)).toContain('(path.text [0 0] "文字" {size: 50} kerning: [[1 -40]])')
		expect([...gripAt(one, env, 'binding:c')!.text!.kerning]).toEqual([[1, -40]])
		const two = withTextTyped(one, env, 'binding:c', '文字組', new Map([[2, 10], [1, -40]])).ast!
		expect(print(two)).toContain('(path.text [0 0] "文字組" {size: 50} kerning: [[1 -40] [2 10]])')
		// Back to nothing, nothing is written of it.
		expect(print(withTextTyped(two, env, 'binding:c', '文字組', new Map()).ast!)).toContain('(path.text [0 0] "文字組" {size: 50})')
	})

	it('is written in its place where the arguments before it are written out', () => {
		const root = parse(`[c = (path.text [0 0] "文字" {size: 50 font: "${DEFAULT_FONT}" letterSpacing: 0} [[1 5]])]`)
		expect(print(withTextTyped(root, env, 'binding:c', '文字', new Map([[1, 8], [2, 3]])).ast!)).toContain(
			`(path.text [0 0] "文字" {size: 50 font: "${DEFAULT_FONT}" letterSpacing: 0} [[1 8] [2 3]])`
		)
	})

	it('goes where its characters go as text is typed into', () => {
		const kerning = new Map([[1, 10], [3, 30], [5, 50]])
		// Two characters put in at 2: what is from there on moves along.
		expect([...kerningAfterTyping(kerning, 2, 0, 2)]).toEqual([[1, 10], [5, 30], [7, 50]])
		// The characters at 2 and 3 taken away: what was before the one at 3 goes with it.
		expect([...kerningAfterTyping(kerning, 2, 2, 0)]).toEqual([[1, 10], [3, 50]])
		// Put in right where something is added before: that stays before the first of what is put in.
		expect([...kerningAfterTyping(kerning, 3, 0, 1)]).toEqual([[1, 10], [3, 30], [6, 50]])
	})

	it('is told where typing changed the text by what is the same at either end of it', () => {
		expect(typedBetween('文字', '文の字')).toEqual({ at: 1, removed: 0, inserted: 1 })
		expect(typedBetween('abcd', 'ad')).toEqual({ at: 1, removed: 2, inserted: 0 })
		expect(typedBetween('abc', 'axyc')).toEqual({ at: 1, removed: 1, inserted: 2 })
		// One of a run of the same character put in is put in at the end of the run.
		expect(typedBetween('aa', 'aaa')).toEqual({ at: 2, removed: 0, inserted: 1 })
		expect(typedBetween('same', 'same')).toEqual({ at: 4, removed: 0, inserted: 0 })
	})

	it('goes back to being written with its kerning', () => {
		const text = value('(path.text [0 0] "文字" {size: 50} kerning: [[1 -40]])')
		expect(print(toAst(text, null))).toBe(`(path.text [0 0] "文字" {size: 50 font: "${DEFAULT_FONT}"} [[1 -40]])`)
	})

	it('is in a box of text too', () => {
		const root = parse('[c = (path.textBox (path.rect [0 0] [300 200]) "文字" {size: 50} kerning: [[1 100]])]')
		const { text } = gripAt(root, env, 'binding:c')!
		expect([...text!.kerning]).toEqual([[1, 100]])
		expect(text!.glyphs!.glyphs.map(g => g.position[0])).toEqual([0, 55])
	})
})

describe('a variable font', () => {
	const GEIST = readFileSync(new URL('../../../dev_modules/typography/test/fonts/Geist-Variable.subset.ttf', import.meta.url))
	beforeEach(() => {
		provideFont(DEFAULT_FONT, NOTO)
		provideFont('Geist', GEIST)
	})
	const widthOf = (source: string) => value(source).glyphs?.width ?? 0

	it('is set where along its axes the text says', () => {
		const regular = widthOf('(path.text [0 0] "Hello" {size: 100 font: "Geist"})')
		expect(widthOf('(path.text [0 0] "Hello" {size: 100 font: "Geist" variation: {wght: 900}})')).toBeGreaterThan(regular)
		expect(widthOf('(path.text [0 0] "Hello" {size: 100 font: "Geist" variation: {wght: 100}})')).toBeLessThan(regular)
		expect(widthOf('(path.text [0 0] "Hello" {size: 100 font: "Geist" variation: {wght: 400}})')).toBe(regular)
	})

	it('says nothing by an axis the font has not got, or of a font that does not vary', () => {
		expect(widthOf('(path.text [0 0] "Hello" {size: 100 font: "Geist" variation: {wdth: 50}})')).toBe(widthOf('(path.text [0 0] "Hello" {size: 100 font: "Geist"})'))
		expect(widthOf('(path.text [0 0] "Hello" {size: 100 variation: {wght: 900}})')).toBe(widthOf('(path.text [0 0] "Hello" {size: 100})'))
	})

	it('goes back to being written with where it varies, by name', () => {
		const text = value('(path.text [0 0] "Hi" {size: 50 font: "Geist" variation: {wght: 700}})')
		expect(print(toAst(text, null))).toBe('(path.text [0 0] "Hi" {size: 50 font: "Geist" variation: {wght: 700}})')
	})

	it('varies in a box as well', () => {
		const box = (variation: string) =>
			value(`(path.textBox (path.rect [0 0] [400 200]) "Hello" {size: 50 font: "Geist"${variation}})`).glyphs?.lines[0]?.width ?? 0
		expect(box(' variation: {wght: 900}')).toBeGreaterThan(box(''))
	})
})

describe('how text is aligned', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))
	const boundsOf = (source: string) => bounds(value(source).path)

	it('is set on to both sides of where it is set from, or ends there', () => {
		const [[left], [right]] = boundsOf('(path.text [100 0] "abc" {size: 50})')
		const [[centerLeft], [centerRight]] = boundsOf('(path.text [100 0] "abc" {size: 50 align: "center"})')
		const [[, ], [endRight]] = boundsOf('(path.text [100 0] "abc" {size: 50 align: "right"})')
		expect(left).toBeGreaterThanOrEqual(100)
		expect(Math.abs((centerLeft + centerRight) / 2 - 100)).toBeLessThan(3)
		expect(endRight).toBeLessThanOrEqual(100)
		expect(endRight).toBeGreaterThan(100 - (right - left) / 2)
	})

	it('has what is said of it level with where it is set from', () => {
		const [[, top], [, bottom]] = boundsOf('(path.text [0 100] "HxH" {size: 50})')
		expect(bottom).toBeCloseTo(100, 0)
		// The capitals reach up to where it is set from, and the small letters do.
		expect(boundsOf('(path.text [0 100] "HxH" {size: 50 verticalAlign: "capHeight"})')[0][1]).toBeCloseTo(100, 0)
		expect(boundsOf('(path.text [0 100] "xxx" {size: 50 verticalAlign: "xHeight"})')[0][1]).toBeCloseTo(100, 0)
		// All of it is below the top, above the bottom, and around the middle.
		expect(boundsOf('(path.text [0 100] "HxH" {size: 50 verticalAlign: "top"})')[0][1]).toBeGreaterThan(100)
		expect(boundsOf('(path.text [0 100] "Hg\nHg" {size: 50 verticalAlign: "bottom"})')[1][1]).toBeLessThanOrEqual(100)
		const [[, middleTop], [, middleBottom]] = boundsOf('(path.text [0 100] "Hg\nHg" {size: 50 verticalAlign: "middle"})')
		expect(middleTop).toBeLessThan(100)
		expect(middleBottom).toBeGreaterThan(100)
		expect(top).toBeLessThan(100)
	})

	it('is at the side, and the top, middle or bottom, of its box', () => {
		const box = (named: string) => boundsOf(`(path.textBox (path.rect [0 0] [400 200]) "Hg" {size: 40${named}})`)
		const [[left, top], [right, bottom]] = box('')
		expect(box(' align: "right"')[1][0]).toBeGreaterThan(400 - (right - left) - 10)
		expect(box(' align: "center"')[0][0]).toBeCloseTo((400 - (right - left)) / 2, -1)
		expect(box(' verticalAlign: "bottom"')[1][1]).toBeGreaterThan(200 - (bottom - top) - 20)
		expect(box(' verticalAlign: "bottom"')[1][1]).toBeLessThanOrEqual(200)
		const [[, middleTop], [, middleBottom]] = box(' verticalAlign: "middle"')
		expect(Math.abs((middleTop + middleBottom) / 2 - 100)).toBeLessThan(15)
		// The capitals of the first line reach the top of the box.
		expect(boundsOf('(path.textBox (path.rect [0 0] [400 200]) "H" {size: 40 verticalAlign: "capHeight"})')[0][1]).toBeCloseTo(0, 0)
	})

	it('goes back to being written with how it is aligned, by name, and with nothing of what is unsaid', () => {
		const text = value('(path.text [0 0] "Hi" {size: 50 align: "center" verticalAlign: "top"})')
		expect(print(toAst(text, null))).toBe(`(path.text [0 0] "Hi" {size: 50 font: "${DEFAULT_FONT}" align: "center" verticalAlign: "top"})`)
		expect(print(toAst(value('(path.text [0 0] "Hi" {size: 50 align: "left"})'), null))).toBe(`(path.text [0 0] "Hi" {size: 50 font: "${DEFAULT_FONT}"})`)
	})

	it('is taken by its first line, where that is', () => {
		const root = parse('[t = (path.text [100 100] "abc" {size: 50 align: "right" verticalAlign: "top"})]') as LetAST
		const grip = gripAt(root, env, 'binding:t')!
		const [guide] = grip.guides!
		const [[left, top], [right]] = bounds(guide as never)
		expect(right).toBeCloseTo(100)
		expect(left).toBeLessThan(100)
		expect(top).toBeGreaterThan(100)
	})
})

describe('how text is set, as a value of its own', () => {
	const pulled = (source: string, name: string, to: [number, number]) => {
		const root = parse(source)
		const handle = gripAt(root, env, 'binding:c')!.handles.find(h => h.name === name)!
		return print(changed(root, env, 'binding:c', handle.to(to, handle.at!)).ast!)
	}
	const sizeTo = (source: string) => {
		const root = parse(source)
		const [x, y] = gripAt(root, env, 'binding:c')!.handles.find(h => h.name === 'size')!.at!
		return pulled(source, 'size', [x!, 200 - (200 - y!) * 2])
	}

	it('is a record that says some of it or none, which is called `TextStyle`', () => {
		expect(evaluate(parse('(path.text [0 0] "A")'), env).diagnostics.filter(({ level }) => level === 'error')).toEqual([])
		expect((evaluate(parse('(path.text [0 0] "A")'), env).value as { setting: { size: number } }).setting.size).toBe(48)
		expect((evaluate(parse('(path.textBox (path.rect [0 0] [100 100]) "A")'), env).value as { setting: { size: number } }).setting.size).toBe(24)
		expect(check(parse('{s = ^TextStyle {size: 30 align: "center"} c = (path.text [0 0] "A" s)}'), env).filter(({ level }) => level === 'error')).toEqual([])
	})

	it('is said where there was none, by what is pulled', () => {
		expect(sizeTo('{c = (path.text [100 200] "文字")}')).toBe('{c = (path.text [100 200] "文字" {size: 96})}')
	})

	it('is changed where it is said, for all that refers to it', () => {
		expect(sizeTo('{label = {size: 50} c = (path.text [100 200] "文字" label) d = (path.text [0 0] "組版" label)}')).toContain('label = {size: 100}')
	})

	it('says a part over what it refers to, where that does not say it', () => {
		const next = pulled('{label = {size: 50} c = (path.text [100 200] "文字" label)}', 'letter spacing', [220, 200])
		expect(next).toBe('{label = {size: 50} c = (path.text [100 200] "文字" {...label letterSpacing: 10})}')
	})
})

describe('how a style of text is shown, part by part', () => {
	const root = parse('{c = (path.text [0 0] "Text" {size: 48 align: "center"})}')
	const style = reach(root, env, 'binding:c/arg2')!.chain.at(-1)!
	const rows = () => {
		const view = viewOf(style.ast, style.env, style.expected)
		return rowsWithAbsent(view.slots, view.missing).map(slot => {
			const member = memberOf(slot.expected, slot.ast, slot.env) ?? slot.expected
			return { slot, member, editor: viewOf(slot.ast, slot.env, member).editor }
		})
	}

	it('is called what it is, in place of its code', () => {
		expect(summaryOf(style.expected)).toBe('Text Style')
		expect(iconOf(style.ast, style.env, style.expected)).toBe('ph:text-aa')
	})

	it('has each part with an icon of its own and what it is for, said or not', () => {
		expect(rows().map(({ slot, member }) => [slot.key, iconOf(slot.ast, slot.env, member)])).toEqual([
			['field:size', 'mdi:format-size'],
			['field:font', 'ph:text-aa'],
			['field:letterSpacing', 'mdi:format-letter-spacing'],
			['field:variation', 'ph:sliders-horizontal'],
			['field:align', 'ph:text-align-left'],
			['field:verticalAlign', 'ph:align-top-simple'],
		])
		for (const { slot } of rows()) expect(slot.doc, slot.key).toBeTruthy()
	})

	it('picks one of a few by its icon, though it may be left out, and not from a list with nothing in it', () => {
		for (const key of ['field:align', 'field:verticalAlign']) {
			const { slot, editor } = rows().find(row => row.slot.key === key)!
			expect(editor).toMatchObject({ kind: 'enum' })
			expect((editor as { icons?: readonly string[] }).icons?.length).toBeGreaterThan(0)
			expect(memberChoicesOf(slot)).toBeNull()
		}
	})
})

describe('a style of text where what is written can never be one', () => {
	const partsOf = (source: string) => {
		const style = reach(parse(source), env, 'binding:c/arg2')!.chain.at(-1)!
		const view = viewOf(style.ast, style.env, style.expected)
		return rowsWithAbsent(view.slots, view.missing)
	}

	it.each(['48', 'NaN', '"large"'])('has each part there to be said, as with none said: %s', written => {
		const parts = partsOf(`{c = (path.text [0 0] "Text" ${written})}`)
		expect(parts.map(({ key }) => key)).toEqual([
			'field:size',
			'field:font',
			'field:letterSpacing',
			'field:variation',
			'field:align',
			'field:verticalAlign',
		])
		expect(parts.every(({ absent }) => absent)).toBe(true)
		// Saying one writes the style in its place.
		expect(print(parts[0]!.replace(parse('60')))).toBe('{size: 60}')
	})

	it('is left as it is where it refers to something, or is a place left for one', () => {
		expect(partsOf('{label = {size: 50} c = (path.text [0 0] "Text" label)}')).toEqual([])
		expect(partsOf('{c = (path.text [0 0] "Text" ())}')).toEqual([])
	})
})

describe('nameFromText', () => {
	const root = parse('[Hello = (path.circle [0 0] 1)]') as LetAST

	it('is what the text says, as far as a name can say it', () => {
		expect(nameFromText(root, 'Good morning, all!')).toBe('Good_morning_all')
		expect(nameFromText(root, '  2 lines\nand more')).toBe('lines')
		expect(nameFromText(root, 'こんにちは 世界')).toBe('こんにちは_世界')
		expect(nameFromText(root, 'a very long line of text that goes on')).toBe('a_very_long_line_of_text')
	})

	it('has a number after it where something is called that already, and is nothing where it says nothing', () => {
		expect(nameFromText(root, 'Hello')).toBe('Hello2')
		expect(nameFromText(root, '123 !?')).toBeNull()
	})
})
