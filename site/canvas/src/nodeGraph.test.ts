import { buildPrelude, type Env, evaluate, LetAST, parse, print, pushLetFrame, SymAST } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import {
	blockAround,
	blockAt,
	connected,
	grown,
	HEAD,
	MORE,
	disconnected,
	graphOf,
	HEADER_HEIGHT,
	heightOf,
	inputPort,
	NODE_WIDTH,
	outputPort,
	placeOf,
	ROW_HEIGHT,
	withBlockAround,
	withBlockAt,
	withInputExtracted,
	withNode,
	withNodeOnWire,
	withNodesAt,
	withoutNodes,
	BODY,
	RESULT,
	withBodyNamed,
	RESULT_INPUT,
	withValue,
	withNodesPasted,
	ALIAS_SIZE,
	widthOf,
	withAlias,
	withAliasOnWire,
	withNodeInto,
	withNodeTaking,
} from './nodeGraph'
import { nodesGiving, nodesOnWire, nodesTaking } from './quickAdd'

const env: Env = withGraphics(buildPrelude())
const block = (source: string): LetAST => parse(source) as LetAST
/** The wires between nodes, without the one into where the graph ends. */
const within = (edges: readonly { from: string; to: string; input: string | null }[]) => edges.filter(({ to }) => to !== 'result')
const node = (source: string, key: string) => graphOf(block(source), env).nodes.find(other => other.key === key)!

describe('a let-block as a graph', () => {
	it('is titled by what it calls, or else by the type of what is written there', () => {
		const source = '{r = 64.6 c = (path.circle [0 0] r) s = "a" w = ^StrokeWidth 14 c}'
		expect(['binding:r', 'binding:c', 'binding:s', 'binding:w'].map(key => node(source, key).title)).toEqual(['Number', 'Circle', 'String', 'Stroke Width'])
	})

	it('has a node for each of what it binds, wired by what refers to what', () => {
		const { nodes, edges } = graphOf(block('{a = (+ b 1) b = 20}'), env)
		expect(nodes.map(({ key, name }) => [key, name])).toEqual([
			['binding:a', 'a'],
			['binding:b', 'b'],
			['result', null],
		])
		expect(within(edges)).toEqual([{ from: 'binding:b', to: 'binding:a', input: nodes[0]!.inputs[0]!.key }])
	})

	it('ends at a node of its own, which takes the one thing the block comes to', () => {
		const implied = graphOf(block('{a = (+ b 1) b = 20}'), env)
		expect(implied.nodes.filter(({ result }) => result).map(({ key, title }) => [key, title])).toEqual([['result', 'Result']])
		// A block that ends with what it binds last comes to that, as if it referred to it.
		expect(implied.edges.at(-1)).toEqual({ from: 'binding:b', to: RESULT, input: RESULT_INPUT })
		expect(graphOf(block('{a = (+ b 1) b = 20 a}'), env).edges.at(-1)).toEqual({ from: 'binding:a', to: RESULT, input: RESULT_INPUT })
		// What it ends with that is something of its own is a node with no name, wired into the end.
		const written = graphOf(block('{a = 10 (+ a 1)}'), env)
		expect(written.nodes.map(({ key, name, title }) => [key, name, title])).toEqual([
			['binding:a', 'a', 'Number'],
			['body', null, written.nodes[1]!.title],
			['result', null, 'Result'],
		])
		expect(written.nodes[1]!.fn).toBe('+')
		expect(written.edges).toEqual([
			{ from: 'binding:a', to: BODY, input: written.nodes[1]!.inputs[0]!.key },
			{ from: BODY, to: RESULT, input: RESULT_INPUT },
		])
		// What is only written out goes into the end as it is, to be changed there.
		expect(graphOf(block('{a = 1 5}'), env).nodes.at(-1)!.inputs[0]!.field).toMatchObject({ kind: 'number', value: 5 })
	})

	it('wants at its end what the block is wanted as, where it is', () => {
		const root = parse('[c = (style {v = (path.circle [0 0] 5)} {width: 9})]')
		const found = blockAt(root, env, 'binding:c/arg0')!
		const end = graphOf(found.block, found.env, found.expected).nodes.at(-1)!
		expect(found.expected).not.toBeNull()
		expect(end.inputs[0]!.type).toBe(found.expected)
	})

	it('says what a node calls, and what goes into it, as written or as the node it is', () => {
		const a = node('{a = (+ b 1) b = 20}', 'binding:a')
		expect(a.fn).toBe('+')
		expect(a.inputs.map(({ from, text }) => [from, text])).toEqual([
			['binding:b', null],
			[null, '1'],
		])
		expect(node('{a = (+ b 1) b = 20}', 'binding:b')).toMatchObject({ inputs: [], text: '20' })
	})

	it('wires what is referred to further in to the input that it is in', () => {
		const { edges, nodes } = graphOf(block('{a = (+ (* b 2) 1) b = 20}'), env)
		expect(within(edges)).toEqual([{ from: 'binding:b', to: 'binding:a', input: nodes[0]!.inputs[0]!.key }])
		expect(nodes[0]!.inputs[0]).toMatchObject({ from: null, text: 'Multiply' })
	})

	it('wires a node that is only another to it as a whole', () => {
		expect(within(graphOf(block('{a = b b = 20}'), env).edges)).toEqual([{ from: 'binding:b', to: 'binding:a', input: null }])
	})

	it('does not go on forever where nodes refer to each other', () => {
		expect(graphOf(block('{a = (+ b 1) b = (+ a 1)}'), env).nodes).toHaveLength(3)
	})
})

describe('where a node is', () => {
	it('is what its metadata says', () => {
		expect(node('{a = ^{graph-at: [120 40]} (+ b 1) b = 20}', 'binding:a')).toMatchObject({ at: [120, 40], placed: true })
		expect(placeOf(parse('^{label: "A"} 1'))).toBeNull()
	})

	it('is otherwise after what it is made from, with those of a column one under another', () => {
		const { nodes } = graphOf(block('{c = (+ a b) a = 1 b = 2}'), env)
		const [c, a, b] = nodes
		expect(a!.at).toEqual([0, 0])
		expect(b!.at[0]).toBe(0)
		expect(b!.at[1]).toBeGreaterThanOrEqual(heightOf(a!))
		expect(c!.at[0]).toBeGreaterThan(NODE_WIDTH)
		expect(c!.placed).toBe(false)
	})

	it('is written as metadata that says nothing to the value, and keeps what else is said', () => {
		const moved = withNodesAt(block('{a = ^{label: "A"} (+ b 1) b = 20}'), new Map([['binding:a', [10.4, 20.6]], ['binding:b', [0, 0]]]))
		expect(print(moved)).toBe('{a = ^{label: "A" graph-at: [10 21]} (+ b 1) b = ^{graph-at: [0 0]} 20}')
		expect(evaluate(moved, env).value).toBe(20)
		const again = withNodesAt(moved, new Map([['binding:a', [5, 5]]]))
		expect(print(again)).toContain('a = ^{label: "A" graph-at: [5 5]} (+ b 1)')
	})

	it('has its wires come in at each input', () => {
		const a = node('{a = ^{graph-at: [100 50]} (+ b 1) b = 20}', 'binding:a')
		const second = a.inputs[1]!.key
		expect(inputPort(a, second)).toEqual([100, 50 + HEADER_HEIGHT + ROW_HEIGHT * 1.5])
		expect(outputPort(a)).toEqual([100 + NODE_WIDTH, 50 + HEADER_HEIGHT / 2])
		expect(heightOf(a)).toBeGreaterThan(HEADER_HEIGHT + ROW_HEIGHT * 2)
	})
})

describe('editing a graph', () => {
	it('wires a node into an input by referring to it', () => {
		const from = block('{a = (+ 2 1) b = 20}')
		const input = graphOf(from, env).nodes[0]!.inputs[0]!.key
		expect(print(connected(from, env, 'binding:b', 'binding:a', input)!)).toBe('{a = (+ b 1) b = 20}')
	})

	it('wires into a node as a whole, keeping where it is', () => {
		const next = connected(block('{a = ^{graph-at: [1 2]} 5 b = 20}'), env, 'binding:b', 'binding:a', null)
		expect(print(next!)).toBe('{a = ^{graph-at: [1 2]} b b = 20}')
	})

	it('does not wire a node into what it is made from, or into itself', () => {
		const from = block('{a = (+ b 1) b = (+ 1 2)}')
		const input = graphOf(from, env).nodes[1]!.inputs[0]!.key
		expect(connected(from, env, 'binding:a', 'binding:b', input)).toBeNull()
		expect(connected(from, env, 'binding:a', 'binding:a', input)).toBeNull()
	})

	it('takes a wire off, leaving what it came to', () => {
		const from = block('{a = (+ b 1) b = 20}')
		const input = graphOf(from, env).nodes[0]!.inputs[0]!.key
		expect(print(disconnected(from, env, 'binding:a', input)!)).toBe('{a = (+ 20 1) b = 20}')
	})

	it('has the block come to a node by wiring it into where the graph ends', () => {
		expect(print(connected(block('{a = (+ b 1) b = 20}'), env, 'binding:a', RESULT, RESULT_INPUT)!)).toBe('{a = (+ b 1) b = 20 a}')
		// What it ended with that had no name is called something, and stays where it was.
		expect(print(connected(block('{a = 1 ^{graph-at: [1 2]} (+ a 2)}'), env, 'binding:a', RESULT, RESULT_INPUT, 'v')!)).toBe('{a = 1 v = ^{graph-at: [1 2]} (+ a 2) a}')
		expect(connected(block('{a = 1 (+ a 2)}'), env, 'binding:a', RESULT, RESULT_INPUT)).toBeNull()
	})

	it('wires into what the block ends with, as into any node, and gives it a name when asked', () => {
		const from = block('{a = 10 b = 3 (+ a 1)}')
		const second = graphOf(from, env).nodes.find(({ key }) => key === BODY)!.inputs[1]!.key
		expect(print(connected(from, env, 'binding:b', BODY, second)!)).toBe('{a = 10 b = 3 (+ a b)}')
		expect(print(withValue(from, env, BODY, second, 5)!)).toBe('{a = 10 b = 3 (+ a 5)}')
		expect(print(withBodyNamed(block('{a = 10 ^{graph-at: [1 2] graph-result-at: [9 9]} (+ a 1)}'), 'sum')!)).toBe('{a = 10 sum = ^{graph-at: [1 2]} (+ a 1) ^{graph-result-at: [9 9]} sum}')
		expect(withBodyNamed(block('{a = 10 a}'), 'sum')).toBeNull()
	})

	it('makes a node of what is written in an input, which then refers to it', () => {
		const from = block('{c = (path.circle [0 0] 50) c}')
		const radius = graphOf(from, env).nodes[0]!.inputs[1]!.key
		expect(print(withInputExtracted(from, env, 'binding:c', radius, 'radius1', [-280, 30])!)).toBe('{radius1 = ^{graph-at: [-280 30]} 50 c = (path.circle [0 0] radius1) c}')
		expect(print(withInputExtracted(block('{a = 1 5}'), env, RESULT, RESULT_INPUT, 'v', [0, 0])!)).toBe('{a = 1 v = ^{graph-at: [0 0]} 5 v}')
		expect(withInputExtracted(block('{a = 1 b = (+ a 2)}'), env, 'binding:b', graphOf(block('{a = 1 b = (+ a 2)}'), env).nodes[1]!.inputs[0]!.key, 'v', [0, 0])).toBeNull()
	})

	it('puts a node on a wire, which then goes through it', () => {
		const from = block('{c = (path.circle [0 0] 50) z = (path.offset c 5)}')
		const [edge] = graphOf(from, env).edges
		const next = withNodeOnWire(from, env, edge!, 'r', parse('(path.reverse (path.circle [0 0] 1))'), 0, [10, 20])!
		expect(print(next)).toBe('{c = (path.circle [0 0] 50) r = ^{graph-at: [10 20]} (path.reverse c) z = (path.offset r 5)}')
		const end = block('{c = (path.circle [0 0] 50)}')
		expect(print(withNodeOnWire(end, env, graphOf(end, env).edges[0]!, 'r', parse('(path.reverse (path.circle [0 0] 1))'), 0, [0, 0])!)).toBe('{c = (path.circle [0 0] 50) r = ^{graph-at: [0 0]} (path.reverse c) r}')
	})

	it('leaves the block coming to what was there, with the wire into its end taken off', () => {
		expect(print(disconnected(block('{a = (+ b 1) b = 20}'), env, RESULT, RESULT_INPUT)!)).toBe('{a = (+ b 1) b = 20 20}')
		expect(print(disconnected(block('{a = 1 (+ a 2)}'), env, RESULT, RESULT_INPUT, null, 'v')!)).toBe('{a = 1 v = (+ a 2) 3}')
		expect(print(withValue(block('{a = 1 5}'), env, RESULT, RESULT_INPUT, 7)!)).toBe('{a = 1 7}')
	})

	it('says where its end is by what it ends with, written out if it was not', () => {
		expect(print(withNodesAt(block('{a = 1 b = 2}'), new Map([[RESULT, [300, 40]]])))).toBe('{a = 1 b = 2 ^{graph-result-at: [300 40]} b}')
		expect(graphOf(block('{a = 1 b = 2 ^{graph-result-at: [300 40]} b}'), env).nodes.at(-1)).toMatchObject({ at: [300, 40], placed: true })
		// What ends with a node of its own says where both are: the node, and the end.
		const both = withNodesAt(block('{a = 1 (+ a 2)}'), new Map([[BODY, [10, 20]], [RESULT, [300, 40]]]))
		expect(print(both)).toBe('{a = 1 ^{graph-at: [10 20] graph-result-at: [300 40]} (+ a 2)}')
		expect(graphOf(both, env).nodes.slice(-2).map(({ at }) => at)).toEqual([[10, 20], [300, 40]])
	})

	it('adds a node without changing what the block comes to', () => {
		const next = withNode(block('{a = (+ b 1) b = 20}'), 'c', parse('3'), [40, 80])
		expect(print(next)).toBe('{a = (+ b 1) c = ^{graph-at: [40 80]} 3 b = 20}')
		expect(print(withNode(block('{a = 1 (+ a 2)}'), 'c', parse('3'), [0, 0]))).toBe('{a = 1 c = ^{graph-at: [0 0]} 3 (+ a 2)}')
	})

	it('takes nodes away, and where it ends has what the one wired into it came to', () => {
		expect(print(withoutNodes(block('{a = 1 b = 2 c = 3}'), env, ['binding:a']))).toBe('{b = 2 c = 3}')
		expect(print(withoutNodes(block('{a = 1 b = 2 c = 3}'), env, ['binding:a', 'binding:c']))).toBe('{b = 2 3}')
		expect(print(withoutNodes(block('{a = 1 b = 2 c = 3}'), env, [RESULT]))).toBe('{a = 1 b = 2 c = 3}')
		// What it ends with, as a node with no name, leaves what it came to.
		expect(print(withoutNodes(block('{a = 1 (+ a 2)}'), env, [BODY]))).toBe('{a = 1 3}')
	})

	it('leaves what a node taken away was wired into as it is, with what came into it', () => {
		expect(print(withoutNodes(block('{b = 20 v = 5 a = (+ b v)}'), env, ['binding:v']))).toBe('{b = 20 a = (+ b 5)}')
		expect(print(withoutNodes(block('{v = [1 2] a = (+ 3 v)}'), env, ['binding:v']))).toBe('{a = (+ 3 [1 2])}')
	})
})

describe('a block in a program', () => {
	const root = parse('{r = (+ 1 {x = 2 y = (* x 3)})}')
	const inputs = graphOf(root as LetAST, env).nodes[0]!.inputs
	const path = `binding:r/${inputs[1]!.key}`

	it('is found by its path, and put back there', () => {
		const found = blockAt(root, env, path)!
		expect(print(found.block)).toBe('{x = 2 y = (* x 3)}')
		const next = withBlockAt(root, env, path, withNodesAt(found.block, new Map([['binding:x', [3, 4]]])))
		expect(print(next!)).toBe('{r = (+ 1 {x = ^{graph-at: [3 4]} 2 y = (* x 3)})}')
		expect(blockAt(root, env, 'binding:r')).toBeNull()
		expect(blockAt(root, env, '')!.block).toBe(root)
	})

	it('is put around what is at a path, which it then comes to', () => {
		const next = withBlockAround(root, env, `binding:r/${inputs[0]!.key}`, 'value1')!
		expect(print(next)).toBe('{r = (+ {value1 = 1} {x = 2 y = (* x 3)})}')
		expect(evaluate(next, env).value).toBe(7)
		expect(withBlockAround(root, env, path, 'value1')).toBeNull()
	})
})

describe('what a node is of', () => {
	it('is what it comes to, and for each of what goes into it, what that wants', () => {
		const a = node('{a = (+ b 1) b = 20 c = "x"}', 'binding:a')
		expect(a.type?.typeName).toBe('number')
		expect(a.inputs.map(input => input.type?.typeName)).toEqual(['number', 'number'])
		expect(node('{a = (+ b 1) b = 20 c = "x"}', 'binding:c').type?.typeName).toBe('string')
	})

	it('is what is there, for an input that nothing says what it wants', () => {
		const made = node('{a = [1 "x"] b = 20}', 'binding:a')
		expect(made.inputs.map(input => input.type?.typeName)).toEqual(['number', 'string'])
	})

	it('has what is written out as something to change, in a node and in what goes into one', () => {
		const source = '{r = ^{graph-at: [1 2]} 64.6 w = ^StrokeWidth 14 k = "#ff0000" c = (path.circle [0 0] 50) d = (path.circle [0 0] r)}'
		expect(node(source, 'binding:r').field).toMatchObject({ kind: 'number', value: 64.6 })
		// What is taken as a type has what it is under that as what goes into it.
		expect(node(source, 'binding:w').inputs.map(input => input.field?.value)).toEqual([14])
		expect(node(source, 'binding:k').field).toMatchObject({ kind: 'color', value: '#ff0000' })
		expect(node(source, 'binding:c').inputs.map(input => input.field?.value ?? null)).toEqual([[0, 0], 50])
		expect(node(source, 'binding:d').inputs.map(input => input.field?.kind ?? null)).toEqual(['vec', null])
		const b = block(source)
		expect(print(withValue(b, env, 'binding:r', null, 7)!)).toContain('r = ^{graph-at: [1 2]} 7 w')
		expect(print(withValue(b, env, 'binding:w', node(source, 'binding:w').inputs[0]!.key, 3)!)).toContain('w = ^StrokeWidth 3')
		expect(print(withValue(b, env, 'binding:c', 'arg1', 20)!)).toContain('c = (path.circle [0 0] 20)')
		expect(withValue(b, env, 'binding:d', 'arg1', 20)).toBe(null)
		// A place is its numbers, side by side.
		expect(node(source, 'binding:c').inputs[0]!.field).toMatchObject({ kind: 'vec', value: [0, 0] })
		expect(print(withValue(b, env, 'binding:c', 'arg0', [3, 4])!)).toContain('c = (path.circle [3 4] 50)')
	})

	it('says what is neither wired nor written out by what it is, and not by how it is written', () => {
		const source = '{u = (path.unite path.empty (path.d "M0 0")) k = (+ u.0 (sin 3))}'
		expect(node(source, 'binding:u').inputs.map(input => input.chip?.label)).toEqual(['Empty', 'Path Data'])
		expect(node('{r = 5 c = (path.circle [0 0] r)}', 'binding:c').inputs.map(input => input.chip)).toEqual([null, null])
	})

	it('knows what a value that comes with a type is, and calls a parameter what a host says to', () => {
		const source = '{e = path.empty d = (path.d "M0 0")}'
		expect(node(source, 'binding:e').type?.typeName).toBe('path')
		expect(node(source, 'binding:d').inputs.map(input => [input.key, input.label])).toEqual([['arg0', 'Data']])
		expect(print(parse('(path.d d: "M0 0")'))).toBe('(path.d d: "M0 0")')
	})

	it('is found from a row that is it or is in it, the nearest first', () => {
		const root = parse('[c = (style {v = (path.circle [0 0] {r = 5})} {width: 9}) d = 1]')
		expect(blockAround(root, env, 'binding:c/arg0')).toBe('binding:c/arg0')
		expect(blockAround(root, env, 'binding:c/arg0/binding:v')).toBe('binding:c/arg0')
		expect(blockAround(root, env, 'binding:c/arg0/binding:v/arg1')).toBe('binding:c/arg0/binding:v/arg1')
		expect(blockAround(root, env, 'binding:c')).toBe(null)
		expect(blockAround(root, env, 'binding:d')).toBe(null)
	})
})

describe('nodes that are pasted', () => {
	const source = '{a = ^{graph-at: [10 20]} 1 b = ^{graph-at: [300 20]} (+ a 2) c = (* b 3) c}'
	const off = (was: readonly [number, number] | null) => (was === null ? null : ([was[0] + 24, was[1] + 24] as const))

	it('are more of the block, off of where they were, and wired to each other as what they are copies of were', () => {
		const pasted = withNodesPasted(block(source), env, 'a = ^{graph-at: [10 20]} 1\nb = ^{graph-at: [300 20]} (+ a 2)', 'binding:b', off)!
		expect(pasted.keys).toEqual(['binding:a2', 'binding:b2'])
		expect(print(pasted.block)).toBe(
			'{a = ^{graph-at: [10 20]} 1 b = ^{graph-at: [300 20]} (+ a 2) a2 = ^{graph-at: [34 44]} 1 b2 = ^{graph-at: [324 44]} (+ a2 2) c = (* b 3) c}'
		)
	})

	it('are still wired to what was not copied with them, and say nothing of where they are if they did not', () => {
		const pasted = withNodesPasted(block(source), env, 'c = (* b 3)', null, off)!
		expect(pasted.keys).toEqual(['binding:c2'])
		expect(print(pasted.block)).toContain('c2 = (* b 3)')
	})

	it('go where they are put, one by one, as copies that are dragged do', () => {
		const pasted = withNodesPasted(block(source), env, 'c = (* b 3)', 'binding:c', () => [5, 6])!
		expect(print(pasted.block)).toContain('c2 = ^{graph-at: [5 6]} (* b 3)')
	})

	it('are nothing if what is pasted binds nothing', () => {
		expect(withNodesPasted(block(source), env, '(+ 1 2)', null, off)).toBeNull()
	})
})

describe('what goes through a function that takes many kinds', () => {
	const graph = graphOf(
		parse('{p = ^point [16 28] q = ^point [1 2] sum = (+ p q) more = (+ sum [1 1]) n = (+ 1 2) more}') as LetAST,
		env
	)
	const node = (name: string) => graph.nodes.find(({ key }) => key === `binding:${name}`)!
	const point = node('p').type

	it('is what it was given, at each end of it: points added up are a point', () => {
		expect(point?.meta).toBeDefined()
		expect(node('sum').inputs.map(({ type }) => type)).toEqual([point, point])
		expect(node('sum').type).toBe(point)
	})

	it('goes on being that along the wires, to what the block comes to', () => {
		expect(node('more').inputs[0]!.type).toBe(point)
		expect(node('more').type).toBe(point)
		expect(graph.nodes.find(({ result }) => result)!.inputs[0]!.type).toBe(point)
	})

	it('is only what is written where nothing says more: numbers stay numbers', () => {
		expect(node('more').inputs[1]!.type?.meta).toBeUndefined()
		expect(node('n').type?.typeName).toBe('number')
		expect(node('n').inputs.map(({ type }) => type?.typeName)).toEqual(['number', 'number'])
	})
})

describe('a node that says where it is put in the graph', () => {
	it('gives what it was given all the same, as that is said of the node and not of what it gives', () => {
		const graph = graphOf(
			parse('{p = ^{graph-at: [0 0]} ^point [16 28] q = ^{graph-at: [0 90]} ^point [1 2] sum = ^{graph-at: [200 0]} (+ p q) sum}') as LetAST,
			env
		)
		const node = (name: string) => graph.nodes.find(({ key }) => key === `binding:${name}`)!
		const hueOf = (name: string) => print(node(name).type!.meta!.get('hue')!)
		expect(hueOf('sum')).toBe(hueOf('p'))
		expect(node('sum').inputs.map(({ type }) => print(type!.meta!.get('hue')!))).toEqual([hueOf('p'), hueOf('q')])
	})
})

describe('what goes along a wire now', () => {
	const graph = graphOf(parse('{a = 1.23456 b = (+ a 1) v = [a b] p = (path.circle [0 0] b) b}') as LetAST, env)
	const node = (name: string) => graph.nodes.find(({ key }) => key === `binding:${name}`)!

	it('is what a node comes to, written out, to a few digits', () => {
		expect(node('a').comes).toBe('1.235')
		expect(node('b').comes).toBe('2.235')
		expect(node('v').comes).toBe('[1.235 2.235]')
	})

	it('is said of what goes into a node, and of what the block comes to', () => {
		expect(node('b').inputs.map(({ comes }) => comes)).toEqual(['1.235', '1'])
		expect(graph.nodes.find(({ result }) => result)!.inputs[0]!.comes).toBe('2.235')
	})

	it('is not said of what is not written, as a path is not', () => {
		expect(node('p').comes).toBeNull()
	})
})

describe('another name for a node', () => {
	const source = '{x = 1 c = (inc x) x2 = x a = (dec x2) b = (negate x2) b}'

	it('is a dot that the wire goes through, and nothing else is', () => {
		const { nodes, edges } = graphOf(block(source), env)
		expect(nodes.filter(({ alias }) => alias).map(({ key }) => key)).toEqual(['binding:x2'])
		expect(within(edges)).toEqual(
			expect.arrayContaining([
				{ from: 'binding:x', to: 'binding:x2', input: null },
				{ from: 'binding:x2', to: 'binding:a', input: 'arg0' },
				{ from: 'binding:x2', to: 'binding:b', input: 'arg0' },
				{ from: 'binding:x', to: 'binding:c', input: 'arg0' },
			])
		)
		// A name for what is outside of the block is a node as any other, with nothing to go through it.
		expect(node('{p = pi (+ p 1)}', 'binding:p').alias).toBe(false)
	})

	it('is as small as a dot, with a wire in at one side and out at the other', () => {
		const dot = { ...node(source, 'binding:x2'), at: [100, 50] as const }
		expect([widthOf(dot), heightOf(dot)]).toEqual([ALIAS_SIZE, ALIAS_SIZE])
		expect(inputPort(dot, null)).toEqual([100, 50 + ALIAS_SIZE / 2])
		expect(outputPort(dot)).toEqual([100 + ALIAS_SIZE, 50 + ALIAS_SIZE / 2])
		expect(widthOf(node(source, 'binding:a'))).toBe(NODE_WIDTH)
	})

	it('is added for a node, or for nothing yet, which a wire is then put into', () => {
		const named = withAlias(block('{x = 1 a = (inc x) a}'), 'x2', 'binding:x', [40, 60])!
		expect(print(named)).toBe('{x = 1 x2 = ^{graph-at: [40 60]} x a = (inc x) a}')
		const empty = withAlias(block('{x = 1 x}'), 'n', null, [0, 0])!
		expect(print(empty)).toBe('{x = 1 n = ^{graph-at: [0 0]} () x}')
		expect(graphOf(empty, env).nodes.find(({ key }) => key === 'binding:n')!.alias).toBe(true)
		const wired = connected(empty, env, 'binding:x', 'binding:n', null)!
		expect(print(wired)).toBe('{x = 1 n = ^{graph-at: [0 0]} x x}')
		expect(withAlias(block('{x = 1 x}'), 'n', 'binding:zz', [0, 0])).toBeNull()
	})

	it('goes on a wire, which then goes through it', () => {
		const from = block('{x = 1 a = (inc x) a}')
		const on = withAliasOnWire(from, env, { from: 'binding:x', to: 'binding:a', input: 'arg0' }, 'x2', [10, 20])!
		expect(print(on)).toBe('{x = 1 x2 = ^{graph-at: [10 20]} x a = (inc x2) a}')
		expect(evaluate(on, env).value).toBe(2)
		const end = withAliasOnWire(block('{x = 1}'), env, { from: 'binding:x', to: RESULT, input: RESULT_INPUT }, 'out', [0, 0])!
		expect(print(end)).toBe('{x = 1 out = ^{graph-at: [0 0]} x out}')
	})
})

describe('a node added at the end of a wire being pulled', () => {
	it('takes what the wire comes from, in the argument it is for', () => {
		const next = withNodeTaking(block('{x = 1 x}'), env, 'binding:x', 'inc1', parse('(inc 0)'), 0, [5, 6])!
		expect(print(next)).toBe('{x = 1 inc1 = ^{graph-at: [5 6]} (inc x) x}')
	})

	it('goes into the input the wire was pulled back out of', () => {
		const next = withNodeInto(block('{a = (inc 0) a}'), env, 'binding:a', 'arg0', 'n', parse('7'), [1, 2])!
		expect(print(next)).toBe('{n = ^{graph-at: [1 2]} 7 a = (inc n) a}')
		expect(evaluate(next, env).value).toBe(8)
		const end = withNodeInto(block('{a = 1 a}'), env, RESULT, RESULT_INPUT, 'n', parse('7'), [1, 2])!
		expect(evaluate(end, env).value).toBe(7)
	})

	it('is of what takes what the wire carries, or gives what the input wants', () => {
		const program = parse('[a = 1]') as never
		const held = block('{n = 5 p = ^point [1 2] c = (path.circle p n) c}')
		const inside = pushLetFrame(held, env)
		const taking = (name: string) => nodesTaking(program, env, new SymAST(name), inside)
		const names = (name: string) => taking(name).map(each => each.name)
		expect(names('c')).toContain('path.offset')
		expect(names('c')).not.toContain('sin')
		expect(taking('c').find(({ name }) => name === 'style')!.arg).toBe(0)
		// In the argument that it is one of, and not only the first.
		expect(taking('n').find(({ name }) => name === 'path.circle')!.arg).toBe(1)
		// What takes many kinds takes each: numbers and vectors are added alike, and a path is not.
		for (const fn of ['+', '-', '*']) {
			expect(names('n'), fn).toContain(fn)
			expect(names('p'), fn).toContain(fn)
			expect(names('c'), fn).not.toContain(fn)
		}
		const circle = graphOf(held, env).nodes.find(({ key }) => key === 'binding:c')!
		const giving = nodesGiving(program, env, circle.type).map(({ name }) => name)
		expect(giving).toContain('path.rect')
		expect(giving).not.toContain('sin')
		expect(giving).not.toContain('value:number')
		const point = graphOf(held, env).nodes.find(({ key }) => key === 'binding:p')!
		expect(nodesGiving(program, env, point.type).map(({ name }) => name)).toEqual(expect.arrayContaining(['+', 'vec2.lerp', 'value:point']))
		// With nothing known of it, all there is.
		expect(nodesGiving(program, env, null).length).toBeGreaterThan(giving.length)
		// On a wire, what takes it and gives the same.
		const on = nodesOnWire(program, env, graphOf(held, env).nodes.find(({ key }) => key === 'binding:n')!.type!, new SymAST('n'), inside).map(({ name }) => name)
		expect(on).toEqual(expect.arrayContaining(['+', 'inc', 'abs']))
		expect(on).not.toContain('path.circle')
	})

	it('takes what the wire comes from as the first of any number, where none is written yet', () => {
		const next = withNodeTaking(block('{x = 1 x}'), env, 'binding:x', 'sum1', parse('(+)'), 0, [5, 6])!
		expect(print(next)).toBe('{x = 1 sum1 = ^{graph-at: [5 6]} (+ x) x}')
	})
})

describe('what there can be any number of', () => {
	const graph = graphOf(parse('{a = 1 b = 2 v = [a 20 (+ a b)] s = (+ a b) v}') as LetAST, env)
	const node = (name: string) => graph.nodes.find(({ key }) => key === `binding:${name}`)!

	it('is a vector, whose elements are what goes into it, and one more goes under them', () => {
		expect(node('v').vector).toBe(true)
		expect(node('v').inputs.every(({ grows }) => grows)).toBe(true)
		expect(node('v').more).not.toBeNull()
		expect(node('a').more).toBeNull()
	})

	it('is what a function takes any number of', () => {
		expect(node('s').vector).toBe(false)
		expect(node('s').inputs.every(({ grows }) => grows)).toBe(true)
		expect(node('s').more).not.toBeNull()
	})

	it('says where something is worked out where it goes in, and not where it is a node or a value', () => {
		expect(node('v').inputs.map(({ nested }) => nested)).toEqual([false, false, true])
	})

	it('is one more of, with a wire let go of where one more goes', () => {
		const block = parse('{a = 1 b = 2 v = [a] v}') as LetAST
		const next = connected(block, env, 'binding:b', 'binding:v', MORE)!
		expect(print(next)).toContain('v = [a b]')
	})

	it('is one more of as it starts, with a press', () => {
		const block = parse('{a = 1 v = [a] v}') as LetAST
		const next = grown(block, env, 'binding:v')!
		expect(evaluate(next, env).value).toHaveLength(2)
	})
})

describe('what is spread into a node', () => {
	const block = parse('{x = 2 u = [0 1 2] F = (+ x ...u) F}') as LetAST
	const node = (name: string) => graphOf(block, env).nodes.find(({ key }) => key === `binding:${name}`)!

	it('is wired from what it spreads, a line for each of it', () => {
		const spread = node('F').inputs[1]!
		expect(spread.from).toBe('binding:u')
		expect(spread.spread).toEqual(['0', '1', '2'])
		expect(heightOf(node('F'))).toBe(heightOf({ ...node('F'), inputs: [node('F').inputs[0]!, ...[1, 2, 3].map(() => ({ ...spread, spread: null }))] }))
	})

	it('still has one more to give after it', () => {
		expect(node('F').more).not.toBeNull()
		expect(print(grown(block, env, 'binding:F')!)).toContain('F = (+ x ...u 0)')
	})

	it('goes on being spread from what it is wired from now', () => {
		const next = connected(parse('{x = 2 u = [0 1 2] w = [5] F = (+ x ...u) F}') as LetAST, env, 'binding:w', 'binding:F', 'arg1')!
		expect(print(next)).toContain('F = (+ x ...w)')
	})
})

describe('a vector with nothing in it', () => {
	const node = graphOf(parse('{v = [] v}') as LetAST, env).nodes.find(({ key }) => key === 'binding:v')!

	it('is only where one more goes, with nothing written in it', () => {
		expect(node.inputs).toEqual([])
		expect(node.text).toBeNull()
		expect(node.more).not.toBeNull()
		expect(heightOf(node)).toBe(HEADER_HEIGHT + ROW_HEIGHT + (heightOf({ inputs: [], text: '' }) - HEADER_HEIGHT - ROW_HEIGHT))
	})
})

describe('what takes any number of things, with none yet', () => {
	it('says nothing more than its title and where one more goes, written with a place or not', () => {
		const nodes = graphOf(parse('{v = ^{graph-at: [0 0]} [] s = (+) v}') as LetAST, env).nodes
		for (const key of ['binding:v', 'binding:s']) {
			const node = nodes.find(other => other.key === key)!
			expect([node.text, node.chip, node.field], key).toEqual([null, null, null])
			expect(node.more, key).not.toBeNull()
		}
	})
})

describe('a vector put on a wire', () => {
	it('holds what came along it, and goes on to where it went', () => {
		const block = parse('{a = 1 s = (+ a 2) s}') as LetAST
		const edge = graphOf(block, env).edges.find(({ from, to }) => from === 'binding:a' && to === 'binding:s')!
		const next = withNodeOnWire(block, env, edge, 'v', parse('[]'), 0, [0, 0])!
		expect(print(next)).toMatch(/v = \^\{graph-at: \[0 0\]\} \[a\]/)
		expect(print(next)).toContain('s = (+ v 2)')
	})
})

describe('what a call calls', () => {
	const block = parse('{f = (=> [x: number]: number (* x 2)) g = (=> [x: number]: number (+ x 1)) a = 3 c = (f a) c}') as LetAST
	const node = (key: string, of = block) => graphOf(of, env).nodes.find(other => other.key === key)!

	it('is wired into its head, from the node that is the function', () => {
		expect(node('binding:c').head).toMatchObject({ from: 'binding:f' })
		expect(graphOf(block, env).edges).toContainEqual({ from: 'binding:f', to: 'binding:c', input: HEAD })
	})

	it('is another function, wired in its place', () => {
		const next = connected(block, env, 'binding:g', 'binding:c', HEAD)!
		expect(print(next)).toContain('c = (g a)')
		expect(evaluate(next, env).value).toBe(4)
	})

	it('goes on being called, written where it is, once it is not wired', () => {
		const next = disconnected(block, env, 'binding:c', HEAD)!
		expect(print(next)).toContain('c = ((=> [x: number]: number (* x 2)) a)')
		expect(evaluate(next, env).value).toBe(6)
	})

	it('is what a call to something outside the block is too, with nothing wired into it', () => {
		const outside = parse('{a = 3 c = (+ a 1) c}') as LetAST
		expect(node('binding:c', outside).head).toMatchObject({ from: null })
		expect(node('binding:a', outside).head).toBeNull()
	})
})
