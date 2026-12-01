/**
 * What a type is, said to someone looking at where it is wanted or given: an icon and what it is
 * called, and not how it is written. What has a name goes by that, and what has none is said by
 * what it is made of, as a list of something or one of several things.
 */

import { type Env, type TypeValue, unwrapLazy } from '@glisp/lang'
import type { TooltipValue } from 'tweeq/Tooltip'

import { iconOfType } from './icons'
import { aboutType, capitalCase } from './structure'

export interface TypeAbout {
	readonly label: string
	readonly icon: string | null
	/** What it says it is for, or what it is made of where that is more than its name says. */
	readonly doc: string | null
}

/** More things than this, one of which something is, are not all named. */
const MEMBERS_MOST = 3

const ANYTHING = 'Anything'

const OF_LITERAL = { number: 'Number', string: 'String', boolean: 'Boolean' } as const

/** What `type` is, or null where nothing is known of it to say. */
export function describeType(type: TypeValue | null, env: Env): TypeAbout | null {
	if (type === null || type.typeName === '!') return null
	if (type.typeName === '_') return { label: ANYTHING, icon: null, doc: null }
	const icon = iconOfType(type, env)
	const named = aboutType(type, env)
	if (named !== null) return { label: named.label, icon: named.icon ?? icon, doc: named.doc }
	const labelOf = (other: TypeValue): string => describeType(other, env)?.label ?? ANYTHING
	const { shape } = unwrapLazy(type)
	switch (shape.kind) {
		case 'vector':
			return { label: `List of ${labelOf(shape.element)}`, icon, doc: null }
		case 'tuple': {
			const labels = shape.elements.map(labelOf)
			const same = new Set(labels).size === 1 && shape.rest === undefined
			const label = same ? `${labels.length} × ${labels[0]}` : shape.elements.length === 0 && shape.rest ? `List of ${labelOf(shape.rest)}` : 'List'
			return { label, icon, doc: same || labels.length === 0 ? null : labels.join(', ') }
		}
		case 'union': {
			// What is written out as one of several values is said by those, and types by what each is called.
			const labels = [...new Set(shape.members.map(member => {
				const inner = unwrapLazy(member).shape
				return inner.kind === 'literal' ? String(inner.value) : labelOf(member)
			}))]
			if (labels.length === 0) return null
			const shown = labels.slice(0, MEMBERS_MOST).join(' or ')
			return { label: labels.length > MEMBERS_MOST ? `${shown} or ${labels.length - MEMBERS_MOST} more` : shown, icon, doc: null }
		}
		case 'literal':
			return { label: OF_LITERAL[typeof shape.value as keyof typeof OF_LITERAL], icon, doc: null }
		case 'refine':
			return describeType(shape.base, env)
		case 'function': {
			const takes = shape.paramTypes.map(labelOf)
			if (shape.variadicTail) takes.push(`${labelOf(shape.variadicTail)}…`)
			return { label: 'Function', icon, doc: `${takes.length === 0 ? 'Nothing' : takes.join(', ')} → ${labelOf(shape.returnType)}` }
		}
		case 'io':
			return { label: `Action giving ${labelOf(shape.payload)}`, icon, doc: null }
		case 'var':
			return { label: ANYTHING, icon: null, doc: null }
		case 'record': {
			// What it holds is said by what each is called, and not by how the whole is written.
			const names = [...shape.fields.keys()].map(capitalCase)
			return { label: 'Record', icon, doc: names.length === 0 ? null : names.join(', ') }
		}
		default:
			// A type with no name of its own is called by how it is written, which is not for here.
			return { label: /^[A-Za-z][\w-]*$/.test(type.typeName) ? capitalCase(type.typeName) : 'Value', icon, doc: null }
	}
}

/**
 * What to show of `type` where the pointer rests on something of it, with `doc` said of that
 * thing itself under it. Undefined if there is nothing to say.
 */
export function typeTip(type: TypeValue | null, env: Env, doc: string | null = null): TooltipValue {
	const about = describeType(type, env)
	// That anything will do says nothing by itself.
	if (about === null || (about.label === ANYTHING && doc === null)) return doc ?? undefined
	const description = doc ?? about.doc
	return { title: about.label, ...(about.icon === null ? {} : { icon: about.icon }), ...(description === null ? {} : { description }) }
}
