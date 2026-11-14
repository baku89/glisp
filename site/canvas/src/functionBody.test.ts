import { buildPrelude, type Env, type LetAST, print } from '@glisp/lang'
import { afterEach, describe, expect, it } from 'vitest'

import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { parse as parsed } from '@glisp/lang'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { bounds } from 'pave/path/metrics'

import { callGoneInto, callGoneThrough, changed, diveAt, gripAt, innerPathsOf, pathOfRow, sceneOf } from './scene'

const env: Env = withGraphics(buildPrelude())

const sketch = `{myCircle = (=> [center: point] (style (path.circle center 117.9) {fill: "#a17ec0" width: 9}))
main = [
  circle1 = (myCircle [734.2 -661.4])
  circle3 = (myCircle [482.3 -481.5])
]}`
const root = parse(sketch) as LetAST
const flat = (ast: unknown): string => print(ast as LetAST).replace(/\s+/g, ' ')

describe('a call to a function written in the program', () => {
	afterEach(() => {
		callGoneInto.value = null
	})

	it('draws', () => {
		expect(sceneOf(root, env).map(({ row }) => row)).toEqual(['binding:circle3', 'binding:circle1'])
	})

	it('has the handles of its body, for what the call gives', () => {
		const grip = gripAt(root, env, 'binding:circle1')!
		expect(grip.handles.map(({ name }) => name)).toEqual(['center'])
		const center = grip.handles.find(({ at }) => at !== undefined && at[0] === 734.2 && at[1] === -661.4)!
		const next = changed(root, env, 'binding:circle1', center.to([700, -600], center.at!))
		expect(next.problem).toBeNull()
		expect(flat(next.ast)).toContain('circle1 = (myCircle [700 -600])')
		expect(flat(next.ast)).toContain('circle3 = (myCircle [482.3 -481.5])')
	})

	it('moves as a whole by what the call gives', () => {
		const grip = gripAt(root, env, 'binding:circle1')!
		const next = changed(root, env, 'binding:circle1', grip.move!([10, 20]))
		expect(flat(next.ast)).toContain('circle1 = (myCircle [744.2 -641.4])')
	})

	it('leaves what is written in the body, from outside', () => {
		const next = changed(root, env, 'binding:circle1', [{ route: [0, 1], value: 50 }])
		expect(next.ast).toBeNull()
	})

	it('is gone into by a double click, to the body of the function', () => {
		expect(innerPathsOf(root, env, 'binding:circle1')).toEqual(['binding:myCircle/body'])
		expect(diveAt(root, env, 'binding:circle1', 'binding:circle1', [])).toEqual({
			rows: ['binding:myCircle/body'],
			isolated: 'binding:myCircle',
		})
		expect(callGoneThrough(root, env, ['binding:circle1', 'binding:myCircle'])).toBe('binding:circle1')
		expect(callGoneThrough(root, env, ['binding:myCircle'])).toBeNull()
	})

	it('has the body be where the call it was gone into by has it', () => {
		const middle = () => {
			const [[left, top], [right, bottom]] = bounds(pathOfRow(root, env, 'binding:myCircle/body')!.path)
			return [Math.round((left + right) / 2), Math.round((top + bottom) / 2)]
		}
		expect(middle()).toEqual([0, 0])
		callGoneInto.value = 'binding:circle3'
		expect(middle()).toEqual([482, -481])
	})

	it('has what is written in the body changed from inside, for every call', () => {
		callGoneInto.value = 'binding:circle1'
		const grip = gripAt(root, env, 'binding:myCircle/body')!
		expect(grip.handles.map(({ name }) => name)).toEqual(['right', 'center'])
		const radius = grip.handles[0]!
		const next = changed(root, env, 'binding:myCircle/body', radius.to([784.2, -661.4], radius.at!))
		expect(next.problem).toBeNull()
		expect(flat(next.ast)).toContain('(path.circle center 50)')
		const center = changed(root, env, 'binding:myCircle/body', [{ route: [0, 0], value: [1, 2] }])
		expect(flat(center.ast)).toContain('circle1 = (myCircle [1 2])')
	})
})

describe('the body of a function, in an inspector', () => {
	it('is gone to by its key, and edited where the function is written', () => {
		const radius = reach(root, env, 'binding:myCircle/body/arg0/arg1')!
		expect(print(radius.chain.at(-1)!.ast)).toBe('117.9')
		const next = withParent(radius.chain, radius.chain.at(-1)!.replace(parsed('50')))
		expect(flat(next)).toContain('myCircle = (=> [center: point] (style (path.circle center 50) {fill: "#a17ec0" width: 9}))')
	})
})
