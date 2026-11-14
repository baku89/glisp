import { describe, expect, it } from 'vitest'

import { evaluate } from './eval.js'
import { promoted, withoutParameter, withParameter, withParameterRenamed } from './parameters.js'
import { parse } from './parse.js'
import { buildPrelude } from './prelude.js'
import { print } from './print.js'
import { type AST, type FnAST, LetAST, withoutMeta } from './types.js'

const env = buildPrelude()

const fnOf = (root: AST, name = 'f'): FnAST => withoutMeta((root as LetAST).bindings.find(([bound]) => bound === name)![1]) as FnAST

/** The first node in `ast` that is written as `source`. */
function find(ast: AST, source: string): AST {
	let found: AST | null = null
	const go = (node: AST): void => {
		if (found !== null) return
		if (print(node) === source) {
			found = node
			return
		}
		const inner = node.kind === 'meta' ? [node.expr] : node.kind === 'fn' ? (node.body ? [node.body] : []) : node.kind === 'call' ? [node.head, ...node.args, ...(node.kwargs?.values() ?? [])] : node.kind === 'vec' ? node.elements : node.kind === 'let' ? [...node.bindings.map(([, value]) => value), ...(node.body ? [node.body] : [])] : []
		inner.forEach(go)
	}
	go(ast)
	return found!
}

const value = (root: AST | null, name: string): unknown => evaluate(new LetAST((root as LetAST).bindings, parse(name)), env).value

describe('a parameter declared', () => {
	it('is one more that the function takes, which each call gives', () => {
		const root = parse('{f = (=> [] (* 2 3)) a = (f) b = [(f) 1]}')
		const next = withParameter(root, env, fnOf(root), 'size', parse('number'), parse('10'))!
		expect(print(next)).toBe('{f = (=> [size: number] (* 2 3)) a = (f 10) b = [(f 10) 1]}')
	})

	it('goes after those every call gives, before one a call can leave out', () => {
		const root = parse('{f = (=> [x: number y?: number] x) a = (f 1) b = (f 1 2)}')
		const next = withParameter(root, env, fnOf(root), 'z', parse('number'), parse('0'))!
		expect(print(next)).toBe('{f = (=> [x: number z: number y?: number] x) a = (f 1 0) b = (f 1 0 2)}')
	})

	it('is given in a call inside another function, and in one the function makes of itself', () => {
		const root = parse('{f = (=> [n: number] (? (< n 1) 0 _ (f (- n 1)))) g = (=> [m: number] (f m)) a = (g 2)}')
		const next = withParameter(root, env, fnOf(root), 'k', parse('number'), parse('5'))!
		expect(print(next)).toBe('{f = (=> [n: number k: number] (? (< n 1) 0 _ (f (- n 1) 5))) g = (=> [m: number] (f m 5)) a = (g 2)}')
	})

	it('is nothing if it is a parameter already, or what the body refers to, or no name', () => {
		const root = parse('{w = 2 f = (=> [x: number] (* x w)) a = (f 1)}')
		expect(withParameter(root, env, fnOf(root), 'x', parse('number'), parse('0'))).toBeNull()
		expect(withParameter(root, env, fnOf(root), 'w', parse('number'), parse('0'))).toBeNull()
		expect(withParameter(root, env, fnOf(root), 'size:', parse('number'), parse('0'))).toBeNull()
	})

	it('leaves a call to something else of the same name where it is', () => {
		const root = parse('{f = (=> [] 1) a = (f) b = {f = (=> [] 2) (f)}}')
		const next = withParameter(root, env, fnOf(root), 'p', parse('number'), parse('0'))!
		expect(print(next)).toBe('{f = (=> [p: number] 1) a = (f 0) b = {f = (=> [] 2) (f)}}')
	})
})

describe('what is written in the body, made a parameter', () => {
	it('is the parameter there, and what each call gives, which comes to the same', () => {
		const root = parse('{f = (=> [] (* 2 3)) a = (f) b = (+ (f) 1)}')
		const next = promoted(root, env, fnOf(root), find(fnOf(root).body!, '3'), 'size')!
		expect(print(next)).toBe('{f = (=> [size: number] (* 2 size)) a = (f 3) b = (+ (f 3) 1)}')
		for (const name of ['a', 'b']) expect(value(next, name)).toEqual(value(root, name))
	})

	it('goes after what the function takes already', () => {
		const root = parse('{f = (=> [x: number] [x 4]) a = (f 1)}')
		const next = promoted(root, env, fnOf(root), find(fnOf(root).body!, '4'), 'y')!
		expect(print(next)).toBe('{f = (=> [x: number y: number] [x y]) a = (f 1 4)}')
	})

	it('is something larger than a number as a whole, with what it refers to outside', () => {
		const root = parse('{w = 2 f = (=> [] [(* w 3) 4]) a = (f)}')
		const next = promoted(root, env, fnOf(root), find(fnOf(root).body!, '(* w 3)'), 'width')!
		expect(print(next)).toBe('{w = 2 f = (=> [width: number] [width 4]) a = (f (* w 3))}')
		expect(value(next, 'a')).toEqual([6, 4])
	})

	it('is of the type its place wants, if that is said, and of what it is otherwise: two numbers, for a pair of them', () => {
		const root = parse('{f = (=> [] [[1 2] 3]) a = (f)}')
		const pair = find(fnOf(root).body!, '[1 2]')
		expect(print(promoted(root, env, fnOf(root), pair, 'at')!)).toBe('{f = (=> [at: [number number]] [at 3]) a = (f [1 2])}')
		expect(print(promoted(root, env, fnOf(root), pair, 'at', parse('string'))!)).toBe('{f = (=> [at: string] [at 3]) a = (f [1 2])}')
	})

	it('keeps the name it had in the body, which the parameter is given there', () => {
		const root = parse('{f = (=> [] [p = 5 (+ p 1)]) a = (f)}')
		const next = promoted(root, env, fnOf(root), find(fnOf(root).body!, 'p = 5'), 'first')!
		expect(print(next)).toBe('{f = (=> [first: number] [p = first (+ p 1)]) a = (f 5)}')
		expect(value(next, 'a')).toEqual([5, 6])
	})

	it('is nothing if it refers to a parameter, or to what is around it by a path, or is all of the body', () => {
		const root = parse('{f = (=> [x: number] [(* x 2) [1 ../../0] 7]) a = (f 1)}')
		const body = fnOf(root).body!
		expect(promoted(root, env, fnOf(root), find(body, '(* x 2)'), 'y')).toBeNull()
		expect(promoted(root, env, fnOf(root), find(body, '../../0'), 'y')).toBeNull()
		expect(promoted(root, env, fnOf(root), body, 'y')).toBeNull()
		expect(promoted(root, env, fnOf(root), find(body, '7'), 'x')).toBeNull()
	})
})

describe('a parameter called something else', () => {
	it('is called that in the body and in each call that gives it by name', () => {
		const root = parse('{f = (=> [x: number y: number] (+ x {x = 1 x} y)) a = (f 1 2) b = (f 1 y: 2) c = (f x: 3 y: 4)}')
		const next = withParameterRenamed(root, env, fnOf(root), 0, 'width')!
		expect(print(next)).toBe('{f = (=> [width: number y: number] (+ width {x = 1 x} y)) a = (f 1 2) b = (f 1 y: 2) c = (f width: 3 y: 4)}')
		expect(value(next, 'c')).toEqual(value(root, 'c'))
	})

	it('is nothing if another is called that', () => {
		const root = parse('{f = (=> [x: number y: number] x) a = (f 1 2)}')
		expect(withParameterRenamed(root, env, fnOf(root), 0, 'y')).toBeNull()
	})
})

describe('a parameter taken away', () => {
	it('is no longer given by any call', () => {
		const root = parse('{f = (=> [x: number y: number] x) a = (f 1 2) b = (f 1 y: 2)}')
		expect(print(withoutParameter(root, env, fnOf(root), 1)!)).toBe('{f = (=> [x: number] x) a = (f 1) b = (f 1)}')
	})

	it('stays if the body refers to it', () => {
		const root = parse('{f = (=> [x: number y: number] x) a = (f 1 2)}')
		expect(withoutParameter(root, env, fnOf(root), 0)).toBeNull()
	})

	it('leaves a function of none', () => {
		const root = parse('{f = (=> [x: number] 5) a = (f 1)}')
		expect(print(withoutParameter(root, env, fnOf(root), 0)!)).toBe('{f = (=> [] 5) a = (f)}')
	})
})
