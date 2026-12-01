import { describe, expect, it } from 'vitest'

import { evaluate } from './eval.js'
import { expand } from './expand.js'
import { generalized, partiallyApplied } from './generalize.js'
import { parse } from './parse.js'
import { buildPrelude } from './prelude.js'
import { print } from './print.js'
import { type AST, LetAST, withoutMeta } from './types.js'

const env = (() => {
	const prelude = buildPrelude()
	const block = parse('{dot = (=> [center: [number number] radius: number size?: number]: _ [center radius])  paint = (=> [shape: _ fill: string width: number]: _ [shape fill width])}') as LetAST
	return { ast: new LetAST([], null), parent: prelude, bindings: new Map(block.bindings.map(([name, ast]) => [name, { ast, env: prelude }])) } as never
})()

const valueIn = (root: AST, name: string): unknown => evaluate(new LetAST((root as LetAST).bindings, parse(name)), env).value

/** The elements of `main` called `names`, gone up to a function `made`. */
function up(src: string, names: readonly string[], made = 'made'): LetAST | null {
	const root = parse(src) as LetAST
	const nodes = names.map(name => {
		const at = root.bindings.find(([bound]) => bound === name)?.[1]
		if (at !== undefined) return at
		const main = withoutMeta(root.bindings.find(([bound]) => bound === 'main')![1]) as { elements: readonly AST[] }
		return main.elements.find(element => print(element).startsWith(`${name} =`))!
	})
	return generalized(root, env, nodes, made)
}

describe('generalized', () => {
	it('has one alone be a call to a function of no parameters, whose body it is', () => {
		const src = '{n = 2 a = (paint (dot [1 n] 5) "red" 9)}'
		const next = up(src, ['a'])!
		expect(print(next)).toBe('{n = 2 made = (=> [] (paint (dot [1 n] 5) "red" 9)) a = (made)}')
		expect(valueIn(next, 'a')).toEqual(valueIn(parse(src), 'a'))
	})

	it('has a path in one alone stay if it reaches in it, and go from the root if it climbs out', () => {
		const src = '{n = 2 a = (dot [1 ../../n] ./center:/0)}'
		const next = up(src, ['a'])!
		expect(print(next)).toBe('{n = 2 made = (=> [] (dot [1 /n] ./center:/0)) a = (made)}')
		expect(valueIn(next, 'a')).toEqual([[1, 2], 1])
	})

	it('is nothing for one alone that something else reaches into by a path', () => {
		expect(up('{a = (dot [1 2] 5) b = /a/radius:}', ['a'])).toBeNull()
	})

	it('has what differs be the parameters, and what is the same the body', () => {
		const src = '{a = (paint (dot [1 2] 5) "red" 9) b = (paint (dot [3 4] 5) "red" 9) c = (paint (dot [5 6] 5) "red" 9)}'
		const next = up(src, ['a', 'b', 'c'])!
		expect(print(next)).toBe(
			'{made = (=> [center: _] (paint (dot center 5) "red" 9)) a = (made [1 2]) b = (made [3 4]) c = (made [5 6])}'
		)
		for (const name of ['a', 'b', 'c']) expect(valueIn(next, name)).toEqual(valueIn(parse(src), name))
	})

	it('is typed as the slot was, as the spec has it', () => {
		expect(print(up('{a = (+ (* 2 3) 1) b = (+ (* 2 5) 1)}', ['a', 'b'], 'f')!)).toBe(
			'{f = (=> [value: number] (+ (* 2 value) 1)) a = (f 3) b = (f 5)}'
		)
	})

	it('goes down to what it was', () => {
		const next = up('{a = (paint (dot [1 2] 5) "red" 9) b = (paint (dot [3 4] 5) "red" 9)}', ['a', 'b'])!
		const a = next.bindings.find(([name]) => name === 'a')![1]
		expect(print(expand(a, { ast: next, parent: env, bindings: new Map(next.bindings.map(([n, ast]) => [n, { ast, env }])) } as never))).toBe(
			'(paint (dot [1 2] 5) "red" 9)'
		)
	})

	it('has one parameter of a vector that has nothing in common, and one of each element that differs otherwise', () => {
		expect(print(up('{a = (dot [1 2] 5) b = (dot [1 4] 6)}', ['a', 'b'])!)).toBe(
			'{made = (=> [center: _ radius: number] (dot [1 center] radius)) a = (made 2 5) b = (made 4 6)}'
		)
	})

	it('has a path to what is now an argument go there', () => {
		const next = up('{a = (paint (dot [1 2] 5) "red" 9) b = (paint (dot [3 4] 5) "red" 9) c = ./a/shape:/center:/0}', ['a', 'b'])!
		expect(print(next)).toContain('c = /a/center:/0')
		expect(valueIn(next, 'c')).toBe(1)
	})

	it('binds what a path reached in the body beside it, for both to refer to', () => {
		const src = '{a = (paint (dot [1 2] 5) "red" 9) b = (paint (dot [(+ ../../../../a/shape:/radius: 1) 4] 5) "red" 9)}'
		const next = up(src, ['a', 'b'])!
		expect(print(next)).toBe(
			'{madeRadius = 5 made = (=> [center: _] (paint (dot center madeRadius) "red" 9)) a = (made [1 2]) b = (made [(+ madeRadius 1) 4])}'
		)
		expect(valueIn(next, 'b')).toEqual(valueIn(parse(src), 'b'))
	})

	it('leaves as a parameter what a path reached that has parameters in it', () => {
		const src = '{a = (paint (dot [1 2] 5) "red" 9) b = (paint (dot [3 4] 5) "red" 9) c = ./a/shape:}'
		const next = up(src, ['a', 'b'])!
		expect(print(next)).toBe(
			'{made = (=> [shape: _] (paint shape "red" 9)) a = (made (dot [1 2] 5)) b = (made (dot [3 4] 5)) c = ./a/shape:}'
		)
		expect(valueIn(next, 'c')).toEqual(valueIn(parse(src), 'c'))
	})

	it('has a path out of an argument climb as far as it now has to', () => {
		const src = '{x = 7 a = (paint (dot [../../../x 2] 5) "red" 9) b = (paint (dot [3 4] 5) "red" 9)}'
		const next = up(src, ['a', 'b'])!
		expect(print(next)).toContain('a = (made [/x 2])')
		expect(valueIn(next, 'a')).toEqual(valueIn(parse(src), 'a'))
	})

	it('has a name that means something else where the body is be a parameter', () => {
		const src = '{main = [x = 7 a = (dot [x 2] 5) b = (dot [x 4] 5)]}'
		const next = up(src, ['a', 'b'])!
		expect(print(next)).toBe('{made = (=> [center: _] (dot center 5)) main = [x = 7 a = (made [x 2]) b = (made [x 4])]}')
	})

	it('names parameters apart, and from what the body refers to', () => {
		const src = '{center = 1 a = (dot [center 2] 5) b = (dot [center 4] 6)}'
		expect(print(up(src, ['a', 'b'])!)).toContain('made = (=> [center2: _ radius: number] (dot [center center2] radius))')
	})

	it('is nothing where they say the same, or nothing in common, or the name is taken', () => {
		expect(up('{a = (dot [1 2] 5) b = (dot [1 2] 5)}', ['a', 'b'])).toBeNull()
		expect(up('{a = (dot [1 2] 5) b = "b"}', ['a', 'b'])).toBeNull()
		expect(up('{a = (dot [1 2] 5) b = (dot [3 4] 5)}', ['a', 'b'], 'a')).toBeNull()
	})
})

describe('partiallyApplied', () => {
	/** The call bound as `a`, with the arguments at `holes` left to be given. */
	const applied = (src: string, holes: readonly number[], name = 'made'): string | null => {
		const root = parse(src) as LetAST
		const next = partiallyApplied(root, env, root.bindings.find(([bound]) => bound === 'a')![1], holes, name)
		return next === null ? null : print(next)
	}

	it('has one argument be what a function is given, written as %, with the rest said in it', () => {
		expect(applied('{a = (+ 1 2 3)}', [0])).toBe('{made = #(+ % 2 3) a = (made 1)}')
		expect(applied('{a = (+ 1 2 3)}', [2])).toBe('{made = #(+ 1 2 %) a = (made 3)}')
	})

	it('has several be its parameters, in the order they were given', () => {
		expect(applied('{a = (+ 1 2 3)}', [2, 0])).toBe('{made = (=> [x: number y: number] (+ x 2 y)) a = (made 1 3)}')
	})

	it('calls a parameter what the function called calls it, apart from what is written there', () => {
		expect(applied('{a = (dot [1 2] 3)}', [0, 1])).toBe('{made = (=> [center: _ radius: number] (dot center radius)) a = (made [1 2] 3)}')
		expect(applied('{radius = 3 a = (paint (dot [1 2] radius) "red" 2)}', [1, 2])).toBe(
			'{radius = 3 made = (=> [fill: string width: number] (paint (dot [1 2] radius) fill width)) a = (made "red" 2)}'
		)
	})

	it('names the parameter where % is written already, as that is of another function', () => {
		expect(applied('{a = (+ 1 (#(* % 2) 3))}', [0])).toBe('{made = (=> [x: number] (+ x (#(* % 2) 3))) a = (made 1)}')
	})

	it('comes to what it came to', () => {
		const root = parse('{k = 10 a = (+ 1 k 3)}') as LetAST
		const next = partiallyApplied(root, env, root.bindings[1]![1], [0, 2], 'made')!
		expect(valueIn(next, 'a')).toBe(valueIn(root, 'a'))
	})

	it('goes ahead of all a vector holds', () => {
		const root = parse('[a = (+ 1 2 3)]') as never as LetAST
		const call = (root as never as { elements: readonly AST[] }).elements[0]!
		expect(print(partiallyApplied(root, env, withoutMeta(call), [0], 'made')!)).toBe('[made = #(+ % 2 3) a = (made 1)]')
	})

	it('is nothing for what is no call, for no argument or one that is not there, or for a name that is taken', () => {
		expect(applied('{a = 5}', [0])).toBeNull()
		expect(applied('{a = (+ 1 2)}', [])).toBeNull()
		expect(applied('{a = (+ 1 2)}', [2])).toBeNull()
		expect(applied('{a = (+ 1 2)}', [0, 0])).toBeNull()
		expect(applied('{a = (+ 1 2)}', [0], 'a')).toBeNull()
	})
})
