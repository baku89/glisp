import { buildPrelude, parse, print } from '@glisp/lang'
import { expect, it, test } from 'vitest'

import { canBeCard, CARD_WIDEST, CARD_WIDTHS, cardsOf, detailOf, iconOfColor, rowsReferringTo, valueTypesIn, withCallOver, withCardNamed, withCardWidth, withValueAdded, withCardAt, withCardsMoved, withCardValue, withoutCard } from './cards'
import { withGraphics } from './graphics'
import { sceneOf } from './scene'

const env = withGraphics(buildPrelude())

const SOURCE = `[w = ^{canvas-at: [120 40]} ^StrokeWidth 14
 ink = ^{canvas-at: [-5 70]} "#222"
 on = ^{canvas-at: [0 0]} true
 said = ^{canvas-at: [1 1]} "hello"
 gap = 8
 twice = ^{canvas-at: [9 9]} (* gap 2)
 board = (artboard (rect [100 200] [300 300]) [k = ^{canvas-at: [5 6]} 3 c = (path.circle [0 0] w)])]`

test('what says where it is put is a card, of what it comes to', () => {
	const cards = cardsOf(parse(SOURCE), env)
	expect(cards.map(({ row, name, kind, value, at, written }) => [row, name, kind, value, at.join(' '), written])).toEqual([
		['binding:w', 'w', 'number', 14, '120 40', true],
		['binding:ink', 'ink', 'color', '#222', '-5 70', true],
		['binding:on', 'on', 'boolean', true, '0 0', true],
		['binding:said', 'said', 'text', 'hello', '1 1', true],
		['binding:twice', 'twice', 'number', 16, '9 9', false],
		['binding:board/arg1/binding:k', 'k', 'number', 3, '105 206', true],
	])
})

test('a number goes by what its type says it can be', () => {
	const [w] = cardsOf(parse(SOURCE), env)
	expect(w!.options.min).toBe(0)
})

test('a card is nothing to what is drawn, or to what it comes to', () => {
	const bare = SOURCE.replace(/\^\{canvas-at: \[[^\]]*\]\} /g, '')
	expect(sceneOf(parse(SOURCE), env).map(({ row }) => row)).toEqual(sceneOf(parse(bare), env).map(({ row }) => row))
})

test('what is hidden has no card', () => {
	expect(cardsOf(parse('[w = ^{canvas-at: [1 2]} #_ 3]'), env)).toEqual([])
})

test('a row is put on the canvas, moved there, and taken off it', () => {
	const root = parse(SOURCE)
	expect(canBeCard(root, env, 'binding:gap')).toBe(true)
	expect(canBeCard(root, env, 'binding:board')).toBe(false)
	const put = withCardAt(root, env, 'binding:gap', [30.4, 50.6])!
	expect(print(put)).toContain('gap = ^{canvas-at: [30 51]} 8')
	const moved = withCardAt(put, env, 'binding:w', [1, 2])!
	expect(print(moved)).toContain('w = ^{canvas-at: [1 2]} ^StrokeWidth 14')
	expect(print(withoutCard(moved, env, 'binding:w')!)).toContain('w = ^StrokeWidth 14')
	expect(withoutCard(root, env, 'binding:gap')).toBeNull()
})

test('what is on an artboard is put from its corner', () => {
	const moved = withCardAt(parse(SOURCE), env, 'binding:board/arg1/binding:k', [110, 220])!
	expect(print(moved)).toContain('k = ^{canvas-at: [10 20]} 3')
})

test('a card that is written out is changed where it is, under what it is taken as', () => {
	const root = parse(SOURCE)
	expect(print(withCardValue(root, env, 'binding:w', 20)!)).toContain('w = ^{canvas-at: [120 40]} ^StrokeWidth 20')
	expect(print(withCardValue(root, env, 'binding:ink', '#f00')!)).toContain('ink = ^{canvas-at: [-5 70]} "#f00"')
	expect(withCardValue(root, env, 'binding:twice', 1)).toBeNull()
})

test('what goes by a card is each row that refers to it, the innermost', () => {
	const root = parse(SOURCE)
	expect(rowsReferringTo(root, env, 'binding:w')).toEqual(['binding:board/arg1/binding:c'])
	expect(rowsReferringTo(root, env, 'binding:gap')).toEqual(['binding:twice'])
	expect(rowsReferringTo(root, env, 'binding:ink')).toEqual([])
})

test('a card is as wide as it says, and shows as much of what it is as it has room for', () => {
	const root = parse(SOURCE)
	expect(cardsOf(root, env)[0]).toMatchObject({ width: null, shows: { name: false, more: false } })
	const wide = withCardWidth(root, env, 'binding:w', 170.4)!
	expect(print(wide)).toContain('w = ^{canvas-at: [120 40] canvas-width: 170} ^StrokeWidth 14')
	expect(cardsOf(wide, env)[0]).toMatchObject({ width: 170, shows: { name: true, more: false } })
	// Where it is taken to, it is as wide as it was.
	expect(print(withCardAt(wide, env, 'binding:w', [1, 2])!)).toContain('w = ^{canvas-at: [1 2] canvas-width: 170} ^StrokeWidth 14')
	// As narrow as it can be, it says nothing of it, and off the canvas neither.
	expect(print(withCardWidth(wide, env, 'binding:w', 10)!)).toContain('w = ^{canvas-at: [120 40]} ^StrokeWidth 14')
	expect(print(withoutCard(wide, env, 'binding:w')!)).toContain('w = ^StrokeWidth 14')
	expect(print(withCardWidth(root, env, 'binding:w', 9999)!)).toContain(`canvas-width: ${CARD_WIDEST}`)
	expect(withCardWidth(root, env, 'binding:gap', 200)).toBeNull()
})

test('one just put on the canvas is wide enough to show what it is called', () => {
	const named = withCardNamed(parse(SOURCE), env, 'binding:w')!
	expect(print(named)).toContain(`w = ^{canvas-at: [120 40] canvas-width: ${CARD_WIDTHS.number.named}} ^StrokeWidth 14`)
	expect(cardsOf(named, env)[0]!.shows).toEqual({ name: true, more: false })
})

test('what a card shows goes by its kind: a name first, then the numbers of a place and a color as written', () => {
	expect(detailOf('number', null)).toEqual({ name: false, more: false })
	expect(detailOf('number', CARD_WIDTHS.number.named)).toEqual({ name: true, more: false })
	expect(detailOf('number', CARD_WIDEST)).toEqual({ name: true, more: false })
	for (const kind of ['color', 'point'] as const) {
		const { named, full } = CARD_WIDTHS[kind]
		expect(detailOf(kind, named - 1)).toEqual({ name: false, more: false })
		expect(detailOf(kind, named)).toEqual({ name: true, more: false })
		expect(detailOf(kind, full!)).toEqual({ name: true, more: true })
	}
})

test('a value of any type that is written out is added as a card, of its type unless that goes without saying', () => {
	const names = valueTypesIn(env).map(({ name }) => name)
	expect(names.slice(0, 4).sort()).toEqual(['boolean', 'color', 'number', 'string'])
	expect(names).toContain('StrokeWidth')
	const root = parse('[]') as never
	expect(print(withValueAdded(root, env, 'number', [10, 20])!.ast)).toBe('[number1 = ^{canvas-at: [10 20]} 0]')
	expect(print(withValueAdded(root, env, 'StrokeWidth', [10, 20])!.ast)).toMatch(/^\[strokeWidth1 = \^\{canvas-at: \[10 20\]\} \^StrokeWidth \d+\]$/)
	const color = withValueAdded(root, env, 'color', [1, 2])!
	expect(cardsOf(color.ast, env).map(({ kind }) => kind)).toEqual(['color'])
})

test('several cards are set together, each under its name and what it is taken as', async () => {
	const { withValuesAt } = await import('@glisp/tweeq/multiRows')
	const root = parse('[number1 = ^{canvas-at: [1 2] canvas-width: 160} 20 percent1 = ^{canvas-at: [3 4]} ^percent 0.03 plain = 5]')
	const places = ['number1', 'percent1', 'plain'].map(name => ({ path: `binding:${name}`, element: null }))
	const { ast, problem } = withValuesAt(root, env, places, [7, 0.5, 9])
	expect(problem).toBeNull()
	expect(print(ast!)).toBe('[number1 = ^{canvas-at: [1 2] canvas-width: 160} 7 percent1 = ^{canvas-at: [3 4]} ^percent 0.5 plain = 9]')
})

test('what is made of cards is a row of its own that refers to them, under the lowest of them', async () => {
	const { filtersFor } = await import('@glisp/tweeq/filters')
	const root = parse('[a = ^{canvas-at: [10 20]} 20 b = ^{canvas-at: [50 60]} ^percent 0.03]') as never
	const offered = filtersFor([20, 0.03], env, [])
	const names = offered.map(({ name }) => name)
	expect(names).toContain('*')
	expect(names).toContain('atan2')
	const times = offered.find(({ name }) => name === '*')!
	const made = withCallOver(root, env, times, ['binding:a', 'binding:b'], 40)!
	expect(print(made.ast)).toMatch(/^\[\w+ = \^\{canvas-at: \[10 100\]\} \(\* a b\) a = /)
	const card = cardsOf(made.ast, env).find(({ row }) => row === made.row)!
	expect([card.value, card.written]).toEqual([0.6, false])
})

test('colors of several cards are one field, however each is said to be one', async () => {
	const { inspectRows, withValuesAt } = await import('@glisp/tweeq/multiRows')
	const root = parse('[color1 = ^{canvas-at: [57.4 -9.5]} ^color "#000000" color2 = ^{canvas-at: [67.5 66.5]} ^color "#fff2f2" plain = "#ff0000" other = "#00ff00"]')
	const cast = inspectRows(root, env, ['binding:color1', 'binding:color2'])!
	const arg = cast.args.find(each => each.alike)!
	expect(arg.alike).toEqual({ kind: 'color', values: ['#000000', '#fff2f2'] })
	const { ast } = withValuesAt(root, env, arg.places, arg.places.map(() => '#123456'))
	expect(print(ast!)).toContain('color1 = ^{canvas-at: [57.4 -9.5]} ^color "#123456" color2 = ^{canvas-at: [67.5 66.5]} ^color "#123456"')
	const plain = inspectRows(root, env, ['binding:plain', 'binding:other'])!
	expect(plain.args[0]!.alike?.values).toEqual(['#ff0000', '#00ff00'])
	const mixed = inspectRows(root, env, ['binding:color1', 'binding:plain'])
	expect(mixed?.args.some(each => each.alike?.kind === 'color') ?? false).toBe(true)
})

test('texts, truths and choices of several rows are each one field too', async () => {
	const { inspectRows, withValuesAt } = await import('@glisp/tweeq/multiRows')
	const root = parse('[a = ^{canvas-at: [1 2]} true b = false s = "one" t = "two" p = (style (path.circle [0 0] 1) {cap: "round"}) q = (style (path.circle [0 0] 1) {cap: "butt"})]')
	const truths = inspectRows(root, env, ['binding:a', 'binding:b'])!.args[0]!
	expect(truths.alike).toEqual({ kind: 'boolean', values: [true, false] })
	expect(print(withValuesAt(root, env, truths.places, [true, true]).ast!)).toContain('a = ^{canvas-at: [1 2]} true b = true')
	const texts = inspectRows(root, env, ['binding:s', 'binding:t'])!.args[0]!
	expect(texts.alike).toEqual({ kind: 'string', values: ['one', 'two'] })
	expect(inspectRows(root, env, ['binding:a', 'binding:s'])).toBeNull()
})

test('a place, a matrix, a function and anything else that is not drawn can be a card', () => {
	const root = parse(`[p = ^{canvas-at: [1 2]} [30 40]
 m = ^{canvas-at: [3 4]} ^mat2d [1 0 0 1 5 6]
 f = ^{canvas-at: [5 6]} (=> [x: number] (* x 2))
 k = ^{canvas-at: [7 8]} (path.circle [0 0] 10)
 u = ^{canvas-at: [9 9]} ()]`)
	const cards = cardsOf(root, env)
	expect(cards.map(({ row, kind, written }) => [row, kind, written])).toEqual([
		['binding:p', 'point', true],
		['binding:m', 'other', false],
		['binding:f', 'other', false],
	])
	expect(print(withCardValue(root, env, 'binding:p', [1.5, -2])!)).toContain('p = ^{canvas-at: [1 2]} [1.5 -2]')
	expect(canBeCard(root, env, 'binding:k')).toBe(false)
})

test('cards go off of where they are by as much, on an artboard too, and what is no card is left to be moved as it is drawn', () => {
	const { ast, moved } = withCardsMoved(parse(SOURCE), env, ['binding:w', 'binding:board/arg1/binding:k', 'binding:board/arg1/binding:c', 'binding:gap'], [10, 10])
	expect(moved).toEqual(['binding:w', 'binding:board/arg1/binding:k'])
	expect(print(ast)).toContain('w = ^{canvas-at: [130 50]} ^StrokeWidth 14')
	expect(print(ast)).toContain('k = ^{canvas-at: [15 16]} 3')
	expect(print(ast)).toContain('gap = 8')
})

it('shows a color as a disc of it, and nothing else as one', () => {
	expect(iconOfColor('#ff8000')).toMatch(/^paint:#ff8000\|none\|M/)
	expect(iconOfColor('#fff')).not.toBeNull()
	expect(iconOfColor('red')).toBeNull()
	expect(iconOfColor(3)).toBeNull()
})

