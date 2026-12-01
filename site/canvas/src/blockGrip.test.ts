import { buildPrelude, type Env, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { boundsOfRows, boxHandlesOf, changed, gripAt, sceneOf } from './scene'

const env: Env = withGraphics(buildPrelude())
const ROW = 'binding:a'

/** The program with the handle `find` picks taken 5 right and 5 down. */
function dragged(source: string, kind: string): string | null {
	const root = parse(source)
	const handle = gripAt(root, env, ROW)!.handles.find(handle => handle.kind === kind && handle.at !== undefined)!
	const { ast } = changed(root, env, ROW, handle.to([handle.at![0] + 5, handle.at![1] + 5], handle.at!))
	return ast === null ? null : print(ast)
}

/** The same, by the corner of the box around it that is up and to the left. */
function boxDragged(source: string): string | null {
	const root = parse(source)
	const grip = gripAt(root, env, ROW)!
	const bounds = boundsOfRows(sceneOf(root, env), [ROW])!
	const corner = boxHandlesOf(bounds, grip.box!).find(handle => handle.corner)!
	const { ast } = changed(root, env, ROW, corner.to([corner.at![0] + 5, corner.at![1] + 5], corner.at!))
	return ast === null ? null : print(ast)
}

describe('a row that is a block', () => {
	it('is taken hold of as what it comes to is: what it ends with, or the last it names', () => {
		const plain = gripAt(parse('[a = (path.circle [0 0] 10)]'), env, ROW)!
		for (const source of [
			'[a = {value = (path.circle [0 0] 10)}]',
			'[a = {r = 10 (path.circle [0 0] r)}]',
			'[a = {r = 10 c = (path.circle [0 0] r) c}]',
		]) {
			const grip = gripAt(parse(source), env, ROW)!
			expect(grip.handles.map(({ kind }) => kind)).toEqual(plain.handles.map(({ kind }) => kind))
			expect(grip.box).toBeDefined()
		}
	})

	it('has what a handle changes written inside it, where it is said', () => {
		expect(dragged('[a = {value = (path.circle [0 0] 10)}]', 'translate')).toBe('[a = {value = (path.circle [5 5] 10)}]')
		expect(dragged('[a = {r = 10 c = (path.circle [0 0] r) c}]', 'translate')).toBe('[a = {r = 10 c = (path.circle [5 5] r) c}]')
		expect(dragged('[a = {r = 10 value = (path.circle [0 0] r)}]', 'offset')).toMatch(/^\[a = \{r = 15\.8\d* value = \(path\.circle \[0 0\] r\)\}\]$/)
	})

	it('is scaled by the box around it, through what it names', () => {
		expect(boxDragged('[a = {r = 10 value = (path.circle [0 0] r)}]')).toBe('[a = {r = 7.5 value = (path.circle [2.5 2.5] r)}]')
		expect(boxDragged('[a = {o = [0 0] s = [10 20] (path.rect o s)}]')).toBe('[a = {o = [5 5] s = [5 15] (path.rect o s)}]')
		expect(boxDragged('[a = {value = (style (path.rect [0 0] [10 20]) {fill: "#f00"})}]')).toBe(
			'[a = {value = (style (path.rect [5 5] [5 15]) {fill: "#f00"})}]'
		)
	})
})
