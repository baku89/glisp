/**
 * The color that a type goes by, which is that of its values as they are written: a number has
 * the color of a number in code, wherever it is a port, a wire or a mark that stands for one.
 */

import { type TypeValue, unwrapLazy } from '@glisp/lang'

import { colorOfToken, type TokenRule } from './repl'

/** The scope of the token that a value of each type that has a way of writing its own is. */
const SCOPE_OF_NAMED: Readonly<Record<string, string>> = {
	number: 'number',
	string: 'string',
	boolean: 'constant.language',
	unit: 'constant.language',
}

const SCOPE_OF_WRITTEN = { number: 'number', string: 'string', boolean: 'constant.language' } as const

/**
 * The scope that has each hue of a theme's palette, for a type that says which hue it goes by:
 * a host's own types have no token of their own, as a point is written as a vector is.
 */
export const SCOPE_OF_HUE: Readonly<Record<string, string>> = {
	// The eight accents of a base16 scheme, each by a token that its styling gives it to.
	red: 'tag',
	orange: 'number',
	yellow: 'type',
	green: 'string',
	cyan: 'regexp',
	blue: 'function',
	purple: 'keyword',
	brown: 'constant.language',
}

/** The hue a type says it goes by, as `hue: "cyan"` in what is said of it, if it says one of a palette's. */
function hueOf(type: TypeValue): string | null {
	const said = type.meta?.get('hue')
	const hue = said?.kind === 'lit' && typeof said.value === 'string' ? said.value : null
	return hue !== null && hue in SCOPE_OF_HUE ? hue : null
}

/**
 * The scope that a value of `type` is highlighted by, or null where nothing is known of it or
 * its values are written with no token of their own, as a record's are. A vector goes by what
 * it holds, if all of that goes by the same: see `isManyType` for what tells it from one of them.
 */
export function scopeOfType(type: TypeValue | null): string | null {
	const scope = scopeWithin(type, new Set())
	return scope === NOWHERE ? null : scope
}

/** As deep into what a type is made of as it is gone, whatever it is: past this, it says nothing more. */
const DEEPEST = 24

/**
 * The same, for a type that is inside of those `going`: one that holds itself, as what an artboard
 * holds is a vector of what can be drawn, another such vector among them, comes back to where it
 * was, which says nothing more of it than what goes by it otherwise.
 */
function scopeWithin(type: TypeValue | null, going: Set<TypeValue>): string | null {
	if (type === null) return null
	// What it says of itself comes before what it is made of: a point is not just two numbers.
	const hue = hueOf(type)
	if (hue !== null) return SCOPE_OF_HUE[hue]!
	const known = unwrapLazy(type.plain ?? type)
	// What is made anew each time it is asked for, as a type that refers to itself is, is not the
	// same thing when it comes back, so how far in it has gone stops it as well.
	if (going.has(known) || going.size >= DEEPEST) return NOWHERE
	going.add(known)
	try {
		const { shape } = known
		switch (shape.kind) {
			case 'primitive':
				return SCOPE_OF_NAMED[known.typeName] ?? null
			case 'literal':
				return SCOPE_OF_WRITTEN[typeof shape.value as keyof typeof SCOPE_OF_WRITTEN]
			case 'refine':
				return scopeWithin(shape.base, going)
			case 'function':
				return 'function'
			case 'union':
				// One that is any of several goes by what they all go by, if they do.
				return shared(shape.members, going)
			case 'vector':
				return scopeWithin(shape.element, going)
			case 'tuple':
				return shared(shape.rest === undefined ? shape.elements : [...shape.elements, shape.rest], going)
			default:
				return null
		}
	} finally {
		going.delete(known)
	}
}

/** What a type that comes back to itself is, there: nothing that the others have to agree with. */
const NOWHERE = Symbol('nowhere') as unknown as string

/** The scope that all of `types` go by, if there is one: what only comes back to where it was says nothing either way. */
function shared(types: readonly TypeValue[], going: Set<TypeValue>): string | null {
	const scopes = new Set(types.map(type => scopeWithin(type, going)).filter(scope => scope !== NOWHERE))
	const [only] = scopes
	return scopes.size === 1 && only !== undefined ? only : null
}

/**
 * Whether a value of `type` is a vector, which holds many: what is drawn for it is drawn double.
 * One that has a hue of its own is one thing, as a point or a matrix is, however it is written.
 */
export function isManyType(type: TypeValue | null): boolean {
	if (type === null || hueOf(type) !== null) return false
	const { kind } = unwrapLazy(type.plain ?? type).shape
	return kind === 'vector' || kind === 'tuple'
}

/** The color of `type` by the `rules` of a theme, if it has one. */
export function colorOfType(type: TypeValue | null, rules: readonly TokenRule[]): string | undefined {
	const scope = scopeOfType(type)
	return scope === null ? undefined : colorOfToken(scope, rules)
}

/**
 * The color of a reference by the `rules` of a theme, for what says that one thing is to be another,
 * as a pick whip does: the theme's purple, which is what its keywords have, so that it is told from
 * the blue of what is worked out and from the color of any type.
 */
export const colorOfReference = (rules: readonly TokenRule[]): string | undefined => colorOfToken('keyword', rules)

/**
 * What a type looks like as a port, a wire or the mark of a row, past its color: a value is a
 * circle on a single line, a vector a square on a double line, a function a diamond that is the
 * color of what it takes on one side and of what it gives on the other, on a thick line that goes
 * from the one color to the other, and what holds a value of another type, as `(IO a)` does, is
 * that type's circle with a ring around it.
 */
export type TypeMark =
	| { readonly kind: 'value' | 'many'; readonly color?: string }
	| { readonly kind: 'function'; readonly takes?: string; readonly gives?: string }
	| { readonly kind: 'holds'; readonly color?: string }

/** How `type` is marked, in the colors of a theme. What nothing is known of is a value with no color. */
export function markOfType(type: TypeValue | null, rules: readonly TokenRule[]): TypeMark {
	if (type === null) return { kind: 'value' }
	const said = (color: string | undefined): { color?: string } => (color === undefined ? {} : { color })
	// What says a color of its own is one thing, whatever it is made of: a point is not a vector.
	if (hueOf(type) !== null) return { kind: 'value', ...said(colorOfType(type, rules)) }
	const { shape } = unwrapLazy(type.plain ?? type)
	if (shape.kind === 'function') {
		// What it takes is its first parameter, or any number of the same, as that is what it is of.
		const [takes, gives] = [colorOfType(shape.paramTypes[0] ?? shape.variadicTail ?? null, rules), colorOfType(shape.returnType, rules)]
		return { kind: 'function', ...(takes === undefined ? {} : { takes }), ...(gives === undefined ? {} : { gives }) }
	}
	if (shape.kind === 'io') return { kind: 'holds', ...said(colorOfType(shape.payload, rules)) }
	// A type applied to another, as `(Maybe a)` is, holds what it is applied to.
	if (shape.kind === 'apply') return { kind: 'holds', ...said(colorOfType(shape.args[0] ?? null, rules)) }
	return { kind: isManyType(type) ? 'many' : 'value', ...said(colorOfType(type, rules)) }
}
