import { buildPrelude, evaluate, isIO, parse, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { actionCall } from './actionCall'
import { actionsFrame, actionValues } from './actionValues'
import { cardsOf, withActionAdded } from './cards'
import { withGraphics } from './graphics'
import { parse as program } from './program.testing'

const TOAST = [{ name: 'message' }, { name: 'icon', optional: true }]

describe('an action as it is written', () => {
	it('is a call of what it goes by, with what it is given as it is written', () => {
		expect(print(actionCall('toast', TOAST, ['Saved', 'warning'])!)).toBe('(action.toast "Saved" "warning")')
		expect(print(actionCall('view_zoom_to', [{ name: 'percent' }], [50])!)).toBe('(action.viewZoomTo 50)')
	})

	it('leaves out what was left empty, and says what comes after it by name', () => {
		expect(print(actionCall('toast', TOAST, ['Saved', undefined])!)).toBe('(action.toast "Saved")')
		expect(print(actionCall('x', [{ name: 'a' }, { name: 'b', optional: true }, { name: 'c' }], [1, undefined, 3])!)).toBe('(action.x 1 c: 3)')
	})

	it('refers to a row by its name, and to any number of them as a vector', () => {
		expect(print(actionCall('file_export_svg', [{ name: 'what', many: true }], [[{ row: 'binding:a' }, { row: 'binding:b' }]])!)).toBe('(action.fileExportSvg [a b])')
		expect(print(actionCall('fit', [{ name: 'row' }], [{ row: 'binding:a' }])!)).toBe('(action.fit a)')
	})

	it('is the action itself, not yet called, while something it cannot go without is empty', () => {
		expect(print(actionCall('toast', TOAST, [undefined, 'info'])!)).toBe('action.toast')
		expect(print(actionCall('file_export_svg', [{ name: 'what', many: true }], [undefined])!)).toBe('action.fileExportSvg')
		// What can go unsaid being empty leaves it a call.
		expect(print(actionCall('toast', TOAST, ['Saved'])!)).toBe('(action.toast "Saved")')
	})

	it('is none where a row has no name of its own to go by', () => {
		expect(actionCall('fit', [{ name: 'row' }], [{ row: 'binding:a/arg0' }])).toBeNull()
		expect(actionCall('fit', [{ name: 'row' }], [{ row: 'element:0' }])).toBeNull()
	})
})

describe('an action kept in a program', () => {
	const done: [string, readonly unknown[]][] = []
	const frame = actionsFrame(withGraphics(buildPrelude()))
	frame.set(actionValues([{ id: 'toast', label: 'Show a Toast', params: TOAST }], (id, args) => done.push([id, args])))
	const { env } = frame

	it('is a row of it, put on the canvas as a card that does it', () => {
		const added = withActionAdded(program('[c = (path.circle [0 0] 10)]'), env, actionCall('toast', TOAST, ['Saved', 'info'])!, 'toast', [12.4, 30.6])!
		expect(added.row).toBe('binding:toast1')
		expect(print(added.ast).replace(/\s+/g, ' ')).toContain('toast1 = ^{canvas-at: [12 31]} (action.toast "Saved" "info")')
		const [card] = cardsOf(added.ast, env).filter(each => each.row === added.row)
		expect(card?.kind).toBe('action')
		// Nothing is done by being there: only by being run.
		expect(done).toEqual([])
		const value = card!.value
		expect(isIO(value)).toBe(true)
		if (isIO(value)) value.run()
		expect(done).toEqual([['toast', ['Saved', 'info']]])
		expect(evaluate(parse('1'), env).diagnostics).toEqual([])
	})

	it('is a card that asks for the rest first, where it is the action not yet called', () => {
		const added = withActionAdded(program('[]'), env, actionCall('toast', TOAST, [undefined])!, 'toast', [0, 0])!
		expect(print(added.ast).replace(/\s+/g, ' ')).toContain('^{canvas-at: [0 0]} action.toast')
		const [card] = cardsOf(added.ast, env)
		expect([card?.kind, card?.asks]).toEqual(['action', 'toast'])
		// One that is called says nothing of asking.
		const called = withActionAdded(program('[]'), env, actionCall('toast', TOAST, ['Saved'])!, 'toast', [0, 0])!
		expect(cardsOf(called.ast, env)[0]?.asks).toBeUndefined()
	})

	it('is not added where it comes to nothing to do', () => {
		expect(withActionAdded(program('[]'), env, parse('(+ 1 2)'), 'sum', [0, 0])).toBeNull()
	})

	it('refers to a row inside another as it is told to, by a path from the top', () => {
		const refer = (row: string) => (row === 'binding:c/arg0' ? parse('/c/center:') : null)
		expect(print(actionCall('slot_step', [{ name: 'rows', many: true }], [[{ row: 'binding:c/arg0' }]], refer)!)).toBe('(action.slotStep [/c/center:])')
		// What cannot be referred to cannot be written into a call.
		expect(actionCall('slot_step', [{ name: 'rows', many: true }], [[{ row: 'binding:c/arg9' }]], refer)).toBeNull()
	})
})
