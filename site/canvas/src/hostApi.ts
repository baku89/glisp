/**
 * What an agent can ask of a program on the canvas, and do to it: as pure functions of the
 * program and its env, which the canvas answers for, through `mcpBridge` while it is open from
 * the dev server. Paths are slot keys from the root, joined by `/`, as rows are everywhere else.
 */

import { type Program, isProgram } from '@glisp/tweeq/structure'
import {
	type AST,
	check,
	type Env,
	infer,
	LetAST,
	MetaAST,
	parse,
	print,
	printType,
	RecordAST,
	SpreadAST,
	argFits,
	type TypeValue,
} from '@glisp/lang'
import { functionsIn } from '@glisp/tweeq/filters'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { referenceAt, viewOf } from '@glisp/tweeq/structure'

import type { Vec } from './graphics'
import { withAdded } from './quickAdd'
import { gripAt, sceneOf, withLayersFromOrder } from './scene'
import { svgOfProgram } from './svg'

/** What is short enough of code to show inline, and how much is too much. */
const SHORT = 120
const shortened = (code: string): string => (code.length > SHORT ? `${code.slice(0, SHORT - 1)}…` : code)

/** A type as it is called, if it is, or else as it is written without what is said about it. */
const typeName = (type: TypeValue | null | undefined): string | null => {
	if (!type) return null
	const said = type.meta?.get('name')
	return said?.kind === 'lit' && typeof said.value === 'string' ? said.value : printType(type.plain ?? type)
}

/** A slot under another, to go into by its path. */
export interface SlotInfo {
	readonly path: string
	readonly label: string
	/** What is written there, cut short. */
	readonly code: string
	/** What the slot wants, if it says. */
	readonly expected: string | null
	/** What what is there is, by inference, without working it out. */
	readonly inferred: string | null
}

const slotsOf = (node: AST, env: Env, path: string | null): SlotInfo[] =>
	viewOf(node, env).slots.map(slot => ({
		path: path === null ? slot.key : `${path}/${slot.key}`,
		label: slot.label,
		code: shortened(print(slot.ast)),
		expected: typeName(slot.expected),
		inferred: typeName(infer(slot.ast, slot.env)),
	}))

/** The program as code, with what it draws and what is at its top, by path. */
export function readProgram(root: Program, env: Env) {
	return {
		code: print(root),
		drawn: [...new Set(sceneOf(root, env).map(({ row }) => row))],
		slots: slotsOf(root, env, null),
	}
}

/** What is right under `path`: to go into what a program is, a level at a time. */
export function slotsAt(root: Program, env: Env, path: string): SlotInfo[] {
	const slot = reach(root, env, path)?.chain.at(-1)
	if (slot === undefined) throw new Error(`Nothing is at ${path}`)
	return slotsOf(slot.ast, slot.env, path)
}

/** What the slot at `path` wants, what is there is, and whether that will do. */
export function typeAt(root: Program, env: Env, path: string) {
	const slot = reach(root, env, path)?.chain.at(-1)
	if (slot === undefined) throw new Error(`Nothing is at ${path}`)
	const inferred = infer(slot.ast, slot.env)
	return {
		path,
		code: print(slot.ast),
		expected: typeName(slot.expected),
		inferred: typeName(inferred),
		fits: slot.expected === null || inferred === null ? null : argFits(slot.ast, inferred, slot.expected),
	}
}

/** How `name` is called: what it takes, what it gives, and what it is for. */
export function signatureOf(env: Env, name: string) {
	const found = functionsIn(env).find(fn => fn.name === name)
	if (found === undefined) throw new Error(`There is no function called ${name}`)
	const { fn, label } = found
	const names = fn.paramNames ?? []
	const doc = (fn as { doc?: unknown }).doc
	return {
		name,
		label,
		doc: typeof doc === 'string' ? doc : null,
		params: fn.paramTypes.map((type, i) => ({
			name: names[i] ?? null,
			type: typeName(type)!,
			optional: names[i] !== undefined && (fn.optional?.has(names[i]!) ?? false),
		})),
		rest: fn.variadicTail === undefined ? null : { name: fn.variadicName ?? 'rest', type: typeName(fn.variadicTail)! },
		returns: typeName(fn.returnType)!,
		signature: fn.signature === undefined ? null : printType(fn.signature),
	}
}

/** What is at a path, as code in full, and what it is by inference: one of what is selected. */
export interface Picked {
	readonly path: string
	readonly code: string
	/** What the slot wants, if it says, as a point is wanted where a vertex is. */
	readonly expected: string | null
	readonly inferred: string | null
}

const pickedAt = (root: Program, env: Env, path: string): Picked[] => {
	const slot = reach(root, env, path)?.chain.at(-1)
	return slot === undefined
		? []
		: [{ path, code: print(slot.ast), expected: typeName(slot.expected), inferred: typeName(infer(slot.ast, slot.env)) }]
}

/**
 * What is selected, each with its code, in the order it was selected: and the parts of it that are
 * chosen within it, as points are with the tool that goes by them, which is what is done to next.
 */
export function selectionOf(root: Program, env: Env, selected: readonly string[], chosen: readonly string[]) {
	return {
		selected: selected.flatMap(path => pickedAt(root, env, path)),
		chosen: chosen.flatMap(path => pickedAt(root, env, path)),
	}
}

/** What is wrong with the program, as far as checking it says without running it. */
export const problemsOf = (root: Program, env: Env) =>
	check(root, env).map(({ level, message, source }) => ({ level, message, at: shortened(print(source.ast)) }))

/** The program, as `code` says it is: a block, or what it draws, as `[…]`. */
export function programOf(code: string, env: Env): Program {
	const ast = withLayersFromOrder(parse(code), env)
	if (!(isProgram(ast))) throw new Error('A program is a block, as {…} or […]')
	return ast
}

/** The program with what is at `path` written as `code`. */
export function editedAt(root: Program, env: Env, path: string, code: string): Program {
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (!chain || !slot) throw new Error(`Nothing is at ${path}`)
	const next = withParent(chain, slot.replace(parse(code)))
	if (!(isProgram(next))) throw new Error('That does not leave a program')
	return next
}

/** What the program draws, as SVG. */
export const renderedSvg = (root: Program, env: Env): string => svgOfProgram(root, env)

/**
 * The program with what is at `source` referring to what is at `target`, by name if it can or else
 * by a path: so that it goes on being that, as what it refers to changes.
 */
export function referredAt(root: Program, env: Env, source: string, target: string): Program {
	if (reach(root, env, source) === null) throw new Error(`Nothing is at ${source}`)
	if (reach(root, env, target) === null) throw new Error(`Nothing is at ${target}`)
	const next = referenceAt(root, env, source, target)
	if (!(isProgram(next))) throw new Error(`${source} cannot refer to ${target}: it holds it, or nothing reaches it from there`)
	return next
}

/**
 * The program with `name` called on what is at `selected`, as quick-add does: each goes in the
 * argument of its type, and one more of what it gives is where the call goes, in place of what is
 * there. Otherwise it is a row of its own, around `at` if it is a shape.
 */
export function appliedTo(
	root: Program,
	env: Env,
	name: string,
	selected: readonly string[],
	at: Vec = [0, 0]
): { ast: Program; row: string; into: boolean } {
	for (const path of selected) if (reach(root, env, path) === null) throw new Error(`Nothing is at ${path}`)
	const added = withAdded(root, env, name, at, selected)
	if (added === null) throw new Error(`${name} cannot be added here, or with that selected`)
	return { ast: added.ast, row: added.row, into: added.into === true }
}

/** How many functions a search lists at most, in full. */
const LISTED_AT_MOST = 40

/** A function in a line: how it is called, and the first sentence of what it is for. */
const inALine = (env: Env, name: string): string => {
	const { params, rest, returns, doc } = signatureOf(env, name)
	const taken = [
		...params.map(({ name, type, optional }) => `${name ?? '_'}${optional ? '?' : ''}: ${type}`),
		...(rest === null ? [] : [`...${rest.name}: ${rest.type}`]),
	]
	const first = doc === null ? '' : ` ;; ${/^[^.]*\.?/.exec(doc)![0]}`
	return `(${name}${taken.map(one => ` ${one}`).join('')}) → ${returns}${first}`
}

/**
 * The functions there are to call. With no `query`, only their names, by what they are of, as
 * `path` or `color`. With one, those whose name, label, aliases or doc have it, each in a line.
 */
export function functionsFound(env: Env, query?: string) {
	const all = functionsIn(env)
	const asked = query?.trim().toLowerCase() ?? ''
	if (asked === '') {
		const groups: Record<string, string[]> = {}
		for (const { name } of all) {
			const dot = name.indexOf('.')
			;(groups[dot > 0 ? name.slice(0, dot) : 'core'] ??= []).push(name)
		}
		return { count: all.length, groups }
	}
	const words = asked.split(/\s+/)
	const found = all.filter(({ name, label, aliases, fn }) => {
		const doc = (fn as { doc?: unknown }).doc
		const said = [name, label, ...(aliases ?? []), typeof doc === 'string' ? doc : ''].join(' ').toLowerCase()
		return words.every(word => said.includes(word))
	})
	// What is called it, or of it, before what only mentions it.
	const named = (name: string): number => (name.toLowerCase().includes(asked) ? 0 : 1)
	const listed = [...found].sort((a, b) => named(a.name) - named(b.name))
	return {
		count: found.length,
		functions: listed.slice(0, LISTED_AT_MOST).map(({ name }) => inALine(env, name)),
		...(found.length > LISTED_AT_MOST ? { more: listed.slice(LISTED_AT_MOST).map(({ name }) => name) } : {}),
	}
}

/**
 * How the row at `path` is taken hold of on the canvas: its handles, each with what it looks like
 * and where it is, to see what `handles` on a function came to without looking at the canvas.
 * Places are as the row is written, before `transform`, which is what an artboard it is on adds.
 */
export function handlesAt(root: Program, env: Env, path: string) {
	if (reach(root, env, path) === null) throw new Error(`Nothing is at ${path}`)
	const grip = gripAt(root, env, path)
	if (grip === null) return { path, handles: [], guides: 0, moves: false, box: false, note: 'Nothing takes hold of it: it is not a row that is drawn, or its handles came to nothing.' }
	return {
		path,
		handles: grip.handles.map(({ kind, at, name, angle, pivot, place }) => ({
			kind,
			...(at !== undefined ? { at } : {}),
			...(name !== undefined ? { name } : {}),
			...(angle !== undefined ? { angle } : {}),
			...(pivot !== undefined ? { pivot } : {}),
			// Which argument of the call it is the place of, if it is one.
			...(typeof place === 'number' ? { argument: place } : {}),
		})),
		guides: grip.guides.length,
		moves: grip.move !== undefined,
		// Whether the box around a selection has something to do to it, as `box` says.
		box: grip.box !== undefined,
		transform: grip.transform,
	}
}

/**
 * The program with what `code`, a record, says added to the metadata of what is at `path`, key by
 * key over what was said there before. A key that is given `()` is no longer said.
 */
export function withMetaAt(root: Program, env: Env, path: string, code: string): Program {
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (!chain || !slot) throw new Error(`Nothing is at ${path}`)
	const says = parse(code)
	if (!(says instanceof RecordAST)) throw new Error('Metadata is a record, as {label: "Disc" handles: (=> …)}')
	const adding = says.fields.flatMap(field => (field instanceof SpreadAST ? [] : [field]))
	if (adding.length !== says.fields.length) throw new Error('Metadata cannot be spread into')
	const keys = new Set(adding.map(([key]) => key))
	const { ast } = slot
	const before = ast instanceof MetaAST ? ast.metadata.fields : []
	const inner = ast instanceof MetaAST ? ast.expr : ast
	const fields = [
		...before.filter(field => field instanceof SpreadAST || !keys.has(field[0])),
		...adding.filter(([, value]) => print(value) !== '()'),
	]
	// Written out and read again, so that it is what the code panel would have of it.
	const written = fields.length === 0 ? inner : parse(print(new MetaAST(new RecordAST(fields), inner)))
	const next = withParent(chain, slot.replace(written))
	if (!isProgram(next)) throw new Error('That does not leave a program')
	return next
}
