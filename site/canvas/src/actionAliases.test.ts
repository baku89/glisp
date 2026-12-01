import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { ACTION_ALIASES, withAliases } from './actionAliases'

const app = readFileSync(fileURLToPath(new URL('./App.vue', import.meta.url)), 'utf8')

describe('what else a thing to do is known as', () => {
	it('is found by it: a circle by the ellipse tool, a square by the rectangle', () => {
		const [group] = withAliases([
			{ id: 'tool', children: [{ id: 'tool_ellipse', perform() {} }, { id: 'tool_rect', keywords: ['own'], perform() {} }, { id: 'other', perform() {} }] },
		])
		const children = (group as { children: { id: string; keywords?: readonly string[] }[] }).children
		expect(children[0]!.keywords).toContain('circle')
		expect(children[1]!.keywords).toEqual(expect.arrayContaining(['own', 'square']))
		expect(children[2]!.keywords).toBeUndefined()
	})

	it('is said only of what there is to do', () => {
		const made = (id: string): boolean =>
			app.includes(`id: '${id}'`) ||
			(id.startsWith('tool_') && app.includes(`{ name: '${id.slice('tool_'.length)}',`))
		expect(Object.keys(ACTION_ALIASES).filter(id => !made(id))).toEqual([])
	})

	it('is said of every tool', () => {
		const listed = app.slice(app.indexOf('const TOOLS = ['), app.indexOf('] as const', app.indexOf('const TOOLS = [')))
		const tools = [...listed.matchAll(/^\t\{ name: '(\w+)', label: /gm)].map(([, name]) => `tool_${name}`)
		expect(tools.length).toBeGreaterThan(10)
		expect(tools.filter(id => !(id in ACTION_ALIASES))).toEqual([])
	})
})
