import { beforeEach, describe, expect, it } from 'vitest'

import { host } from './build.js'
import { enterNode, evaluate, makeTupleType, makeTypedFn, type TypeValue, withAbstraction } from './eval.js'
import { abstract, expand, expandLadder } from './expand.js'
import { parse } from './parse.js'
import { buildPrelude } from './prelude.js'
import { print } from './print.js'
import { Session } from './session.js'
import { type AST, type Env, LetAST, LitAST } from './types.js'

describe('expand', () => {
	let session: Session
	let env: () => Env

	const define = (...sources: string[]): void => {
		for (const src of sources) session.exec(src)
	}
	const step = (src: string): string =>
		print(expand(parse(src), env()))
	const ladder = (src: string): string[] =>
		expandLadder(parse(src), env()).map(print)

	it('steps what is under metadata, which stays on it', () => {
		define('double = (=> [x: number]: number (* x 2))')
		expect(step('^{open: true} (double 3)')).toBe('^{open: true} (* 3 2)')
		const settled = parse('^{open: true} 3')
		expect(expand(settled, env())).toBe(settled)
	})

	const REPEAT =
		'repeat = (=> {T} [v: T n: number]: [...T] (? (== n 0) true [] _ [v ...(repeat v (- n 1))]))'

	beforeEach(() => {
		session = new Session(buildPrelude())
		env = () => session.env
	})

	it('puts what is used in two places in each as a node of its own, to be worked back to apart', () => {
		define('twice = (=> [x: number]: [number number] [x x])')
		const next = expand(parse('(twice 60)'), env())
		expect(print(next)).toBe('[60 60]')
		const [first, second] = (next as unknown as { elements: unknown[] }).elements
		expect(first).not.toBe(second)
	})

	describe('a path in an argument', () => {
		const lerp = 'lerp2 = (=> [a: number b: number t: number]: number (+ a (* (- b a) t)))'

		it('goes on reaching what it did, where the body puts it further in', () => {
			define(lerp)
			const src = '[c = 10 (lerp2 (+ ../c 1) (* ../c 2) 0.5)]'
			const root = parse(src)
			const call = (root as never as { elements: AST[] }).elements[1]!
			const inside = enterNode(root, env())
			const next = expand(call, inside)
			expect(print(next)).toBe('(+ (+ ../c 1) (* (- (* ../../../c 2) (+ ../../../c 1)) 0.5))')
			const rung = new (root.constructor as new (e: AST[]) => AST)([(root as never as { elements: AST[] }).elements[0]!, next])
			expect(evaluate(rung, env()).value).toEqual(evaluate(root, env()).value)
		})

		it('goes up one less where the body is the parameter itself', () => {
			define('same = (=> [x: number]: number x)')
			const root = parse('[c = 10 (same (+ ../../c 1))]')
			const call = (root as never as { elements: AST[] }).elements[1]!
			expect(print(expand(call, enterNode(root, env())))).toBe('(+ ../c 1)')
		})

		it('has what was given to a variadic parameter reach out of the vector made of it', () => {
			define('sum = (=> [...xs: number]: number (+ ...xs))')
			const root = parse('[c = 10 (sum ../c 1)]') as never as { elements: AST[]; constructor: new (e: AST[]) => AST }
			const next = expand(root.elements[1]!, enterNode(root as never, env()))
			expect(print(next)).toBe('(+ ...[../c 1])')
			expect(evaluate(new root.constructor([root.elements[0]!, next]), env()).value).toEqual([10, 11])
		})
	})

	describe('function body as the next rung', () => {
		it('leaves non-calls and host calls as fixed points', () => {
			for (const src of ['42', '(+ 1 2)', '^number 1']) {
				const ast = parse(src)
				expect(expand(ast, env())).toBe(ast)
			}
		})

		it('replaces parameters with the argument expressions', () => {
			define('sq = (=> [x: number]: number (* x x))')
			expect(step('(sq (+ 1 1))')).toBe('(* (+ 1 1) (+ 1 1))')
		})

		it('follows a chain of abstractions down to the host call', () => {
			define(
				'ellipse = (=> [c: _ r: _]: _ (path c r))',
				'circle = (=> [c: _ r: number]: _ (ellipse c [r r]))'
			)
			expect(ladder('(circle [0 0] 10)')).toEqual([
				'(circle [0 0] 10)',
				'(ellipse [0 0] [10 10])',
				'(path [0 0] [10 10])',
			])
		})

		it('binds keyword, variadic, and missing arguments', () => {
			define(
				'sub = (=> [a: number b: number]: number (- a b))',
				'sum = (=> [...xs: number]: number (+ ...xs))'
			)
			expect(step('(sub b: 1 a: 5)')).toBe('(- 5 1)')
			expect(step('(sum 1 2 3)')).toBe('(+ ...[1 2 3])')
			expect(step('(sub 7)')).toBe('(- 7 ())')
		})
	})

	describe('? at the tail of a body', () => {
		it('resolves within the step', () => {
			define('pick = (=> [b: boolean]: number (? b true 1 _ 2))')
			expect(step('(pick true)')).toBe('1')
			expect(step('(pick false)')).toBe('2')
		})

		it('steps a bare ? to its selected clause, or to unit', () => {
			expect(step('(? 1 string "s" number (+ 1 1))')).toBe('(+ 1 1)')
			expect(step('(? 1 string "s")')).toBe('()')
		})
	})

	describe('~', () => {
		it('~x forces the argument', () => {
			define('sq = (=> [x: number]: number (* ~x ~x))')
			expect(step('(sq (+ 1 1))')).toBe('(* 2 2)')
		})

		it('computes the count and keeps the base as written', () => {
			define(
				REPEAT,
				'pow = (=> [x: number a: number]: number (* ...~(repeat x a)))'
			)
			expect(ladder('(pow (+ 1 1) (+ 1 2))')).toEqual([
				'(pow (+ 1 1) (+ 1 2))',
				'(* (+ 1 1) (+ 1 1) (+ 1 1))',
			])
			expect(evaluate(parse('(pow (+ 1 1) (+ 1 2))'), env()).value).toBe(8)
		})

		it('hides recursion that the body would otherwise show', () => {
			define(
				REPEAT,
				'plainpow = (=> [x: number a: number]: number (* ...(repeat x a)))'
			)
			expect(step('(plainpow 2 3)')).toBe('(* ...(repeat 2 3))')
		})

		it('computes values that a host function needs', () => {
			define(
				'segments = (=> [r: number]: _ [[r 0] [0 (* r 2)]])',
				'shape = (=> [r: number]: _ (path ...~(segments r)))'
			)
			expect(step('(shape (+ 1 1))')).toBe('(path [(+ 1 1) 0] [0 4])')
		})

		it('waits for a clause of a nested ? to be selected', () => {
			define('f = (=> [b: boolean]: _ [(? b true ~(+ 1 1) _ 0)])')
			expect(step('(f true)')).toBe('[(? true true ~(+ 1 1) _ 0)]')
		})

		it('is transparent to evaluate, including ...~', () => {
			const value = (src: string): unknown => evaluate(parse(src), env()).value
			expect(value('~(+ 1 1)')).toBe(2)
			expect(value('[0 ...~[1 2] 3]')).toEqual([0, 1, 2, 3])
			expect(value('(+ ...~[1 2])')).toBe(3)
			expect(value('{a: 1 ...~{b: 2}}')).toEqual({ a: 1, b: 2 })
		})

		it('is transparent to paths', () => {
			expect(evaluate(parse('[10 ~./0]'), env()).value).toEqual([10, 10])
		})

		it('leaves a call unexpanded when ~ recurses without end', () => {
			define('loop = (=> [x: number]: number [~(loop x)])')
			const ast = parse('(loop 1)')
			expect(expand(ast, env())).toBe(ast)
		})
	})

	describe('a host function that says how it expands', () => {
		it('expands ** to * for a small whole exponent', () => {
			expect(ladder('(** (+ 1 1) (+ 1 2))')).toEqual([
				'(** (+ 1 1) (+ 1 2))',
				'(* (+ 1 1) (+ 1 1) (+ 1 1))',
			])
			expect(step('(** 2 0)')).toBe('(*)')
			expect(step('(** 2 1)')).toBe('(* 2)')
			expect(step('(** base: 2 exp: 2)')).toBe('(* 2 2)')
		})

		it('has no next rung otherwise', () => {
			for (const src of ['(** 2 0.5)', '(** 2 -1)', '(** 2 1000)', '(** 2)', '(** 2 "a")', '(** ...[2 3])']) {
				const ast = parse(src)
				expect(expand(ast, env()), src).toBe(ast)
			}
		})

		it('agrees with evaluate on every rung', () => {
			for (const src of ['(** (+ 1 1) (+ 1 2))', '(** 2 0)', '(** 3 1)']) {
				const value = evaluate(parse(src), env()).value
				for (const rung of expandLadder(parse(src), env())) {
					expect(evaluate(rung, env()).value, rung.print()).toBe(value)
				}
			}
		})

		it('keeps its meaning when the caller shadows *', () => {
			define('* = (=> [a: number b: number]: number 0)')
			const next = expand(parse('(** 2 3)'), env())
			expect(next.print()).toBe('(<host-fn> 2 2 2)')
			expect(evaluate(next, env()).value).toBe(8)
		})

		it('works inside ~, and through a function', () => {
			define('cube = (=> [x: number]: number (** x 3))')
			expect(ladder('(cube (+ 1 1))')).toEqual([
				'(cube (+ 1 1))',
				'(** (+ 1 1) 3)',
				'(* (+ 1 1) (+ 1 1) (+ 1 1))',
			])
			define('f = (=> [x: number]: number [~(** x 2)].0)')
			expect(evaluate(parse('(f 3)'), env()).value).toBe(9)
		})
	})

	describe('moving a body to the call site', () => {
		it('keeps a shadowed free name meaning its definition', () => {
			define('sq = (=> [x: number]: number (* x x))')
			const program = parse('{* = (=> [a: number b: number]: number 0) (sq 3)}')
			const inner = new Session(env())
			inner.setBinding('*', parse('(=> [a: number b: number]: number 0)'))
			const next = expand(parse('(sq 3)'), inner.env)
			expect(evaluate(next, inner.env).value).toBe(9)
			expect(evaluate(program, env()).value).toBe(9)
		})

		it('renames a binder that would capture an argument', () => {
			define('g = (=> [x: number]: number {y = 1 (+ x y)})')
			define('y = 100')
			const next = expand(parse('(g y)'), env())
			expect(print(next)).toBe('{y_1 = 1 (+ y y_1)}')
			expect(evaluate(next, env()).value).toBe(101)
		})

		it('does not replace a name rebound in the body', () => {
			define('h = (=> [x: number]: number {x = 2 x})')
			expect(step('(h 1)')).toBe('{x = 2 x}')
		})

		it('keeps inner function parameters apart', () => {
			define('o = (=> [x: number]: _ (+ x ((=> [x: number]: number x) 99)))')
			expect(step('(o 7)')).toBe('(+ 7 ((=> [x: number]: number x) 99))')
		})
	})

	describe('ladder', () => {
		it('agrees with evaluate on every rung', () => {
			define(
				REPEAT,
				'pow = (=> [x: number a: number]: number (* ...~(repeat x a)))'
			)
			const rungs = expandLadder(parse('(pow 2 3)'), env())
			for (const rung of rungs) {
				expect(evaluate(rung, env()).value).toBe(8)
			}
		})

		it('respects maxSteps', () => {
			define('double = (=> [n: number]: number (+ n n))')
			const rungs = expandLadder(parse('(double 7)'), env(), { maxSteps: 0 })
			expect(rungs).toHaveLength(1)
		})
	})

	describe('a name', () => {
		const scope = (src: string) => {
			const session = new Session(buildPrelude())
			session.setAst(parse(src) as LetAST)
			return session.env
		}

		it('steps to what it is bound to', () => {
			expect(print(expand(parse('b'), scope('{a = 1 b = (+ a 1)}')))).toBe('(+ a 1)')
			expect(print(expand(parse('a'), scope('{a = 1}')))).toBe('1')
		})

		it('goes down the ladder from there', () => {
			const env = scope('{a = 2 b = a sq = (=> [x: number]: number (* x x)) c = (sq b)}')
			expect(expandLadder(parse('c'), env).map(print)).toEqual(['c', '(sq b)', '(* b b)'])
		})

		it('keeps what the expression means, where a name is shadowed', () => {
			const env = scope('{a = 1 b = a}')
			const inner: Env = {
				ast: new LetAST([], null),
				parent: env,
				bindings: new Map([['a', { ast: new LitAST(2), env }]]),
			}
			const next = expand(parse('b'), inner)
			expect(print(next)).toBe('1')
			expect(evaluate(next, inner).value).toBe(evaluate(parse('b'), inner).value)
		})

		it('leaves the metadata of the binding behind', () => {
			const env = scope('{a = ^{label: "A"} (+ 1 2)}')
			expect(print(expand(parse('a'), env))).toBe('(+ 1 2)')
			expect(print(expand(parse('pi'), buildPrelude()))).toBe(String(Math.PI))
		})

		it('agrees with evaluating it', () => {
			const env = scope('{a = 3 b = (* a 2)}')
			expect(evaluate(expand(parse('b'), env), env).value).toBe(6)
		})

		it('is a fixed point with no expression to go to', () => {
			const env = scope('{p = {q = 1} r = ./p/q}')
			for (const src of ['map', 'nope', 'r']) {
				const name = parse(src)
				expect(expand(name, env)).toBe(name)
			}
			const self = parse('a')
			const loop = scope('{a = a}')
			expect(expand(self, loop)).toBe(self)
		})
	})
})

describe('abstract', () => {
	const num = evaluate(parse('number'), buildPrelude()).value as TypeValue
	const numbers = makeTupleType([num, num])
	/** `(both x)` is `[x x]`, and `(pair [a b])` is `[a b]`, which is `(both a)` where `a` is `b`. */
	const both = makeTypedFn([num], numbers, x => [x, x], ['x'])
	const pair = withAbstraction(
		makeTypedFn([numbers], numbers, v => v, ['v']),
		([v], { call }) => {
			const written = v?.kind === 'vec' ? v.elements : []
			// One that is not as it says, to be left out for coming to something else.
			return written.length === 2 ? [call('both', both, [written[0]!]), call('both', both, [new LitAST(99)])] : []
		}
	)
	const env: Env = { ast: new LetAST([], null), parent: buildPrelude(), bindings: new Map([['both', { ast: host(both), env: null }], ['pair', { ast: host(pair), env: null }]]) }
	const ups = (src: string, row = 'r') => {
		const root = parse(src) as LetAST
		const inside = enterNode(root, env)
		const at = root.bindings.find(([name]) => name === row)![1]
		return abstract(at, inside).map(print)
	}

	it('is what the host function says, each that comes to the same', () => {
		expect(ups('{r = (pair [3 3])}')).toEqual(['(both 3)'])
		expect(ups('{r = (pair [3 4])}')).toEqual([])
	})

	it('has a path in what is passed along go on reaching what it did, from where it is now', () => {
		expect(ups('{w = 3 r = (pair [../../w ../../w])}')).toEqual(['(both ../w)'])
	})

	it('has what refers to something else in the call be what that comes to, as there is nothing there to refer to', () => {
		expect(ups('{r = (pair [3 ./0])}')).toEqual(['(both 3)'])
	})

	it('is nothing for what says nothing of it', () => {
		expect(ups('{r = (both 3)}')).toEqual([])
		expect(ups('{r = [3 3]}')).toEqual([])
	})
})
