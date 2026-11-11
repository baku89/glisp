import { readFileSync } from 'node:fs'

import { buildPrelude, evaluate, type LetAST, parse, print, Runtime, toAst } from '@glisp/lang'
import { bounds } from 'pave/path/metrics'
import { beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_FONT, forgetFont, provideFont } from './fonts'
import { isText, type TextValue, withGraphics } from './graphics'
import { changed, gripAt, kerningAfterTyping, markOfShape, sceneOf, typedAs, typedBetween, withTextExpanded, withTextTyped } from './scene'

const env = withGraphics(buildPrelude())
const NOTO = readFileSync(
	new URL('../../../dev_modules/typography/test/fonts/NotoSansJP-Regular.subset.otf', import.meta.url)
)
const value = (source: string): TextValue => evaluate(parse(source), env).value as TextValue

describe('path.text', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('is a path of the outlines, from its origin on the baseline', () => {
		const text = value('(path.text [100 200] "文字" 50)')
		expect(isText(text)).toBe(true)
		const [[left, top], [right, bottom]] = bounds(text.path)
		expect(left).toBeGreaterThanOrEqual(100)
		expect(right).toBeLessThanOrEqual(200)
		expect(top).toBeGreaterThan(140)
		expect(bottom).toBeLessThan(215)
	})

	it('is still the text it was set from', () => {
		const text = value('(path.text [0 0] "Glisp" 48)')
		expect(text.text).toBe('Glisp')
		expect(text.glyphs?.glyphs.map(g => g.index)).toEqual([0, 1, 2, 3, 4])
		expect(print(toAst(text, null))).toBe(`(path.text [0 0] "Glisp" 48 "${DEFAULT_FONT}" 0)`)
	})

	it('goes where a path is wanted', () => {
		const { value: around, diagnostics } = evaluate(parse('(path.bounds (path.offset (path.text [0 0] "A" 100) 1))'), env)
		expect(diagnostics).toEqual([])
		expect((around as { size: number[] }).size[0]).toBeGreaterThan(30)
	})

	it('has bounds that are around its lines, however much of them its letters fill', () => {
		const boundsOf = (source: string) => evaluate(parse(`(path.bounds ${source})`), env).value as { origin: number[]; size: number[] }
		const { glyphs } = value('(path.text [100 200] "文字" 50)')
		const { ascent, descent, lineHeight } = glyphs!
		expect(boundsOf('(path.text [100 200] "文字" 50)')).toEqual({ origin: [100, 200 - ascent], size: [100, ascent + descent] })
		// As tall for a full stop as for anything, and as wide as its longest line.
		expect(boundsOf('(path.text [100 200] "。" 50)').size).toEqual([50, ascent + descent])
		expect(boundsOf('(path.text [100 200] "文\\n字組版" 50)')).toEqual({
			origin: [100, 200 - ascent],
			size: [150, lineHeight + ascent + descent],
		})
		// Once it is only a path, its bounds are those of what is drawn.
		expect(boundsOf('(path.offset (path.text [100 200] "。" 50) 0.01)').size[1]).toBeLessThan(20)
	})

	it('spaces its characters', () => {
		const width = (source: string) => value(source).glyphs!.width
		expect(width('(path.text [0 0] "abc" 48 letterSpacing: 10)')).toBeCloseTo(width('(path.text [0 0] "abc" 48)') + 30)
	})
})

describe('a font that is yet to come', () => {
	it('leaves nothing to draw, says what it awaits, and is set once it is here, with no edit', () => {
		forgetFont(DEFAULT_FONT)
		const runtime = new Runtime(env)
		runtime.setRoot(parse('{t = (path.text [0 0] "A" 100) (path.bounds t)}'))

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
		const { value: text, diagnostics } = evaluate(parse('(path.text [0 0] "A" 100 "No Such Font")'), env)
		expect(diagnostics.map(d => d.awaiting)).toEqual(['font:No Such Font'])
		expect((text as TextValue).glyphs).not.toBeNull()
	})
})

describe('what text is taken hold of by', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	const SOURCE = '{c = (path.text [100 200] "文字" 50)}'
	const pulled = (source: string, name: string, to: [number, number]): string => {
		const root = parse(source)
		const handle = gripAt(root, env, 'binding:c')!.handles.find(h => h.name === name)!
		return print(changed(root, env, 'binding:c', handle.to(to, handle.at!, {})).ast!)
	}
	const at = (name: string): readonly number[] =>
		gripAt(parse(SOURCE), env, 'binding:c')!.handles.find(h => h.name === name)!.at!

	it('is moved by where it starts', () => {
		expect(pulled(SOURCE, 'origin', [110, 220])).toBe('{c = (path.text [110 220] "文字" 50)}')
	})

	it('is sized by how far up its capitals reach', () => {
		const [x, y] = at('size')
		expect(x).toBe(100)
		// Twice as far above the baseline is twice the size.
		expect(pulled(SOURCE, 'size', [x!, 200 - (200 - y!) * 2])).toBe('{c = (path.text [100 200] "文字" 100)}')
	})

	it('is spaced from the end of its line, by as much for each character', () => {
		const [x, y] = at('letter spacing')
		expect([x, y]).toEqual([200, 200])
		expect(pulled(SOURCE, 'letter spacing', [220, 200])).toBe('{c = (path.text [100 200] "文字" 50 letterSpacing: 10)}')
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
		const root = parse('{c = (style (path.text [100 200] "文字" 50) fill: "#000000")}')
		const { text } = gripAt(root, env, 'binding:c')!
		expect(text?.value).toBe('文字')
		expect(text?.origin).toEqual([100, 200])
		expect(print(changed(root, env, 'binding:c', text!.set('組版')).ast!)).toBe(
			'{c = (style (path.text [100 200] "組版" 50) fill: "#000000")}'
		)
	})

	it('is added as a layer, filled, where it was begun', () => {
		const { ast, name } = typedAs(parse('{main = []}') as LetAST, [10, 20], 'あ "い"', '#ff0000')
		expect(name).toBe('text1')
		expect(print(ast)).toContain('text1 = (style (path.text [10 20] "あ \\"い\\"" 48) fill: "#ff0000")')
		const { text } = gripAt(ast, env, 'binding:text1')!
		expect(text?.value).toBe('あ "い"')
	})
})

describe('path.textBox', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	const linesOf = (source: string) => {
		const text = value(source)
		return text.glyphs!.lines.map(({ from, to }) => text.text.slice(from, to))
	}

	it('breaks its lines to stay inside a rect', () => {
		expect(linesOf('(path.textBox (path.rect [0 0] [100 200]) "東京の文字組版" 24)')).toEqual(['東京の文', '字組版'])
	})

	it('is set from the top of the outline, inside it', () => {
		const text = value('(path.textBox (path.rect [300 400] [100 200]) "東京の文字組版" 24)')
		const [[left, top], [right, bottom]] = bounds(text.path)
		expect(left).toBeGreaterThanOrEqual(300)
		expect(right).toBeLessThanOrEqual(400)
		expect(top).toBeGreaterThanOrEqual(400)
		expect(bottom).toBeLessThan(470)
	})

	it('takes a rect itself for its outline, as a path does', () => {
		expect(linesOf('(path.textBox (rect [0 0] [100 200]) "東京の文字組版" 24)')).toEqual(['東京の文', '字組版'])
	})

	it('has shorter lines where a circle is narrower', () => {
		const text = value('(path.textBox (path.circle [100 100] 100) "文字文字文字文字文字文字文字文字文字文字文字文字" 24)')
		const widths = text.glyphs!.lines.map(line => line.to - line.from)
		expect(widths.length).toBeGreaterThan(2)
		expect(widths[0]!).toBeLessThan(widths[1]!)
		// Every glyph is within the circle, a little short of its edge.
		for (const { position: [x, y] } of text.glyphs!.glyphs) {
			expect(Math.hypot(x - 100, y + text.origin[1] - 100)).toBeLessThan(101)
		}
	})

	it('leaves out what there is no room for', () => {
		const text = value('(path.textBox (path.rect [0 0] [100 40]) "東京の文字組版" 24)')
		expect(text.glyphs!.lines).toHaveLength(1)
		expect(text.glyphs!.overflow).toBe(4)
	})

	it('is typed into as text is, and shows its outline to be taken by', () => {
		const root = parse('{c = (path.textBox (path.rect [0 0] [100 200]) "文字" 24)}')
		const grip = gripAt(root, env, 'binding:c')!
		expect(grip.text?.value).toBe('文字')
		expect(grip.sources).toHaveLength(1)
		expect(print(changed(root, env, 'binding:c', grip.text!.set('組版')).ast!)).toBe(
			'{c = (path.textBox (path.rect [0 0] [100 200]) "組版" 24)}'
		)
		expect(grip.handles.length).toBeGreaterThan(0)
	})

	it('goes back to being written as it was', () => {
		const text = value('(path.textBox (path.rect [0 0] [100 200]) "文字" 24)')
		expect(print(toAst(text, null))).toContain('path.textBox')
	})
})

describe('what marks text as selected', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	const shapeOf = (source: string) => sceneOf(parse(`{main = [c = ${source}]}`), env)[0]!

	it('is the baseline of each of its lines, and not the outline of every letter', () => {
		const shape = shapeOf('(style (path.text [100 200] "文字\\n組版文字" 50) fill: "#000000")')
		const mark = markOfShape(shape) as { curves: { vertices: { point: number[] }[] }[] }
		expect(mark.curves.map(curve => curve.vertices.map(v => v.point))).toEqual([
			[[100, 200], [200, 200]],
			[[100, 200 + value('(path.text [0 0] "文" 50)').glyphs!.lineHeight], [300, 200 + value('(path.text [0 0] "文" 50)').glyphs!.lineHeight]],
		])
		// What is drawn of it is still all of it.
		expect((shape.value as { curves: unknown[] }).curves.length).toBeGreaterThan(4)
	})

	it('is all of its line for anything else, as for what comes of text', () => {
		const rect = shapeOf('(path.rect [0 0] [10 10])')
		expect(markOfShape(rect)).toBe(rect.value)
		const offset = shapeOf('(path.offset (path.text [0 0] "文" 50) 1)')
		expect(markOfShape(offset)).toBe(offset.value)
	})
})

describe('text expanded to its outlines', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('is the same shape as a path, and text no more, with its style kept', () => {
		const root = parse('{main = [c = (style (path.text [100 200] "文" 50) fill: "#ff0000") d = (path.rect [0 0] [1 1])]}')
		const before = sceneOf(root, env).find(shape => shape.row === 'binding:c')!
		const next = withTextExpanded(root, env, ['binding:c', 'binding:d'])!
		expect(print(next)).toMatch(/c = \(style \(path\.d "M[^"]+"\) fill: "#ff0000"\) d = \(path\.rect \[0 0\] \[1 1\]\)/)
		const after = sceneOf(next, env).find(shape => shape.row === 'binding:c')!
		expect(bounds(after.value as never)).toEqual(bounds(before.value as never))
		expect(gripAt(next, env, 'binding:c')?.text).toBeUndefined()
		expect(markOfShape(after)).toBe(after.value)
	})

	it('is nothing to do where no text is selected', () => {
		expect(withTextExpanded(parse('{main = [d = (path.rect [0 0] [1 1])]}'), env, ['binding:d'])).toBeNull()
	})

	it('expands a box of text too', () => {
		const next = withTextExpanded(parse('{main = [c = (path.textBox (path.rect [0 0] [100 200]) "文字" 24)]}'), env, ['binding:c'])!
		expect(print(next)).toMatch(/c = \(path\.d "M/)
	})
})

describe('kerning', () => {
	beforeEach(() => provideFont(DEFAULT_FONT, NOTO))

	it('adds before the characters it says, in thousandths of an em', () => {
		const plain = value('(path.text [0 0] "文字組版" 100)').glyphs!
		const kerned = value('(path.text [0 0] "文字組版" 100 kerning: [[1 -50] [3 200]])').glyphs!
		expect(kerned.glyphs.map(g => g.position[0])).toEqual([0, 95, 195, 315])
		expect(kerned.width).toBeCloseTo(plain.width + 15)
	})

	it('is written as a canvas says it is to be, however long or short it gets, with the text if that changes too', () => {
		const root = parse('{main = [c = (style (path.text [0 0] "文字" 50) fill: "#000000")]}')
		expect([...gripAt(root, env, 'binding:c')!.text!.kerning]).toEqual([])
		const one = withTextTyped(root, env, 'binding:c', '文字', new Map([[1, -40]])).ast!
		expect(print(one)).toContain('(path.text [0 0] "文字" 50 kerning: [[1 -40]])')
		expect([...gripAt(one, env, 'binding:c')!.text!.kerning]).toEqual([[1, -40]])
		const two = withTextTyped(one, env, 'binding:c', '文字組', new Map([[2, 10], [1, -40]])).ast!
		expect(print(two)).toContain('(path.text [0 0] "文字組" 50 kerning: [[1 -40] [2 10]])')
		// Back to nothing, nothing is written of it.
		expect(print(withTextTyped(two, env, 'binding:c', '文字組', new Map()).ast!)).toContain('(path.text [0 0] "文字組" 50)')
	})

	it('is written in its place where the arguments before it are written out', () => {
		const root = parse(`{main = [c = (path.text [0 0] "文字" 50 "${DEFAULT_FONT}" 0 [[1 5]])]}`)
		expect(print(withTextTyped(root, env, 'binding:c', '文字', new Map([[1, 8], [2, 3]])).ast!)).toContain(
			`(path.text [0 0] "文字" 50 "${DEFAULT_FONT}" 0 [[1 8] [2 3]])`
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
		const text = value('(path.text [0 0] "文字" 50 kerning: [[1 -40]])')
		expect(print(toAst(text, null))).toBe(`(path.text [0 0] "文字" 50 "${DEFAULT_FONT}" 0 [[1 -40]])`)
	})

	it('is in a box of text too', () => {
		const root = parse('{main = [c = (path.textBox (path.rect [0 0] [300 200]) "文字" 50 kerning: [[1 100]])]}')
		const { text } = gripAt(root, env, 'binding:c')!
		expect([...text!.kerning]).toEqual([[1, 100]])
		expect(text!.glyphs!.glyphs.map(g => g.position[0])).toEqual([0, 55])
	})
})
