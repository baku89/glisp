/**
 * What something pointed at has in it that a value could refer to, where it is not itself what is
 * asked for: the places that can be snapped to on it, and its parameters, each as what it comes to.
 * A place is two numbers, and where a number is asked for, either of them is.
 */

import { type AST, CallAST, type Env, evaluate, readByName, SymAST, type TypeValue } from '@glisp/lang'
import { reach } from '@glisp/tweeq/rowsClipboard'
import { referenceAt, viewOf } from '@glisp/tweeq/structure'

import { iconOf } from '@glisp/tweeq/icons'

import { POINT_ICON } from './graphics'
import { partsOf, type Place, writtenAt } from './place'
import { placeOfSnap, sceneOf, type SnapPoint, snapPointsOf } from './scene'

/** One thing to choose: what the program comes to, chosen, or more to choose from. */
export interface Offer {
	readonly label: string
	readonly icon?: string
	/** What it comes to now, to tell it from the others by. */
	readonly detail?: string
	/** Worked out from the program, rather than being a part of it, as a snap point is. */
	readonly expression?: boolean
	readonly written?: AST
	readonly children?: readonly Offer[]
}

/** As far into what it is made of as it goes, for there not to be too much to choose from. */
const DEPTH = 2

const isPlace = (value: unknown): value is readonly [number, number] =>
	Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number')

/** A number as it is read at a glance, with no more places than it takes. */
const shortly = (n: number): string => `${Math.round(n * 100) / 100}`

/** What a number or a place comes to, said briefly, and nothing for anything else. */
const detailOf = (value: unknown): string | undefined =>
	typeof value === 'number' ? shortly(value) : isPlace(value) ? value.map(shortly).join(', ') : undefined

/** What a snap point is called, as a menu says it: `top right` as `Top Right`. */
const titled = (label: string): string => label.replace(/(^|\s)\S/g, c => c.toUpperCase())

/** The two numbers of a place, each as it is referred to. */
function numbersOf(place: Place): readonly [Place, Place] {
	const parts = partsOf(place)
	if (parts !== null) return [{ ast: parts[0], parts: place.parts }, { ast: parts[1], parts: place.parts }]
	// What is only referred to as a whole has them as its first and last.
	const of = (fn: string): Place => ({ ast: new CallAST(new SymAST(fn), [place.ast]), parts: place.parts })
	return [of('first'), of('last')]
}

/**
 * What can be chosen of `value`, called `label`, to go at `source` as `expected` asks: itself, if it
 * fits, or else each of its numbers, if it is a place and a number is asked for.
 */
function offerOf(
	label: string,
	value: unknown,
	expected: TypeValue,
	write: () => AST | null,
	numbers: () => readonly [AST | null, AST | null],
	worked: Worked = NOT_WORKED
): Offer | null {
	if (expected.fits(value)) {
		const written = write()
		return written === null ? null : { label, written, ...detailed(value), ...(worked.whole ? { expression: true } : {}) }
	}
	const children = numberOffersOf(value, expected, numbers, worked.numbers)
	if (children.length === 0) return null
	const expression = children.every(child => child.expression)
	return { label, children, ...detailed(value), ...(expression ? { expression } : {}) }
}

/** Which of what is written is worked out from the program, rather than referring to a part of it. */
interface Worked {
	readonly whole: boolean
	readonly numbers: readonly [boolean, boolean]
}
const NOT_WORKED: Worked = { whole: false, numbers: [false, false] }
/** Whether `ast` is worked out, where it is not a part as it is, or two parts as a place. */
function isWorkedOut(ast: AST): boolean {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	return bare.kind !== 'sym' && !(bare.kind === 'vec' && bare.elements.every(element => element.kind === 'sym'))
}
const detailed = (value: unknown): { detail?: string } => {
	const detail = detailOf(value)
	return detail === undefined ? {} : { detail }
}

/** Each number of `value`, if it is a place and a number is what is asked for, as a point's are called. */
function numberOffersOf(
	value: unknown,
	expected: TypeValue,
	numbers: () => readonly [AST | null, AST | null],
	worked: readonly [boolean, boolean] = [false, false]
): Offer[] {
	if (!isPlace(value) || !expected.fits(0)) return []
	const written = numbers()
	return (['X', 'Y'] as const).flatMap((label, i) => {
		const ast = written[i]
		if (ast === null || ast === undefined) return []
		return [{ label, detail: shortly(value[i]!), written: ast, ...(worked[i] ? { expression: true } : {}) }]
	})
}

/** The two numbers of the place at `at`, as `source` would refer to them. */
function elementsAt(root: AST, env: Env, source: string, at: string): readonly [AST | null, AST | null] {
	const element = (i: 0 | 1) => {
		const direct = referenceAt(root, env, source, `${at}/${i}`)
		if (direct !== null) return direct
		const whole = new SymAST('__whole')
		const [x, y] = numbersOf({ ast: whole, parts: new Map([['__whole', at]]) })
		return writtenAt(root, env, source, (i === 0 ? x : y).ast, new Map([['__whole', at]]))
	}
	return [element(0), element(1)]
}

/** How what is snapped to is written, to go at `source`, and of its numbers, each. */
function writingOf(root: AST, env: Env, source: string, place: Place) {
	const written = (at: Place) => writtenAt(root, env, source, at.ast, at.parts)
	const [x, y] = numbersOf(place)
	return {
		whole: () => written(place),
		numbers: () => [written(x), written(y)] as const,
		worked: { whole: isWorkedOut(place.ast), numbers: [isWorkedOut(x.ast), isWorkedOut(y.ast)] } satisfies Worked,
	}
}

/** The numbers of the place `snap` is at, to go at `source`, where a number is asked for. */
export function numbersOfSnap(root: AST, env: Env, source: string, snap: SnapPoint, expected: TypeValue): Offer[] {
	const place = snap.to === undefined ? placeOfSnap(snap) : null
	if (place === null) return []
	const { numbers, worked } = writingOf(root, env, source, place)
	return numberOffersOf(snap.at, expected, numbers, worked.numbers)
}

/** The numbers of the place at `at`, a part of the program, to go at `source`, where a number is asked for. */
export function numbersAt(root: AST, env: Env, source: string, at: string, expected: TypeValue): Offer[] {
	const slot = reach(root, env, at)?.chain.at(-1)
	if (slot === undefined || source === at || source.startsWith(`${at}/`)) return []
	const { value } = evaluate(readByName(slot.ast), slot.env)
	return numberOffersOf(value, expected, () => elementsAt(root, env, source, at))
}

/** What there is to choose from of `row`, to go at `source`, as what is there asks for. */
export function offersOf(root: AST, env: Env, source: string, row: string, expected: TypeValue): Offer[] {
	const offers: Offer[] = []

	// The places on it that something can snap to, as they are referred to. What is not called
	// anything is a point of it, by its place among them, and what is called alike, by its own.
	const snaps = snapPointsOf(root, env, sceneOf(root, env).filter(shape => shape.row === row)).flatMap(snap => {
		const place = snap.to === undefined ? placeOfSnap(snap) : null
		return place === null ? [] : [{ snap, place, name: snap.label === '' ? 'Point' : titled(snap.label) }]
	})
	const count = new Map<string, number>()
	for (const { name } of snaps) count.set(name, (count.get(name) ?? 0) + 1)
	const seen = new Map<string, number>()
	const places = snaps.flatMap(({ snap, place, name }) => {
		const nth = (seen.get(name) ?? 0) + 1
		seen.set(name, nth)
		const { whole, numbers, worked } = writingOf(root, env, source, place)
		const offer = offerOf(count.get(name)! > 1 ? `${name} ${nth}` : name, snap.at, expected, whole, numbers, worked)
		return offer === null ? [] : [{ ...offer, icon: POINT_ICON }]
	})
	if (places.length > 0) offers.push({ label: 'Snaps', icon: 'ph:magnet', children: places })

	// What it is made of, by name, as far in as that goes.
	const slotsOf = (path: string, depth: number): Offer[] => {
		const slot = reach(root, env, path)?.chain.at(-1)
		if (slot === undefined) return []
		const offers = viewOf(slot.ast, slot.env).slots.flatMap(inner => {
			if (inner.absent) return []
			const at = `${path}/${inner.key}`
			// As the inspector has it, or one of many by its place among them, as they go together.
			const label = inner.variadic === undefined ? inner.label : `${inner.variadic.index}`
			const icon = iconOf(inner.ast, inner.env, inner.expected) ?? undefined
			const { value } = evaluate(readByName(inner.ast), inner.env)
			const offer = offerOf(
				label,
				value,
				expected,
				() => referenceAt(root, env, source, at),
				() => elementsAt(root, env, source, at)
			)
			const deeper = depth < DEPTH ? slotsOf(at, depth + 1) : []
			const iconic = icon === undefined ? {} : { icon }
			const offered: Offer | null =
				offer === null
					? deeper.length === 0
						? null
						: { label, ...iconic, children: deeper }
					: deeper.length === 0 || offer.children !== undefined
						? { ...offer, ...iconic }
						: { label, ...iconic, children: [{ ...offer, label: 'Itself' }, ...deeper] }
			return offered === null ? [] : [{ offered, variadic: inner.variadic }]
		})
		// What a parameter takes any number of goes under its name, as one.
		const grouped: { offer: Offer; many?: { name: string; children: Offer[] } }[] = []
		for (const { offered, variadic } of offers) {
			const last = grouped.at(-1)
			if (variadic !== undefined && last?.many?.name === variadic.name) {
				last.many.children.push(offered)
				continue
			}
			if (variadic === undefined) {
				grouped.push({ offer: offered })
				continue
			}
			const icon = offered.icon === undefined ? {} : { icon: offered.icon }
			const children = [offered]
			grouped.push({ offer: { label: variadic.label, ...icon, children }, many: { name: variadic.name, children } })
		}
		return grouped.map(({ offer }) => offer)
	}
	const parameters = slotsOf(row, 1)
	if (parameters.length > 0) offers.push({ label: 'Parameters', icon: 'mdi:tune-variant', children: parameters })
	return offers
}

/** Whether anything at all can be chosen, among `offers`. */
export const hasOffer = (offers: readonly Offer[]): boolean =>
	offers.some(({ written, children }) => written !== undefined || hasOffer(children ?? []))

