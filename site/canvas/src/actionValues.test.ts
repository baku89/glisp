import { buildPrelude, evaluate, isIO, parse } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { actionsFrame, actionValues, nameOfAction } from './actionValues'

const ACTIONS = [
	{ id: 'file_save', label: 'Save' },
	{ id: 'file_export_svg', label: 'Export', params: [{ name: 'what', many: true }] },
]

function setUp() {
	const done: [string, readonly unknown[]][] = []
	const frame = actionsFrame(buildPrelude())
	frame.set(actionValues(ACTIONS, (id, args) => done.push([id, args])))
	return { env: frame.env, done }
}

describe('an action as a value', () => {
	it('goes by its id, written as a name', () => {
		expect(nameOfAction('file_export_svg')).toBe('fileExportSvg')
		expect(nameOfAction('preferences')).toBe('preferences')
	})

	it('is an IO where it needs nothing, which does nothing until it is run', () => {
		const { env, done } = setUp()
		const { value, diagnostics } = evaluate(parse('action.fileSave'), env)
		expect(diagnostics).toEqual([])
		expect(isIO(value)).toBe(true)
		expect(done).toEqual([])
		if (isIO(value)) value.run()
		expect(done).toEqual([['file_save', []]])
	})

	it('is a function of what it needs, which comes to an IO', () => {
		const { env, done } = setUp()
		const { value, diagnostics } = evaluate(parse('(action.fileExportSvg [1 2])'), env)
		expect(diagnostics).toEqual([])
		expect(isIO(value)).toBe(true)
		expect(done).toEqual([])
		if (isIO(value)) value.run()
		expect(done).toEqual([['file_export_svg', [[1, 2]]]])
	})

	it('is there to be named in a program, as a value like any other', () => {
		const { env, done } = setUp()
		const { value } = evaluate(parse('{save = action.fileSave save}'), env)
		expect(isIO(value)).toBe(true)
		expect(done).toEqual([])
	})

	it('is nothing until an application says what there is', () => {
		const frame = actionsFrame(buildPrelude())
		expect(evaluate(parse('action'), frame.env).value).toEqual({})
	})
})

describe('an action that can be given less than it takes', () => {
	const said = [{ id: 'toast', label: 'Show a Toast', params: [{ name: 'message' }, { name: 'icon', optional: true }] }]
	const run = (source: string) => {
		const done: [string, readonly unknown[]][] = []
		const frame = actionsFrame(buildPrelude())
		frame.set(actionValues(said, (id, args) => done.push([id, args])))
		const { value, diagnostics } = evaluate(parse(source), frame.env)
		if (isIO(value)) value.run()
		return { done, diagnostics }
	}

	it('is given what is said, and nothing for what goes unsaid, with no complaint', () => {
		expect(run('(action.toast "Saved")')).toEqual({ done: [['toast', ['Saved', undefined]]], diagnostics: [] })
		expect(run('(action.toast "Careful" "warning")').done).toEqual([['toast', ['Careful', 'warning']]])
		expect(run('(action.toast "Careful" icon: "mdi:star")').done).toEqual([['toast', ['Careful', 'mdi:star']]])
	})

	it('still needs what it cannot go without', () => {
		expect(run('(action.toast)').diagnostics.length).toBeGreaterThan(0)
	})
})

