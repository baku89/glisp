import { existsSync, readFileSync } from 'node:fs'

import { buildPrelude, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { guideFile } from '../mcpServer'
import { withGraphics } from './graphics'
import { appliedTo, handlesAt, problemsOf, programOf } from './hostApi'
import { GUIDE_TOPICS, MCP_INSTRUCTIONS, MCP_TOOLS } from './mcpTools'
import { sceneOf } from './scene'

const env = withGraphics(buildPrelude())
const page = (topic: (typeof GUIDE_TOPICS)[number]): string => readFileSync(guideFile(topic), 'utf8')

/** The programs a page gives as ones to write, each marked `<!-- program -->` above it. */
const programsIn = (text: string): string[] =>
	[...text.matchAll(/<!-- program -->\n```glisp\n([\s\S]*?)```/g)].map(([, code]) => code!)

describe('the guide an agent reads', () => {
	it('has a page for each topic', () => {
		for (const topic of GUIDE_TOPICS) expect(existsSync(guideFile(topic)), topic).toBe(true)
	})

	it('is told of where an agent starts, and by the tool that gives it', () => {
		const guide = MCP_TOOLS.find(({ name }) => name === 'guide')!
		for (const topic of GUIDE_TOPICS) {
			expect(guide.inputSchema.properties.topic!.enum).toContain(topic)
			if (!topic.startsWith('spec-') && topic !== 'start') expect(MCP_INSTRUCTIONS).toContain(`"${topic}"`)
		}
	})

	it('names only tools that there are', () => {
		const names = new Set(MCP_TOOLS.map(({ name }) => name))
		const said = [...page('start').matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(([, name]) => name!)
		expect(said.length).toBeGreaterThan(5)
		for (const name of said) expect(names, name).toContain(name)
	})

	for (const topic of GUIDE_TOPICS.filter(topic => !topic.startsWith('spec-'))) {
		const programs = programsIn(page(topic))
		it.each(programs.map((code, i) => [i, code] as const))(`${topic}: program %i is one without problems, which draws`, (_, code) => {
			const program = programOf(code, env)
			expect(problemsOf(program, env)).toEqual([])
			expect(sceneOf(program, env).length).toBeGreaterThan(0)
		})
	}

	it('has a function with defaults added as something that draws, as it says one is', () => {
		const tag = programsIn(page('canvas')).map(code => programOf(code, env)).find(program => print(program).includes('tag = '))!
		const { ast, row } = appliedTo(tag, env, 'tag', [], [50, 60])
		expect(print(ast)).toContain('(tag [50 60] 160 40 8)')
		expect(sceneOf(ast, env).some(shape => shape.row === row)).toBe(true)
		expect(MCP_INSTRUCTIONS).toContain('default')
	})

	it('gives handles that are what it says they are', () => {
		const [disc, hand, boxed] = programsIn(page('handles')).map(code => programOf(code, env))
		expect(handlesAt(disc!, env, 'binding:a')).toMatchObject({
			handles: [
				{ kind: 'translate', at: [200, 150], argument: 0 },
				{ kind: 'arrow', at: [260, 150] },
			],
			guides: 1,
			moves: true,
		})
		expect(handlesAt(hand!, env, 'binding:a')).toMatchObject({
			handles: [{ kind: 'translate' }, { kind: 'direction', pivot: [200, 150] }],
			guides: 1,
		})
		expect(handlesAt(boxed!, env, 'binding:a')).toMatchObject({ box: true })
	})
})
