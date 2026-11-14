import { buildPrelude, type Env, print, type TypeValue } from '@glisp/lang'
import { reach } from '@glisp/tweeq/rowsClipboard'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { numbersAt, numbersOfSnap, type Offer, offersOf } from './offers'
import { parse } from './program.testing'
import { sceneOf, snapPointsOf } from './scene'

const env: Env = withGraphics(buildPrelude())
const root = parse('{main = [r = (path.rect [10 20] [100 50]) c = (path.circle [0 0] 5)]}')
const expectedAt = (path: string) => reach(root, env, path)!.chain.at(-1)!.expected as TypeValue
const find = (offers: readonly Offer[], ...labels: string[]): Offer | undefined => {
	const [first, ...rest] = labels
	const found = offers.find(({ label }) => label === first || label.startsWith(`${first} `))
	return rest.length === 0 ? found : found && find(found.children ?? [], ...rest)
}

describe('what something pointed at offers, where it is not what is asked for', () => {
	it('has its snap points, each of whose numbers can go where a number is asked for', () => {
		const offers = offersOf(root, env, 'binding:c/arg1', 'binding:r', expectedAt('binding:c/arg1'))
		const x = find(offers, 'Snaps', 'Top Right', 'X')
		expect(x).toBeDefined()
		// Its right, which is as far along as the rect's origin and size are, together.
		expect(print(x!.written!)).toContain('c = (path.circle [0 0] (+ ../../r/origin:/0 ../../r/size:/0))')
	})

	it('has its parameters, and a place among them as a whole where a place is asked for', () => {
		const offers = offersOf(root, env, 'binding:c/arg0', 'binding:r', expectedAt('binding:c/arg0'))
		const origin = find(offers, 'Parameters', 'origin')
		expect(origin?.written).toBeDefined()
		expect(print(origin!.written!)).toMatch(/c = \(path\.circle \S*r\/origin: 5\)/)
	})

	it('offers nothing of what does not fit, as a place for a number but by its numbers', () => {
		const offers = offersOf(root, env, 'binding:c/arg1', 'binding:r', expectedAt('binding:c/arg1'))
		expect(find(offers, 'Parameters', 'origin')?.written).toBeUndefined()
		expect(find(offers, 'Parameters', 'origin', 'Y')?.written).toBeDefined()
	})
})

describe('a place pointed at where a number is asked for', () => {
	const line = parse('{main = [p = (path.polyline [-93.5 0] [-55.3 10] [20 71.9])]}')
	const at = (path: string) => reach(line, env, path)!.chain.at(-1)!.expected as TypeValue
	const labels = (offers: readonly Offer[]) => offers.map(({ label, detail }) => `${label} ${detail}`)

	it('offers its own numbers, X and Y, and not what it is a point of', () => {
		const source = 'binding:p/arg2/1'
		const offers = numbersAt(line, env, source, 'binding:p/arg1', at(source))
		expect(labels(offers)).toEqual(['X -55.3', 'Y 10'])
		expect(print(offers[1]!.written!)).toContain('[20 ../points:/1/1]')
	})

	it('offers the numbers of a point drawn, among those of what it is in', () => {
		const source = 'binding:p/arg2/1'
		const second = snapPointsOf(line, env, sceneOf(line, env)).find(({ at }) => at[0] === -55.3 && at[1] === 10)!
		const offers = numbersOfSnap(line, env, source, second, at(source))
		expect(labels(offers)).toEqual(['X -55.3', 'Y 10'])
		// A point is referred to as it is, and is no more worked out than that.
		expect(offers.some(({ expression }) => expression)).toBe(false)
	})

	it('offers nothing of a place it is in itself', () => {
		const source = 'binding:p/arg1/1'
		expect(numbersAt(line, env, source, 'binding:p/arg1', at(source))).toEqual([])
	})

	it('names what it is made of as the inspector does, and its points by their order', () => {
		const offers = offersOf(root, env, 'binding:c/arg1', 'binding:r', expectedAt('binding:c/arg1'))
		expect(find(offers, 'Parameters', 'origin', 'Y')?.detail).toBe('20')
		const points = offersOf(line, env, 'binding:p/arg2/1', 'binding:p', at('binding:p/arg2/1'))
		expect(find(points, 'Snaps', 'Point 2', 'Y')?.detail).toBe('10')
		// Where it is between two of them is.
		expect(find(points, 'Snaps', 'Middle 1')?.expression).toBe(true)
		expect(find(points, 'Snaps', 'Middle 1', 'X')?.expression).toBe(true)
		// What it takes any number of is under the parameter's name.
		expect(find(points, 'Parameters', 'points', '1', 'X')?.detail).toBe('-55.3')
	})
})
