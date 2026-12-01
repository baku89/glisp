import { type AST, print } from '@glisp/lang'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { missingMenuItems, referenceMenuItems, withCopyItems } from './menu'
import type { Linker } from './selection'

const labels = (items: ReturnType<typeof withCopyItems>) =>
	items.map(item => ('label' in item ? item.label : '---'))

const noop = () => {}
const item = (label: string) => ({ label, icon: 'x', perform: noop })

describe('withCopyItems', () => {
	it('goes ahead of the group that deletes', () => {
		const items = [item('Copy'), { separator: true as const }, item('Delete')]
		expect(labels(withCopyItems(items, [item('More')]))).toEqual(['Copy', 'More', '---', 'Delete'])
	})

	it('goes last with nothing to delete', () => {
		expect(labels(withCopyItems([item('Copy')], [item('More')]))).toEqual(['Copy', 'More'])
	})

	it('goes first with only something to delete', () => {
		expect(labels(withCopyItems([item('Delete')], [item('More')]))).toEqual(['More', 'Delete'])
	})
})

describe('referenceMenuItems', () => {
	const linkerOf = (pasted: string | null, canCopy = true) => {
		const linked: [string, string][] = []
		const copied: string[] = []
		const linker: Linker = {
			can: () => true,
			link: (source, target) => void linked.push([source, target]),
			canCopy: () => canCopy,
			canExtract: () => false,
			extract: () => undefined,
			canPromote: () => false,
			promote: () => undefined,
			canAddParameter: () => false,
			addParameter: () => undefined,
			canRemoveParameter: () => false,
			removeParameter: () => undefined,
			copy: path => (copied.push(path), true),
			pasted: () => pasted,
			pasteInto: () => false,
			pasteMissing: () => true,
		}
		return { linker, linked, copied }
	}
	const perform = (items: ReturnType<typeof referenceMenuItems>, label: string) => {
		const found = items.find(i => 'label' in i && i.label === label)
		;(found as { perform(): void }).perform()
	}
	const clipboardHas = (text: string) =>
		vi.stubGlobal('navigator', { clipboard: { readText: () => Promise.resolve(text) } })
	const settled = () => new Promise(resolve => setTimeout(resolve))

	afterEach(() => vi.unstubAllGlobals())

	it('copies where it is', () => {
		const { linker, copied } = linkerOf(null)
		perform(referenceMenuItems(linker, 'binding:a/0', noop), 'Copy Reference')
		expect(copied).toEqual(['binding:a/0'])
	})

	it('offers a copy only of what a reference can reach', () => {
		expect(labels(referenceMenuItems(linkerOf(null, false).linker, 'x', noop))).toEqual(['Paste'])
	})

	it('has no paste of its own: a reference pastes as one', async () => {
		clipboardHas('./a/0')
		const { linker, linked } = linkerOf('binding:a/0')
		const pasted: AST[] = []
		perform(referenceMenuItems(linker, 'binding:b/1', code => pasted.push(code)), 'Paste')
		await settled()
		expect(linked).toEqual([['binding:b/1', 'binding:a/0']])
		expect(pasted).toEqual([])
	})

	it('pastes anything else as code', async () => {
		clipboardHas('(+ 1 2)')
		const { linker, linked } = linkerOf(null)
		const pasted: AST[] = []
		perform(referenceMenuItems(linker, 'binding:b', code => pasted.push(code)), 'Paste')
		await settled()
		expect(linked).toEqual([])
		expect(pasted.map(print)).toEqual(['(+ 1 2)'])
	})
})

describe('missingMenuItems', () => {
	it('gives it what is on the clipboard', async () => {
		vi.stubGlobal('navigator', { clipboard: { readText: () => Promise.resolve('./a/0') } })
		const asked: string[][] = []
		const linker: Linker = {
			can: () => true,
			link: noop,
			canCopy: () => false,
			copy: () => false,
			pasted: () => null,
			pasteInto: () => false,
			pasteMissing: (at, parameter, text) => (asked.push([at, parameter, text]), true),
		}
		const [paste] = missingMenuItems(linker, 'binding:b', 'fill')
		;(paste as { perform(): void }).perform()
		await new Promise(resolve => setTimeout(resolve))
		expect(asked).toEqual([['binding:b', 'fill', './a/0']])
		vi.unstubAllGlobals()
	})
})

describe('pathsTogether', () => {
	const at = (path: string) => ({ data: { path, element: null } })
	it('is only the path, unless it is one of several selected', async () => {
		const { pathsTogether } = await import('./multiInputs')
		expect(pathsTogether('a', [])).toEqual(['a'])
		expect(pathsTogether('a', [at('b'), at('c')])).toEqual(['a'])
		expect(pathsTogether('a', [at('a'), at('b')])).toEqual(['a', 'b'])
	})
	it('is at the level of the one asked of, where a vector and its numbers are both selected', async () => {
		const { pathsTogether } = await import('./multiInputs')
		const selected = [at('r/arg1/1'), at('r/arg0/0'), at('r/arg0'), at('r/arg1'), at('r/arg1/0')]
		expect(pathsTogether('r/arg1/0', selected)).toEqual(['r/arg1/1', 'r/arg0/0', 'r/arg1/0'])
		expect(pathsTogether('r/arg1', selected)).toEqual(['r/arg0', 'r/arg1'])
	})
	it('takes one number of a vector as the path under it', async () => {
		const { pathsTogether } = await import('./multiInputs')
		expect(pathsTogether('r/arg0/1', [{ data: { path: 'r/arg0', element: 1 } }, at('b')])).toEqual(['r/arg0/1', 'b'])
	})
})
