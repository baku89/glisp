import { LetAST } from './types.js'
import { describe, expect, it } from 'vitest'

import {
	access,
	call,
	callKw,
	fn,
	letBlock,
	lit,
	meta,
	named,
	path,
	record,
	spread,
	sym,
	unquote,
	vec,
} from './build.js'
import { parse } from './parse.js'
import { print } from './print.js'
import { UNIT } from './types.js'

describe('print', () => {
	it('prints number, string, boolean, unit literals', () => {
		expect(print(lit(42))).toBe('42')
		expect(print(lit(3.14))).toBe('3.14')
		expect(print(lit('hello'))).toBe('"hello"')
		expect(print(lit(true))).toBe('true')
		expect(print(lit(false))).toBe('false')
		expect(print(lit(UNIT))).toBe('()')
	})

	it('prints every number as what reads back as that number', () => {
		for (const n of [NaN, Infinity, -Infinity, 1e21, -1e-7, 0.1, -7]) {
			const back = parse(print(lit(n)))
			expect(back.kind, String(n)).toBe('lit')
			expect(Object.is((back as { value: unknown }).value, n), String(n)).toBe(true)
		}
		// Less than nothing by nothing is nothing, written.
		expect(print(lit(-0))).toBe('0')
	})

	it('prints a name that would read as one of those numbers so that it is a name', () => {
		expect(print(sym('NaN'))).toBe('\\NaN')
		expect(print(sym('-Infinity'))).toBe('\\-Infinity')
		expect(parse('\\NaN')).toMatchObject({ kind: 'sym', name: 'NaN' })
	})

	it('escapes strings per spec', () => {
		expect(print(lit('a\nb'))).toBe('"a\\nb"')
		expect(print(lit('with "quotes"'))).toBe('"with \\"quotes\\""')
		expect(print(lit('back\\slash'))).toBe('"back\\\\slash"')
		expect(print(lit('\t'))).toBe('"\\t"')
	})

	it('prints symbols verbatim', () => {
		expect(print(sym('+'))).toBe('+')
		expect(print(sym('foo-bar'))).toBe('foo-bar')
	})

	it('prints applications', () => {
		expect(print(call(sym('+'), lit(1), lit(2)))).toBe('(+ 1 2)')
		expect(print(call(sym('f')))).toBe('(f)')
		expect(
			print(call(sym('*'), call(sym('+'), lit(1), lit(2)), lit(3)))
		).toBe('(* (+ 1 2) 3)')
	})

	it('prints applications with kwargs', () => {
		expect(
			print(callKw(sym('f'), [lit(1)], { k: lit(2), m: lit(3) }))
		).toBe('(f 1 k: 2 m: 3)')
	})

	it('prints accessor sugar', () => {
		expect(print(access(sym('point'), 'x'))).toBe('point.x')
		expect(print(access(sym('arr'), 2))).toBe('arr.2')
		// chain x.key.bar
		expect(print(access(access(sym('x'), 'key'), 'bar'))).toBe('x.key.bar')
	})

	it('prints vectors', () => {
		expect(print(vec(lit(1), lit(2), lit(3)))).toBe('[1 2 3]')
		expect(print(vec())).toBe('[]')
	})

	it('prints records (insertion order)', () => {
		expect(print(record({ x: lit(10), y: lit(20) }))).toBe('{x: 10 y: 20}')
		expect(print(record({}))).toBe('{}')
		// An empty let-block is not an empty record, and reads back as what it is.
		const empty = new LetAST([], null)
		expect(print(empty)).toBe('{()}')
		expect(parse(print(empty)).kind).toBe('let')
		expect(print(new LetAST([], null))).toBe(print(parse('{()}')))
	})

	it('prints let-blocks', () => {
		expect(
			print(
				letBlock(
					[
						['a', lit(10)],
						['b', lit(20)],
					],
					call(sym('+'), sym('a'), sym('b'))
				)
			)
		).toBe('{a = 10 b = 20 (+ a b)}')

		// no body
		expect(print(letBlock([['a', lit(10)]]))).toBe('{a = 10}')
	})

	it('prints function literals', () => {
		const ast = fn(
			[
				{ name: 'x', type: sym('number') },
				{ name: 'y', type: sym('number') },
			],
			sym('number')
		).withBody(call(sym('+'), sym('x'), sym('y')))
		expect(print(ast)).toBe('(=> [x: number y: number]: number (+ x y))')
	})

	it('prints function types (no body)', () => {
		const ast = fn([{ name: 'x', type: sym('number') }], sym('number'))
		expect(print(ast)).toBe('(=> [x: number]: number)')
	})

	it('prints generic functions', () => {
		const ast = fn([{ name: 'x', type: sym('T') }], sym('T'))
			.withGenerics('T')
			.withBody(sym('x'))
		expect(print(ast)).toBe('(=> {T} [x: T]: T x)')
	})

	it('prints variadic and optional parameters', () => {
		const ast = fn(
			[
				{ name: 'init', type: sym('number') },
				{ name: 'name', type: sym('string'), optional: true },
				{ name: 'rest', type: sym('number'), variadic: true },
			],
			sym('number')
		)
		expect(print(ast)).toBe(
			'(=> [init: number name?: string ...rest: number]: number)'
		)
	})

	it('prints paths', () => {
		expect(print(path('foo'))).toBe('./foo')
		expect(print(path('..', 'foo'))).toBe('../foo')
		expect(print(path('..', '..', 'a'))).toBe('../../a')
		expect(print(path('..', 'vec', 0))).toBe('../vec/0')
		expect(print(path())).toBe('./')
		expect(print(path('..'))).toBe('../')
	})

	it('prints ~ and spread', () => {
		expect(print(unquote(sym('x')))).toBe('~x')
		expect(print(spread(sym('xs')))).toBe('...xs')
		expect(print(spread(unquote(sym('xs'))))).toBe('...~xs')
	})

	it('spread element inside a vector', () => {
		// [x ...y]   →  VecAST([SymAST('x'), SpreadAST(SymAST('y'))])
		expect(print(vec(sym('x'), spread(sym('y'))))).toBe('[x ...y]')
		expect(
			print(vec(lit(1), spread(sym('xs')), lit(4)))
		).toBe('[1 ...xs 4]')
	})

	it('spread argument inside a call', () => {
		expect(
			print(call(sym('f'), sym('a'), spread(sym('xs')), sym('b')))
		).toBe('(f a ...xs b)')
	})

	it('prints metadata', () => {
		expect(print(meta({ label: lit('Width') }, lit(100)))).toBe(
			'^{label: "Width"} 100'
		)
	})

	it('prints metadata via fluent .meta() with auto-lit', () => {
		expect(print(lit(100).meta({ label: 'Width', default: 100 }))).toBe(
			'^{label: "Width" default: 100} 100'
		)
	})

	it('exposes .print() as a method on every AST node', () => {
		expect(lit(42).print()).toBe('42')
		expect(sym('foo').print()).toBe('foo')
		expect(call(sym('+'), lit(1), lit(2)).print()).toBe('(+ 1 2)')
		expect(vec(lit(1), lit(2)).print()).toBe('[1 2]')
		expect(record({ x: lit(10) }).print()).toBe('{x: 10}')
		expect(path('..', 'foo').print()).toBe('../foo')
	})

	it('CST round-trip: print(parse(s)) preserves whitespace and comments', () => {
		const cases = [
			'(+ 1 2)',
			'(+   1   2)',
			'[1 2 3]',
			'[1   2   3]',
			'{x: 10 y: 20}',
			'{x: 10  ; comment\n y: 20}',
			'(=> [n: number]: number (+ n 1))',
			'^{label: "x"} 100',
			'(f a: 1 b: 2)',
			"(f ~x ...~ys)",
		]
		for (const s of cases) {
			expect(parse(s).print()).toBe(s)
		}
	})

	it('CST round-trip: structural rendering kicks in after subtree replacement', () => {
		// Parsing preserves whitespace; mutating the head produces a new
		// CallAST without source, so it falls back to default formatting.
		const orig = parse('(f   x   y)')
		expect(orig.print()).toBe('(f   x   y)')
		// Build a new call with the same args but a different head — no
		// source attached, so structural rendering applies.
		const replaced = call(sym('g'), ...(orig as { args: never[] }).args)
		expect(replaced.print()).toBe('(g x y)')
	})

	it('round-trips a moderately nested expression', () => {
		// (=> [n: number]: number {a = (* n 2) (+ a 1)})
		const ast = fn(
			[{ name: 'n', type: sym('number') }],
			sym('number')
		).withBody(
			letBlock(
				[['a', call(sym('*'), sym('n'), lit(2))]],
				call(sym('+'), sym('a'), lit(1))
			)
		)
		expect(print(ast)).toBe(
			'(=> [n: number]: number {a = (* n 2) (+ a 1)})'
		)
	})
})

describe('names written with `\\`', () => {
	it('come back as they were written, wherever a name is', () => {
		for (const src of [
			'{layer\\ 1 = 10 (+ layer\\ 1 1)}',
			'{font\\ size: 12 \\1st: 2}',
			'(f a\\ b: 1)',
			'r.font\\ size',
			'./layer\\ 1/r:',
			'(=> {T\\ U} [a\\ b: number]: number a\\ b)',
			'[x\\ y = 1 \\true]',
		]) {
			expect(parse(src).printStructural(), src).toBe(src)
		}
	})

	it('are written for a name a host gives', () => {
		expect(print(sym('layer 1'))).toBe('layer\\ 1')
		expect(print(named('Circle 1', lit(1)))).toBe('Circle\\ 1 = 1')
	})
})
