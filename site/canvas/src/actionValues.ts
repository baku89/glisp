/**
 * What an application can do, as values of the language: an action that needs nothing is an `IO`,
 * and one that needs something is a function of that, which comes to an `IO`. Evaluating either
 * does nothing. It is done when a host runs the `IO`, as it chooses to.
 */

import { type AST, buildPrelude, type Env, evaluate, host, IO, LetAST, lit, makeTypedFn, MetaAST, parse, RecordAST, type TypeValue, UNIT, withOptional } from '@glisp/lang'

const prelude = buildPrelude()
/** Anything at all, the language's own `_`, which is what a row is until an action says what it needs it to be. */
const anything = evaluate(parse('_'), prelude).value as TypeValue
/** What doing an action comes to: it is done for what it does, and gives nothing back. */
const done = evaluate(parse('(IO ())'), prelude).value as TypeValue

/** The icon of each action, as a value: an `IO`, or the function that comes to one. */
const icons = new WeakMap<object, string>()
/** Which action each `IO` that is one is. A function that comes to one says so itself, as `actionId`. */
const ioActions = new WeakMap<IO, string>()
/** Which action `value` is, done as it is or still needing something, if it is one. */
export const actionIdOf = (value: unknown): string | null =>
	value instanceof IO ? (ioActions.get(value) ?? null) : actionAsked(value)

/** The icon of the action that `value` is, if it is one that has an icon. */
export const actionIcon = (value: unknown): string | null =>
	(typeof value === 'object' || typeof value === 'function') && value !== null ? (icons.get(value) ?? null) : null

/** What an action is, as far as being a value goes. */
export interface ActionSaid {
	readonly id: string
	readonly label: string
	readonly icon?: string
	/**
	 * What it needs, each by name: one, or any number of the same kind, whether it can go unsaid, and
	 * what it is, where that is more than being a row: a number, text, or one of a few.
	 */
	readonly params?: readonly { readonly name: string; readonly many?: boolean; readonly optional?: boolean; readonly type?: TypeValue }[]
}

/** The name an action goes by in the language: `file_export_svg` is `fileExportSvg`. */
export const nameOfAction = (id: string): string =>
	id.replace(/[^A-Za-z0-9]+([A-Za-z0-9])/g, (_, next: string) => next.toUpperCase()).replace(/[^A-Za-z0-9]/g, '')

/**
 * The actions as values, by the names they go by. `perform` does one, with what it was given for
 * each thing it needs: it is called when the `IO` is run, and never by evaluating.
 */
export function actionValues(
	actions: readonly ActionSaid[],
	perform: (id: string, args: readonly unknown[]) => void
): Record<string, unknown> {
	const ioOf = (action: ActionSaid, args: readonly unknown[]): IO => {
		const io = new IO(action.label, () => {
			perform(action.id, args)
			return []
		})
		if (action.icon !== undefined) icons.set(io, action.icon)
		ioActions.set(io, action.id)
		return io
	}
	return Object.fromEntries(
		actions.map(action => {
			const params = action.params ?? []
			if (params.length === 0) return [nameOfAction(action.id), ioOf(action, [])]
			// What it is given is whatever a row is: what that has to be is for the action to say.
			const types: TypeValue[] = params.map(({ type }) => type ?? anything)
			const fn = withOptional(
				makeTypedFn(
					types,
					done,
					// What goes unsaid is nothing, rather than the `()` it would come to here.
					(...args) => ioOf(action, args.map((arg, i) => (arg === UNIT && params[i]?.optional ? undefined : arg))),
					params.map(({ name }) => name)
				),
				params.filter(({ optional }) => optional).map(({ name }) => name)
			)
			Object.defineProperty(fn, 'label', { value: action.label })
			// Which action it is, for a host to ask for what it still needs before doing it.
			Object.defineProperty(fn, 'actionId', { value: action.id })
			if (action.icon !== undefined) icons.set(fn, action.icon)
			return [nameOfAction(action.id), fn]
		})
	)
}

/** Which action a value is, if it is one that still needs something to be done: the function, not yet called. */
export const actionAsked = (value: unknown): string | null => {
	const id = typeof value === 'function' ? (value as { actionId?: unknown }).actionId : undefined
	return typeof id === 'string' ? id : null
}

/** The name the actions are under, as `action.fileSave` is. */
export const ACTIONS = 'action'

/**
 * A frame over `parent` with the actions in it, under `action`. What they are is said later, once
 * an application has them, by `set`: until then there are none.
 */
export function actionsFrame(parent: Env): { readonly env: Env; set(values: Record<string, unknown>): void } {
	const bindings = new Map<string, { ast: AST; env: Env }>()
	const about = new RecordAST([
		['label', lit('Actions')],
		['doc', lit('What the application can do: each is an `IO`, or a function that comes to one, which is done when it is run.')],
	])
	const set = (values: Record<string, unknown>): void => {
		bindings.set(ACTIONS, { ast: new MetaAST(about, host(values)), env: null })
	}
	set({})
	return { env: { ast: new LetAST([], null), parent, bindings }, set }
}
