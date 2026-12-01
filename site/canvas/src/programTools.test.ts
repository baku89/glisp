import { buildPrelude, type Env, evaluate, print } from '@glisp/lang'
import { type Program } from '@glisp/tweeq/structure'
import { describe, expect, it } from 'vitest'

import { brushed, programBrush } from './brushes'
import { NO_PAINT, withGraphics } from './graphics'
import { parse } from './program.testing'
import { toolsOfProgram } from './programTools'
import { SHAPE_ATTRIBUTES } from './scene'

const env: Env = withGraphics(buildPrelude())
const program = (src: string) => parse(src) as Program

describe('a tool that a program has', () => {
	const root = program(`[
		bubble = ^{tool: {label: "Bubble" icon: "ph:chat-circle"}} (=> [at: point] (path.circle at 20))
		bar = ^{tool: true} (=> [from: point to: point] (path.line from to))
		strip = ^{tool: true} (=> [...places: point] (path.polyline ...places))
		plain = (=> [at: point] (path.circle at 5))
		numbers = ^{tool: true} (=> [n: number] (path.circle [0 0] n))
	]`)

	it('is a function said to be a tool, of places, used by how many it takes', () => {
		expect(toolsOfProgram(root, env)).toEqual([
			{ name: 'program:bubble', fn: 'bubble', label: 'Bubble', icon: 'ph:chat-circle', use: 'click' },
			{ name: 'program:bar', fn: 'bar', label: 'bar', icon: 'mdi:creation-outline', use: 'drag' },
			{ name: 'program:strip', fn: 'strip', label: 'strip', icon: 'mdi:creation-outline', use: 'places' },
		])
	})

	const context = { paint: NO_PAINT, shape: SHAPE_ATTRIBUTES, zoom: 1 }
	const drawn = (fn: string, use: 'click' | 'drag' | 'places', act: (brush: ReturnType<typeof programBrush>) => unknown) => {
		const brush = programBrush(fn, use)
		const state = act(brush)
		const next = brushed(root, env, brush, state, context, true)
		return { next, value: evaluate(next, env).diagnostics }
	}

	it('calls it with where it was clicked', () => {
		const { next, value } = drawn('bubble', 'click', b => b.release(b.press(b.start(0), [10, 20], context), [10, 20]))
		expect(value).toEqual([])
		expect(JSON.stringify(next)).toContain('bubble')
		expect(print(next)).toMatch(/\(bubble \[10 20\]\)/)
	})

	it('calls it from and to where it was dragged', () => {
		const { next } = drawn('bar', 'drag', b => b.release(b.drag(b.press(b.start(0), [0, 0], context), [50, 0]), [100, 0]))
		expect(print(next)).toMatch(/\(bar \[0 0\] \[100 0\]\)/)
	})

	it('calls it with each place it was clicked at', () => {
		const { next } = drawn('strip', 'places', b => {
			let state = b.start(0)
			for (const at of [[0, 0], [10, 0], [10, 10]] as const) state = b.release(b.press(state, [...at], context), [...at])
			return state
		})
		expect(print(next)).toMatch(/\(strip \[0 0\] \[10 0\] \[10 10\]\)/)
	})
})

