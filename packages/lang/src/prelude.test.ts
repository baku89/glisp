import { describe, expect, it } from 'vitest'

import { host, lit, meta } from './build.js'
import { Emitter, emitterSaid, evaluate, IO, isEmitter, isTypeValue, type TypeValue, typeFits, unwrapLazy } from './eval.js'
import { UNIT } from './types.js'
import { infer } from './infer.js'
import { parse } from './parse.js'
import { buildPrelude, emitterType } from './prelude.js'

describe('prelude — identities', () => {
	it('an empty arithmetic call is its identity', () => {
		const env = buildPrelude()
		const run = (src: string) => evaluate(parse(src), env)
		expect(run('(+)').value).toBe(0)
		expect(run('(*)').value).toBe(1)
		expect(run('(-)').value).toBe(0)
		expect(run('(/)').value).toBe(1)
		expect(run('(-)').diagnostics).toEqual([])
		expect(run('(- 3)').value).toBe(-3)
		expect(run('(/ 4)').value).toBe(0.25)
		expect(run('(- 10 1 2)').value).toBe(7)
		expect(run('(/ 8 2 2)').value).toBe(2)
		expect(run('(+)').diagnostics).toEqual([])
		expect(run('(+ ...[])').value).toBe(0)
		expect(run('(+ 2)').value).toBe(2)
		expect(run('(* 2 3 4)').value).toBe(24)
		expect(run('(* "a" 3)').value).toBe(3)
	})
})

describe('coerce form with %', () => {
	it('#(identity ^T %) is a function that coerces its argument', () => {
		const r = evaluate(parse('(map ["a" 1] #(identity ^number %))'), buildPrelude())
		expect(r.value).toEqual([0, 1])
	})
})

describe('prelude — primitive types', () => {
	it('binds top as `_` and bottom as `!`', () => {
		const env = buildPrelude()
		const top = evaluate(parse('_'), env).value
		expect(isTypeValue(top) && top.typeName).toBe('_')
		const bot = evaluate(parse('!'), env).value
		expect(isTypeValue(bot) && bot.typeName).toBe('!')
	})

	it('binds primitives by name', () => {
		const env = buildPrelude()
		for (const name of ['number', 'string', 'boolean', 'unit', 'IO']) {
			const v = evaluate(parse(name), env).value
			expect(isTypeValue(v) && v.typeName).toBe(name)
		}
	})
})

describe('prelude — arithmetic (variadic)', () => {
	const env = buildPrelude()

	it('- left-folds; unary negates', () => {
		expect(evaluate(parse('(- 5)'), env).value).toBe(-5)
		expect(evaluate(parse('(- 10 1 2 3)'), env).value).toBe(4)
	})

	it('/ left-folds; unary reciprocates', () => {
		expect(evaluate(parse('(/ 4)'), env).value).toBe(0.25)
		expect(evaluate(parse('(/ 100 2 5)'), env).value).toBe(10)
	})

	it('coerces non-number args via the variadic tail type', () => {
		const r = evaluate(parse('(+ 1 "str" 3)'), env)
		expect(r.value).toBe(4) // 1 + 0 (default) + 3
		expect(
			r.diagnostics.some(d => d.message.includes('type mismatch'))
		).toBe(true)
	})
})

describe('prelude — comparison (chain)', () => {
	const env = buildPrelude()

	it('< chains pairwise; zero args is true', () => {
		expect(evaluate(parse('(< 1 2 3 4)'), env).value).toBe(true)
		expect(evaluate(parse('(< 1 3 2)'), env).value).toBe(false)
		expect(evaluate(parse('(< 5)'), env).value).toBe(true) // vacuously true (no pairs)
		const r = evaluate(parse('(<)'), env)
		expect(r.value).toBe(true) // vacuously true, likewise
		expect(r.diagnostics).toEqual([])
		expect(evaluate(parse('(==)'), env).value).toBe(true)
		expect(evaluate(parse('(!= 1 2 1)'), env).value).toBe(true)
		expect(evaluate(parse('(== 1 1 2)'), env).value).toBe(false)
	})

	it('== / != chain over arbitrary values', () => {
		expect(evaluate(parse('(== 1 1 1)'), env).value).toBe(true)
		expect(evaluate(parse('(== 1 1 2)'), env).value).toBe(false)
		expect(evaluate(parse('(!= 1 2 3)'), env).value).toBe(true)
		expect(evaluate(parse('(!= 1 2 2)'), env).value).toBe(false)
	})
})

describe('prelude — higher-order functions', () => {
	const env = buildPrelude()

	it('map applies fn elementwise', () => {
		const r = evaluate(
			parse('(map [1 2 3 4] (=> [x: number]: number (* x x)))'),
			env
		)
		expect(r.value).toEqual([1, 4, 9, 16])
	})

	it('filter retains elements where pred is truthy', () => {
		const r = evaluate(
			parse('(filter [1 2 3 4 5] (=> [x: number]: boolean (> x 2)))'),
			env
		)
		expect(r.value).toEqual([3, 4, 5])
	})

	it('reduce folds left-to-right with init', () => {
		const r = evaluate(
			parse(
				'(reduce [1 2 3 4 5] 0 (=> [a: number b: number]: number (+ a b)))'
			),
			env
		)
		expect(r.value).toBe(15)
	})
})

describe('prelude — type constructors', () => {
	const env = buildPrelude()

	it('keeps what is said about each value of a union of them, which is the same type without it', () => {
		const env = buildPrelude()
		const about = evaluate(parse('(| (: "r" icon: "x") "g")'), env).value as TypeValue
		const { shape } = unwrapLazy(about)
		if (shape.kind !== 'union') throw new Error('not a union')
		expect(shape.members[0]!.meta?.print()).toBe('{icon: "x"}')
		expect(shape.members[1]!.meta).toBeUndefined()
		expect(about.typeName).toBe('(| "r" "g")')
		expect(about.fits('g')).toBe(true)
		const plain = evaluate(parse('(| "r" "g")'), env).value as TypeValue
		expect(typeFits(about, plain) && typeFits(plain, about)).toBe(true)
	})

	it('^T v coerces an enum member through to its value', () => {
		const r = evaluate(parse('{C = (| "r" "g" "b") ^C "g"}'), env)
		expect(r.value).toBe('g')
	})

	it('^T v on a non-member falls back to the first listed value', () => {
		const r = evaluate(parse('{C = (| "r" "g" "b") ^C "purple"}'), env)
		expect(r.value).toBe('r')
		expect(
			r.diagnostics.some(d => d.message.includes("doesn't accept"))
		).toBe(true)
	})

	it('(: T pred) narrows a type, falling back to its default', () => {
		const pos = (arg: string): string =>
			`{Pos = (: number (=> [x: number]: boolean (> x 0)) default: 1) ^Pos ${arg}}`
		expect(evaluate(parse(pos('5')), env).value).toBe(5)
		const fail = evaluate(parse(pos('-3')), env)
		expect(fail.value).toBe(1) // declared default
		expect(
			fail.diagnostics.some(d => d.message.includes("doesn't accept"))
		).toBe(true)
	})
})

describe('prelude — standard library', () => {
	const env = buildPrelude()

	it('range generates ascending and descending sequences', () => {
		expect(evaluate(parse('(range 0 5)'), env).value).toEqual([0, 1, 2, 3, 4])
		expect(evaluate(parse('(range 5 0)'), env).value).toEqual([5, 4, 3, 2, 1])
	})

	it('size dispatches between vector and string', () => {
		expect(evaluate(parse('(size [1 2 3])'), env).value).toBe(3)
		expect(evaluate(parse('(size "hello")'), env).value).toBe(5)
	})

	it('++ of nothing is ()', () => {
		const r = evaluate(parse('(++)'), env)
		expect(r.value).toBe(UNIT)
		expect(r.diagnostics).toEqual([])
		expect(evaluate(parse('(++ [1])'), env).value).toEqual([1])
		expect(evaluate(parse('(++ "a")'), env).value).toBe('a')
		expect(evaluate(parse('(++ [[1]] [[2]])'), env).value).toEqual([[1], [2]])
	})

	it('++ is variadic over both vectors and strings', () => {
		expect(evaluate(parse('(++ [1 2] [3 4] [5])'), env).value).toEqual([
			1, 2, 3, 4, 5,
		])
		expect(evaluate(parse('(++ "foo" "bar")'), env).value).toBe('foobar')
	})

	it('slice over vectors and strings', () => {
		expect(
			evaluate(parse('(slice [10 20 30 40 50] 1 4)'), env).value
		).toEqual([20, 30, 40])
		expect(evaluate(parse('(slice "abcdef" 2 5)'), env).value).toBe('cde')
	})

	it('math primitives', () => {
		expect(evaluate(parse('(mod 10 3)'), env).value).toBe(1)
		expect(evaluate(parse('(** 2 10)'), env).value).toBe(1024)
		expect(evaluate(parse('(sqrt 16)'), env).value).toBe(4)
		expect(evaluate(parse('(floor 3.7)'), env).value).toBe(3)
		expect(evaluate(parse('(ceil 3.2)'), env).value).toBe(4)
		expect(evaluate(parse('pi'), env).value).toBe(Math.PI)
	})

	it('record ops', () => {
		expect(evaluate(parse('(keys {x: 1 y: 2})'), env).value).toEqual([
			'x',
			'y',
		])
		expect(evaluate(parse('(values {x: 1 y: 2})'), env).value).toEqual([
			1, 2,
		])
		expect(evaluate(parse('(merge {x: 1} {y: 2})'), env).value).toEqual({
			x: 1,
			y: 2,
		})
	})

	it('string ops', () => {
		expect(
			evaluate(parse('(starts-with "hello world" "hello")'), env).value
		).toBe(true)
		expect(evaluate(parse('(split "a,b,c" ",")'), env).value).toEqual([
			'a',
			'b',
			'c',
		])
		expect(evaluate(parse('(join ["a" "b" "c"] "-")'), env).value).toBe(
			'a-b-c'
		)
	})
})

describe('prelude — parametric IO', () => {
	it('(IO T) evaluates to a parametric type with payload T', () => {
		const env = buildPrelude()
		const r = evaluate(parse('(IO number)'), env)
		expect(isTypeValue(r.value) && r.value.typeName).toBe('(IO number)')
	})

	it('bare IO is sugar for (IO _) and is reused, parametric forms are fresh', () => {
		const env = buildPrelude()
		const bare = evaluate(parse('IO'), env).value
		const ioNum = evaluate(parse('(IO number)'), env).value
		expect(isTypeValue(bare) && bare.typeName).toBe('IO')
		expect(isTypeValue(ioNum) && ioNum.typeName).toBe('(IO number)')
		expect(bare).not.toBe(ioNum)
	})

	it('(IO number) prints as a call, so REPL output round-trips', () => {
		const env = buildPrelude()
		const r = evaluate(parse('(IO number)'), env)
		// toAst path: parametric IO → CallAST(IO, [number]) → "(IO number)"
		expect(r.diagnostics).toHaveLength(0)
	})

	it('rejects wrong arity', () => {
		const env = buildPrelude()
		const r = evaluate(parse('(IO number string)'), env)
		expect(
			r.diagnostics.some(d => d.message.includes('1 type argument'))
		).toBe(true)
	})

	it('rejects non-type arguments', () => {
		const env = buildPrelude()
		const r = evaluate(parse('(IO (+ 1 2))'), env)
		expect(
			r.diagnostics.some(d => d.message.includes('expects type arguments'))
		).toBe(true)
	})
})

describe('prelude — :type signature display via infer', () => {
	const env = buildPrelude()

	it('infer(+) reads as what it is of numbers and of vectors, with a variadic parameter', () => {
		const t = infer(parse('+'), env)
		expect(t?.typeName).toBe('(overload (=> [...xs: number]: number) (=> [...xs: [...number]]: [...number]))')
	})

	it('infer(==) returns boolean-typed predicate', () => {
		const t = infer(parse('=='), env)
		expect(t?.typeName).toBe('(=> [...xs: _]: boolean)')
	})

	it('infer of a fn literal renders its signature', () => {
		const t = infer(parse('(=> [n: number]: number (* n 2))'), env)
		expect(t?.typeName).toBe('(=> [n: number]: number)')
	})
})

describe('prelude — operator names', () => {
	const env = buildPrelude()

	it('has ** and ++ in place of pow and concat', () => {
		expect(evaluate(parse('(** 2 10)'), env).value).toBe(1024)
		expect(evaluate(parse('(++ "a" "b")'), env).value).toBe('ab')
		for (const name of ['pow', 'concat']) {
			expect(evaluate(parse(name), env).diagnostics[0]!.message).toBe(
				`unresolvable name: ${name}`
			)
		}
	})
})

describe('parameter labels', () => {
	const bindingOf = (name: string) => buildPrelude()?.bindings?.get(name)?.ast

	it('are on the definition, as metadata', () => {
		const map = bindingOf('map')
		expect(map?.kind).toBe('meta')
		if (map?.kind !== 'meta') return
		const params = map.metadata.get('params')
		expect(params?.print()).toContain('xs: {label: "Items" doc: ')
		expect(params?.print()).toContain('f: {label: "Transform" doc: ')
		expect(map.metadata.get('doc')).toBeDefined()
	})

	it('say what else the function is known as, to find it by', () => {
		const multiply = bindingOf('*')
		expect(multiply?.kind === 'meta' && multiply.metadata.get('aliases')?.print()).toBe(
			'["mul" "multiply" "times" "product"]'
		)
		const negate = bindingOf('negate')
		expect(negate?.kind === 'meta' && negate.metadata.get('aliases')?.print()).toContain('"neg"')
	})

	it('say what the function is called', () => {
		const multiply = bindingOf('*')
		expect(multiply?.kind === 'meta' && multiply.metadata.get('label')?.print()).toBe(
			'"Multiply"'
		)
	})

	it('change nothing about the function', () => {
		const r = evaluate(parse('(map [1 2] #(* % 2))'), buildPrelude())
		expect(r.value).toEqual([2, 4])
		expect(r.diagnostics).toEqual([])
	})
})

describe('and and or', () => {
	const run = (src: string) => evaluate(parse(src), buildPrelude()).value

	it('have their identities with nothing to go on', () => {
		expect(run('(and)')).toBe(true)
		expect(run('(or)')).toBe(false)
	})

	it('go through any number of them', () => {
		expect(run('(and true)')).toBe(true)
		expect(run('(and true false true)')).toBe(false)
		expect(run('(or false)')).toBe(false)
		expect(run('(or false true false)')).toBe(true)
	})

	it('take what is not a boolean as their identity', () => {
		expect(run('(and "a" true)')).toBe(true)
		expect(run('(or "a" false)')).toBe(false)
	})
})

describe('combinations', () => {
	const env = buildPrelude()
	const run = (src: string) => evaluate(parse(src), env)

	it('is every pair, each once and in the order they are in', () => {
		expect(run('(combinations [1 2 3])').value).toEqual([[1, 2], [1, 3], [2, 3]])
		expect(run('(combinations ["a" [0 1] true])').value).toEqual([['a', [0, 1]], ['a', true], [[0, 1], true]])
		expect(run('(combinations [1 2 3])').diagnostics).toEqual([])
	})

	it('is every so many of them, as `k` says', () => {
		expect(run('(combinations [1 2 3 4] 3)').value).toEqual([[1, 2, 3], [1, 2, 4], [1, 3, 4], [2, 3, 4]])
		expect(run('(combinations [1 2 3] k: 1)').value).toEqual([[1], [2], [3]])
		expect(run('(combinations [1 2] 0)').value).toEqual([[]])
		expect(run('(combinations [1 2] 3)').value).toEqual([])
		expect(run('(combinations [])').value).toEqual([])
	})

	it('goes into a function an element at a time, each by its place', () => {
		expect(run('(map (combinations [1 2 3]) #(+ %.0 %.1))').value).toEqual([3, 4, 5])
		expect(run('(map (combinations [[0 0] [1 0] [1 1]]) #[%.1 %.0])').value).toEqual([[[1, 0], [0, 0]], [[1, 1], [0, 0]], [[1, 1], [1, 0]]])
	})

	it('stops at more than anyone can wait for', () => {
		expect((run('(combinations (range 0 1000) 3)').value as unknown[]).length).toBe(100000)
	})
})

describe('negate', () => {
	it('is a number times −1', () => {
		expect(evaluate(parse('(negate 3)'), buildPrelude()).value).toBe(-3)
		expect(evaluate(parse('(map [1 -2 0] negate)'), buildPrelude()).value).toEqual([-1, 2, -0])
	})
})

describe('arithmetic on vectors', () => {
	const env = buildPrelude()
	const run = (src: string) => evaluate(parse(src), env)
	const said = (src: string) => run(src).diagnostics.map(d => d.message)

	it('works on vectors of one length, component by component', () => {
		expect(run('(+ [1 2] [3 4])').value).toEqual([4, 6])
		expect(run('(- [5 5] [1 2] [1 1])').value).toEqual([3, 2])
		expect(run('(- [5 5])').value).toEqual([-5, -5])
		expect(run('(* [1 2] [3 4])').value).toEqual([3, 8])
		expect(run('(/ [8 9] [2 3])').value).toEqual([4, 3])
		expect(run('(+ [1 2 3])').value).toEqual([1, 2, 3])
		expect(said('(+ [1 2] [3 4])')).toEqual([])
	})

	it('goes for what is of one number, too', () => {
		expect(run('(abs [-1 2])').value).toEqual([1, 2])
		expect(run('(floor [1.5 -1.5])').value).toEqual([1, -2])
		expect(run('(sqrt [4 9])').value).toEqual([2, 3])
		expect(run('(mod [5 7] [3 4])').value).toEqual([2, 3])
	})

	it('has nothing for a number with a vector, as one is not made into the other', () => {
		expect(run('(+ 1 [2 2])').value).toBe(UNIT)
		expect(said('(+ 1 [2 2])')).toEqual(['a number and a vector do not go together'])
		expect(run('(* [1 2] 2)').value).toBe(UNIT)
	})

	it('has nothing for vectors of different lengths', () => {
		expect(run('(+ [1 2] [1 2 3])').value).toBe(UNIT)
		expect(said('(+ [1 2] [1 2 3])')).toEqual(['vectors of different lengths do not go together: 2 and 3'])
	})

	it('takes a vector of numbers only', () => {
		expect(said('(+ [[1 2]] [[3 4]])').every(m => m.startsWith('type mismatch'))).toBe(true)
		expect(said('(+ ["a"] ["b"])').length).toBeGreaterThan(0)
	})

	it('is found out as it runs where the types are not known', () => {
		expect(run('{f = (=> [a: _ b: _] (+ a b)) [(f [1 2] [3 4]) (f 1 2)]}').value).toEqual([[4, 6], 3])
		expect(run('(map [[1 2] [3 4]] #(+ % [10 10]))').value).toEqual([[11, 12], [13, 14]])
	})
})

describe('an emitter', () => {
	const env = buildPrelude()
	const when = host(new Emitter('each second', next => {
		next()
		return () => {}
	}))

	it('is a value of its own type, which evaluating listens to nothing of', () => {
		let fired = 0
		const counted = host(new Emitter('counted', next => {
			fired++
			next()
			return () => {}
		}))
		const { value, diagnostics } = evaluate(counted, env)
		expect(diagnostics).toEqual([])
		expect(isEmitter(value)).toBe(true)
		expect(fired).toBe(0)
		expect(emitterType.fits(value)).toBe(true)
		expect(emitterType.fits(1)).toBe(false)
		expect(evaluate(parse('Emitter'), env).value).toBe(emitterType)
	})

	it('is what `on` says of something, for a host to find', () => {
		const said = meta({ on: when }, lit(1))
		expect(emitterSaid(said, env)?.description).toBe('each second')
		// Nothing said, or something that is no emitter, is none.
		expect(emitterSaid(lit(1), env)).toBeNull()
		expect(emitterSaid(meta({ on: lit(5) }, lit(1)), env)).toBeNull()
		expect(emitterSaid(meta({ label: lit('x') }, lit(1)), env)).toBeNull()
	})

	it('falls back to one that never fires', () => {
		let fired = false
		const stop = (emitterType.default as Emitter).subscribe(() => (fired = true))
		stop()
		expect(fired).toBe(false)
	})
})

describe('effects put together', () => {
	const env = buildPrelude()
	const log: string[] = []
	/** An effect that says `name` when it is run, and comes to `value`. */
	const saying = (name: string, value: unknown = UNIT) =>
		host(IO.returning(name, () => (log.push(name), { value, diagnostics: [] })))
	const frame = { ast: parse('{}') as never, parent: env, bindings: new Map([
		['a', { ast: saying('a', 1), env: null }],
		['b', { ast: saying('b', 2), env: null }],
		['c', { ast: saying('c', 3), env: null }],
	]) }
	/** What `source` comes to once it is run, what was done in doing it, and that nothing was before. */
	const run = (source: string) => {
		log.length = 0
		const { value, diagnostics } = evaluate(parse(source), frame)
		expect(diagnostics).toEqual([])
		expect(log).toEqual([])
		if (!(value instanceof IO)) throw new Error(`${source} is no effect`)
		const done = value.perform()
		return { value: done.value, did: [...log], description: value.description }
	}

	it('is nothing done, or nothing done that comes to a value', () => {
		expect(run('IO.none')).toMatchObject({ value: UNIT, did: [] })
		expect(run('(IO.pure 5)')).toMatchObject({ value: 5, did: [] })
	})

	it('does each in order as one, and comes to what the last does', () => {
		expect(run('(IO.seq a b c)')).toEqual({ value: 3, did: ['a', 'b', 'c'], description: 'a, then b, then c' })
		expect(run('(IO.seq)')).toMatchObject({ value: UNIT, did: [] })
	})

	it('does each in order as one, and comes to what each came to', () => {
		expect(run('(IO.all [a b c])')).toMatchObject({ value: [1, 2, 3], did: ['a', 'b', 'c'] })
		expect(run('(IO.all [])')).toMatchObject({ value: [], did: [] })
	})

	it('comes to what a function makes of what it came to, called once it is run', () => {
		expect(run('(IO.map b #(* % 10))')).toMatchObject({ value: 20, did: ['b'] })
	})

	it('goes on to the effect a function gives for what it came to', () => {
		expect(run('(IO.bind a #(IO.seq b (IO.pure (+ % 100))))')).toMatchObject({ value: 101, did: ['a', 'b'] })
		// Which one is done is chosen by what the first came to.
		expect(run('(IO.bind b #(? (> % 1) true c _ a))')).toMatchObject({ value: 3, did: ['b', 'c'] })
		// What it gives that is no effect is what it comes to.
		expect(run('(IO.bind a #(+ % 1))')).toMatchObject({ value: 2, did: ['a'] })
	})

	it('is done only when a condition holds', () => {
		expect(run('(IO.when true a)')).toMatchObject({ value: 1, did: ['a'] })
		expect(run('(IO.when false a)')).toMatchObject({ value: UNIT, did: [] })
	})

	it('still runs as any effect does, for a host that only runs it', () => {
		log.length = 0
		const { value } = evaluate(parse('(IO.seq a b)'), frame)
		expect((value as IO).run()).toEqual([])
		expect(log).toEqual(['a', 'b'])
		// One that was only said how to run comes to `()`.
		expect(new IO('plain', () => []).perform()).toEqual({ value: UNIT, diagnostics: [] })
	})

	it('says what each comes to, by its type', () => {
		const typeOf = (source: string) => infer(parse(source), frame)?.typeName
		expect(typeOf('(IO.pure 5)')).toBe('(IO number)')
		expect(typeOf('(IO.map (IO.pure 5) #(== % 5))')).toBe('(IO boolean)')
		expect(typeOf('(IO.all [(IO.pure 1) (IO.pure 2)])')).toBe('(IO [...number])')
		expect(typeOf('(IO.bind (IO.pure 5) (=> [x: number] (IO.pure "a")))')).toBe('(IO string)')
		expect(typeOf('(IO.seq a b)')).toBe('IO')
	})
})

