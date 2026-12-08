import { describe, expect, it } from 'vitest'

import { check } from './check.js'
import { evaluate, intType, natType, nearestIn, refinedType, toAst } from './eval.js'
import { parse } from './parse.js'
import { buildPrelude } from './prelude.js'
import { print } from './print.js'

const env = buildPrelude()
const run = (src: string) => {
	const { value, diagnostics } = evaluate(parse(src), env)
	return { value: print(toAst(value, env)), said: diagnostics.length }
}

describe('a type with a value nearest to what does not fit', () => {
	it('has a number come to the nearest whole one, with nothing to say of it', () => {
		expect(run('^int 2.5')).toEqual({ value: '3', said: 0 })
		expect(run('^int 3')).toEqual({ value: '3', said: 0 })
		expect(run('((=> [n: int]: _ n) (/ (+ 2 3) 2))')).toEqual({ value: '3', said: 0 })
		expect(run('((=> [n: number]: int (/ n 2)) 5)')).toEqual({ value: '3', said: 0 })
		expect(run('(range 0 ^int 2.5)')).toEqual({ value: '[0 1 2]', said: 0 })
	})

	it('falls back to the default for what is not of the type it narrows, or has nothing near it', () => {
		expect(run('^int "a"')).toEqual({ value: '0', said: 1 })
		// No whole number is near what is past all of them.
		expect(run('^int (** 10 400)')).toEqual({ value: '0', said: 1 })
	})

	it('brings a value into what it narrows first, and then into itself', () => {
		expect(run('^nat -2.5')).toEqual({ value: '0', said: 0 })
		expect(run('^nat 2.4')).toEqual({ value: '2', said: 0 })
		expect(run('{Even = (: int #(== 0 (mod % 2)) nearest: #(* 2 (round (/ % 2)))) [^Even 3.2 ^Even 4]}')).toEqual({ value: '[4 4]', said: 0 })
	})

	it('takes what the type it narrows brings near, if that meets it, where it says no nearest of its own', () => {
		expect(run('{Some = (: int #(>= % 1) default: 1) ^Some 2.6}')).toEqual({ value: '3', said: 0 })
		expect(run('{Some = (: int #(>= % 1) default: 1) ^Some -3}')).toEqual({ value: '1', said: 1 })
	})

	it('fits what it narrows, and what narrows it fits it', () => {
		expect(run('((=> [n: number]: _ n) ^nat 3)')).toEqual({ value: '3', said: 0 })
		expect(run('((=> [n: int]: _ n) ^nat 3)')).toEqual({ value: '3', said: 0 })
	})

	it('is not known to be wrong for an expression of the type it narrows', () => {
		expect(check(parse('{f = (=> [n: int]: _ n) x = 2.5 (f (/ x 2))}'), env)).toEqual([])
		expect(check(parse('{f = (=> [n: int]: _ n) (f "a")}'), env)).not.toEqual([])
	})

	it('is made by a host as it is written', () => {
		const sides = refinedType('sides', natType, n => (n as number) >= 3, n => Math.max(n as number, 3), 3)
		expect(nearestIn(sides, 1.2)).toEqual({ value: 3 })
		expect(nearestIn(sides, 6.5)).toEqual({ value: 7 })
		expect(nearestIn(sides, 'a')).toBeNull()
		expect(nearestIn(intType, 4)).toEqual({ value: 4 })
	})
})

describe('what has no number to come to', () => {
	const failed = (src: string) => evaluate(parse(src), env).diagnostics.map(({ message }) => message)

	it('comes to nothing, as dividing by 0 does, and says why where it is', () => {
		expect(run('(sqrt -1)')).toEqual({ value: '()', said: 1 })
		expect(failed('(sqrt -1)')).toEqual(['a negative number has no square root'])
		for (const src of ['(log 0)', '(log -1)', '(log2 0)', '(log10 -3)']) expect(failed(src), src).toEqual(['there is no logarithm of 0 or less'])
		for (const src of ['(asin 2)', '(acos -1.5)']) expect(failed(src), src).toEqual(['a sine or a cosine is from -1 to 1'])
		expect(failed('(** -8 0.5)')).toEqual(['a negative number has only whole powers'])
		// One of a vector having none, there is nothing for the whole of it.
		expect(run('(sqrt [4 -9])')).toEqual({ value: '()', said: 1 })
	})

	it('is so of anything numbers come to, with infinity among them', () => {
		for (const src of ['(- Infinity Infinity)', '(* Infinity 0)', '(+ Infinity -Infinity)', '(mod Infinity 2)', '(sin Infinity)', '(** 1 Infinity)']) {
			expect(run(src), src).toEqual({ value: '()', said: 1 })
			expect(failed(src), src).toEqual(['that comes to what is not a number'])
		}
	})

	it('falls back to what a slot starts as, so that there is something to go on with', () => {
		expect(run('^number (sqrt -1)').value).toBe('0')
		expect(run('(+ 1 (sqrt -1))').value).toBe('1')
	})

	it('is as it was where there is one, to the ends of what has one', () => {
		expect(run('(sqrt 0)')).toEqual({ value: '0', said: 0 })
		expect(run('(sqrt 16)')).toEqual({ value: '4', said: 0 })
		expect(run('(log 1)')).toEqual({ value: '0', said: 0 })
		expect(run('(asin 1)').said).toBe(0)
		expect(run('(acos -1)').said).toBe(0)
		expect(run('(** -8 3)')).toEqual({ value: '-512', said: 0 })
		expect(run('(** -8 -1)')).toEqual({ value: '-0.125', said: 0 })
		expect(run('(** 0 0)')).toEqual({ value: '1', said: 0 })
		expect(run('(- Infinity 1)')).toEqual({ value: 'Infinity', said: 0 })
	})

	it('leaves what is not a number already as it is, written or come by from outside', () => {
		expect(run('NaN')).toEqual({ value: 'NaN', said: 0 })
		expect(run('(+ 1 NaN)')).toEqual({ value: 'NaN', said: 0 })
		expect(run('(sqrt NaN)')).toEqual({ value: 'NaN', said: 0 })
		expect(run('(** NaN 2)')).toEqual({ value: 'NaN', said: 0 })
	})
})

describe('dividing by 0', () => {
	const failed = (src: string) => evaluate(parse(src), env).diagnostics.map(({ message }) => message)

	it('comes to nothing, and says so where it is divided', () => {
		expect(run('(/ 1 0)')).toEqual({ value: '()', said: 1 })
		expect(run('(/ 0)')).toEqual({ value: '()', said: 1 })
		expect(run('(/ 12 3 0 2)')).toEqual({ value: '()', said: 1 })
		expect(run('(mod 5 0)')).toEqual({ value: '()', said: 1 })
		expect(failed('(/ 1 0)')).toEqual(['cannot divide by 0'])
	})

	it('says it once, though nothing over nothing is not a number either', () => {
		expect(failed('(/ 0 0)')).toEqual(['cannot divide by 0'])
		expect(failed('(mod 0 0)')).toEqual(['cannot divide by 0'])
		expect(failed('(** 0 -1)')).toEqual(['cannot divide by 0'])
	})

	it('is as it was for anything else', () => {
		expect(run('(/ 12 3 2)')).toEqual({ value: '2', said: 0 })
		expect(run('(/ 0 5)')).toEqual({ value: '0', said: 0 })
		expect(run('(mod 5 3)')).toEqual({ value: '2', said: 0 })
	})

	it('has what takes it fall back to its own default, with nothing more to say', () => {
		expect(run('((=> [n: (: number default: 7)]: _ n) (/ 1 0))')).toEqual({ value: '7', said: 1 })
		expect(run('(+ 1 (/ 1 0))')).toEqual({ value: '1', said: 1 })
	})
})
