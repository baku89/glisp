import { buildPrelude, parse, resolveTypeSlot, type TypeValue } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { describeType, typeTip } from './typeTip'

const env = buildPrelude()
const type = (source: string): TypeValue => {
	const value = resolveTypeSlot(parse(source), env)
	if (value === null) throw new Error(`${source} is not a type`)
	return value
}

describe('what a type is, to someone looking', () => {
	it('is what it is called, for what has a name', () => {
		expect(describeType(type('number'), env)?.label).toBe('Number')
		expect(describeType(type('string'), env)?.label).toBe('String')
	})

	it('is what it is made of, for what has none', () => {
		expect(describeType(type('[...number]'), env)?.label).toBe('List of Number')
		expect(describeType(type('(| number string)'), env)?.label).toBe('Number or String')
		expect(describeType(type('(| "a" "b")'), env)?.label).toBe('a or b')
		expect(describeType(type('(=> [x: number] : string)'), env)).toMatchObject({ label: 'Function', doc: 'Number → String' })
	})

	it('is nothing for what is not known, and anything for what takes anything', () => {
		expect(describeType(null, env)).toBeNull()
		expect(describeType(type('_'), env)?.label).toBe('Anything')
	})

	it('is shown with what is said of the place it is at under it', () => {
		expect(typeTip(type('number'), env, 'How far.')).toMatchObject({ title: 'Number', description: 'How far.' })
		expect(typeTip(null, env, 'How far.')).toBe('How far.')
		expect(typeTip(null, env)).toBeUndefined()
		expect(typeTip(type('_'), env)).toBeUndefined()
		expect(typeTip(type('_'), env, 'Whatever it is.')).toMatchObject({ title: 'Anything', description: 'Whatever it is.' })
	})
})
