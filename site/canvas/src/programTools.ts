/**
 * Tools that a program has of its own: a function of places, said to be a tool by `^{tool: …}`
 * where it is bound, which the toolbar has among the others. Using it calls it with where it was
 * used, as a row of its own, so what it draws is as much the program's as anything else.
 *
 *   speechBubble = ^{tool: true label: "Speech Bubble" icon: "ph:chat-circle"} (=> [at: point] …)
 *
 * A function of one place is clicked, of two is dragged from one to the other, and of any number
 * is clicked at each, until Enter.
 */

import { type AST, type Env, evaluate, isGlispClosure, resolveTypeSlot, type TypeValue } from '@glisp/lang'
import { layerOf, layersEnvOf, layersOf, type Program, textOf } from '@glisp/tweeq/structure'

import { PROGRAM_TOOL, type ToolUse } from './brushes'

export interface ProgramTool {
	/** As the toolbar knows it: `program:` and the name of the function. */
	readonly name: `program:${string}`
	/** The function, by the name it is bound as in the program. */
	readonly fn: string
	readonly label: string
	readonly icon: string
	readonly use: ToolUse
}

const DEFAULT_ICON = 'mdi:creation-outline'

/** Whether what is of `type` is a place: what takes `[0 0]`, which says nothing of anything else. */
const isPlace = (type: TypeValue | null): boolean => type !== null && type.typeName !== '_' && type.fits([0, 0]) && !type.fits(0)

/** How a function with these places is used, if each of what it takes is a place, and it takes some. */
function useOf(places: readonly boolean[], rest: boolean | null): ToolUse | null {
	if (!places.every(Boolean)) return null
	if (rest === true && places.length === 0) return 'places'
	if (rest !== null) return null
	return places.length === 1 ? 'click' : places.length === 2 ? 'drag' : null
}

/** What `^{tool: …}` says of a function: that it is a tool, with what it is called and looks like, if it says. */
function toolSaid(bound: AST): { readonly label?: string; readonly icon?: string } | null {
	if (bound.kind !== 'meta') return null
	const tool = bound.metadata.get('tool')
	if (tool === undefined) return null
	if (tool.kind === 'lit') return tool.value === true ? {} : null
	if (tool.kind !== 'record') return {}
	const label = textOf(tool.get('label'))
	const icon = textOf(tool.get('icon'))
	return { ...(label === null ? {} : { label }), ...(icon === null ? {} : { icon }) }
}

/** The tools `root` has, each a function it binds and says is a tool, in the order they are bound. */
export function toolsOfProgram(root: Program, env: Env): ProgramTool[] {
	// Among what the program has, as a type it says of its own is what a place is said to be by.
	const inside = layersEnvOf(root, env)
	return layersOf(root).flatMap((fn): ProgramTool[] => {
		const bound = layerOf(root, fn)
		const said = bound === undefined ? null : toolSaid(bound)
		if (bound === undefined || said === null) return []
		const { value } = evaluate(bound, inside)
		if (!isGlispClosure(value)) return []
		const { params } = value.ast
		const typeOf = (type: AST): TypeValue | null => resolveTypeSlot(type, value.capturedEnv)
		const plain = params.filter(({ variadic, optional }) => !variadic && !optional)
		const rest = params.find(({ variadic }) => variadic)
		const use = useOf(
			plain.map(({ type }) => isPlace(typeOf(type))),
			rest === undefined ? null : isPlace(typeOf(rest.type))
		)
		if (use === null) return []
		// What it is called and looks like where it is bound, as any function does, unless the tool says otherwise.
		const label = said.label ?? (bound.kind === 'meta' ? textOf(bound.metadata.get('label')) : null) ?? fn
		const icon = said.icon ?? (bound.kind === 'meta' ? textOf(bound.metadata.get('icon')) : null) ?? DEFAULT_ICON
		return [{ name: `${PROGRAM_TOOL}${fn}`, fn, label, icon, use }]
	})
}
