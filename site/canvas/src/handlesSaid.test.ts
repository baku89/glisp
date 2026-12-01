import { buildPrelude, type LetAST, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { bound, parse } from './program.testing'
import { changed, gripAt } from './scene'

const env = withGraphics(buildPrelude())

const DISC = `{
  disc = ^{handles: (=> [c: vec2 r: number] [
    {kind: "translate" at: c}
    {kind: "arrow" at: [(+ c.0 r) c.1] set: (=> [p: vec2] {r: (- p.0 c.0)})}
    {guide: (path.circle c (* r 2))}
  ])} (=> [c: vec2 r: number] (path.circle c r))
  o = [5 5]
  main = [a = (disc [10 20] 30) b = (disc o 30)]
}`

describe('handles of a function that can be called with less than it takes', () => {
	const PEG = `{
  peg = ^{handles: (=> [c: vec2 w?: (: Length default: 40) h?: (: Length default: 10)] [
    {kind: "translate" at: c}
    {kind: "arrow" at: [(+ c.0 (/ w 2)) c.1] set: (=> [p: vec2] {w: (* 2 (- p.0 c.0))})}
    {kind: "arrow" at: [c.0 (+ c.1 h)] set: (=> [p: vec2] {h: (- p.1 c.1)})}
  ])} (=> [c: vec2 w?: (: Length default: 40) h?: (: Length default: 10)] (path.rect c [(+ c.0 w) (+ c.1 h)]))
  main = [a = (peg [0 0]) b = (peg [0 0] 60)]
}`
	const root = parse(PEG) as LetAST
	const said = (ast: unknown, name: string) => print(bound(ast as LetAST).find(([n]) => n === name)![1])
	const places = (ast: unknown, row: string) => gripAt(ast as LetAST, env, row)!.handles.map(({ at }) => at)

	it('are where what is left out falls back to, and where what is given says', () => {
		expect(places(root, 'binding:a')).toEqual([[0, 0], [20, 0], [0, 10]])
		expect(places(root, 'binding:b')).toEqual([[0, 0], [30, 0], [0, 10]])
	})

	it('say what was left out, by name past another that still is', () => {
		const grip = gripAt(root, env, 'binding:a')!
		const next = changed(root, env, 'binding:a', grip.handles[2]!.to([0, 25], [0, 10])).ast
		expect(said(next, 'a')).toBe('(peg [0 0] h: 25)')
		expect(places(next, 'binding:a')).toEqual([[0, 0], [20, 0], [0, 25]])
	})
})

describe('handles a program says of its own function', () => {
	const root = parse(DISC) as LetAST
	const row = 'binding:a'
	const said = (ast: unknown, name: string) => print(bound(ast as LetAST).find(([n]) => n === name)![1])

	it('are where the function says, of what a call gives it', () => {
		const grip = gripAt(root, env, row)!
		expect(grip.handles.map(({ kind, at }) => [kind, at])).toEqual([
			['translate', [10, 20]],
			['arrow', [40, 20]],
		])
		expect(grip.guides).toHaveLength(1)
	})

	it('work where they are backward, with nothing to say what taking one does', () => {
		const grip = gripAt(root, env, row)!
		expect(grip.handles[0]!.place).toBe(0)
		const next = changed(root, env, row, grip.handles[0]!.to([50, 60], [10, 20])).ast
		expect(said(next, 'a')).toBe('(disc [50 60] 30)')
	})

	it('change only what `set` names, to what it says', () => {
		const grip = gripAt(root, env, row)!
		const next = changed(root, env, row, grip.handles[1]!.to([75, 99], [40, 20])).ast
		expect(said(next, 'a')).toBe('(disc [10 20] 65)')
	})

	it('take the whole of it by the one that is its place', () => {
		const grip = gripAt(root, env, row)!
		const next = changed(root, env, row, grip.move!([1, 2])).ast
		expect(said(next, 'a')).toBe('(disc [11 22] 30)')
	})

	it('go back through what a call refers to', () => {
		const grip = gripAt(root, env, 'binding:b')!
		const next = changed(root, env, 'binding:b', grip.handles[0]!.to([7, 8], [5, 5])).ast
		expect(said(next, 'o')).toBe('[7 8]')
		expect(said(next, 'b')).toBe('(disc o 30)')
	})
})

describe('a handle that turns around something', () => {
	const program = (a: number) =>
		parse(`{
  hand = ^{handles: (=> [c: point a: angle] [
    {kind: "direction" at: [(+ c.0 (* 50 (cos (to-rad a)))) (+ c.1 (* 50 (sin (to-rad a))))] pivot: c turn: a}
  ])} (=> [c: point a: angle] (path.circle c 10))
  main = [h = (hand [0 0] ${a})]
}`) as LetAST
	const turned = (a: number, to: [number, number], even = false) => {
		const [turn] = gripAt(program(a), env, 'binding:h')!.handles
		return turn!.to(to, turn!.at!, { even })[0]!.value as number
	}

	it('turns the angle it says by as much as it is taken round, with nothing to work that out', () => {
		expect(turned(0, [40, 30])).toBeCloseTo(36.87, 1)
	})

	it('goes on past a whole turn', () => {
		expect(turned(350, [50, 50])).toBeCloseTo(405)
		expect(turned(-350, [50, -50])).toBeCloseTo(-405)
	})

	it('goes by even angles with SHIFT', () => {
		expect(turned(0, [40, 30], true)).toBeCloseTo(45)
		expect(turned(350, [40, 30], true)).toBeCloseTo(405)
	})
})

describe('what a program says to the box around a call of its own function', () => {
	const root = parse(`{
  slab = ^{handles: (=> [c: point w: number h: number] [{kind: "translate" at: c}])
    box: (=> [c: point w: number h: number]
      {scale: (=> [x: number y: number about: point]
         {c: [(+ about.0 (* x (- c.0 about.0))) (+ about.1 (* y (- c.1 about.1)))] w: (* w (abs x)) h: (* h (abs y))})})}
    (=> [c: point w: number h: number] (path.rect c [w h]))
  main = [s = (slab [10 20] 30 40)]
}`) as LetAST
	const said = (ast: unknown) => print(bound(ast as LetAST).find(([n]) => n === 's')![1])

	it('is scaled as the function says, from where the box says', () => {
		const { box } = gripAt(root, env, 'binding:s')!
		expect(box?.turned).toBeUndefined()
		expect(said(changed(root, env, 'binding:s', box!.scaled(2, 3, [0, 0])).ast)).toBe('(slab [20 60] 60 120)')
		expect(said(changed(root, env, 'binding:s', box!.scaled(2, 1, [10, 20])).ast)).toBe('(slab [10 20] 60 40)')
	})
})
