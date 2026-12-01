/**
 * An action as it is written in a program: a call of what it goes by under `action`, with what
 * it is given. This is how an action that is kept at hand is part of what is worked on.
 */

import { type AST, CallAST, lit, parse, SymAST, VecAST } from '@glisp/lang'

import { ACTIONS, nameOfAction } from './actionValues'

/**
 * What a parameter was given, as it is written: a number, text or a boolean as itself, and a row by
 * what `refer` writes for it, or else by its name if it is called something at the top of the program.
 */
function written(value: unknown, refer?: (row: string) => AST | null): AST | null {
	if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return lit(value)
	const row = (value as { row?: unknown } | null)?.row
	if (typeof row !== 'string') return null
	if (refer !== undefined) return refer(row)
	const name = /^binding:([^/]+)$/.exec(row)?.[1]
	return name === undefined ? null : new SymAST(name)
}

/**
 * The call that does the action `id` with `args`, one for each of `params` in their order: the
 * first of them by where they are, and any after one that is left out by name. Null if one of
 * them cannot be written, as a row that has no name to be referred to by.
 */
export function actionCall(
	id: string,
	params: readonly { readonly name: string; readonly many?: boolean; readonly optional?: boolean }[],
	args: readonly unknown[],
	/** How a row is referred to, from wherever the call is put: by a path from the top, as anything inside another is. */
	refer?: (row: string) => AST | null
): AST | null {
	const head = parse(`${ACTIONS}.${nameOfAction(id)}`)
	// With something it cannot go without still empty, it is not yet a call: it is the action
	// itself, which asks for the rest when it is to be done.
	if (params.some((param, i) => !param.optional && (args[i] === undefined || args[i] === null))) return head
	const positional: AST[] = []
	const named = new Map<string, AST>()
	let skipped = false
	for (const [i, param] of params.entries()) {
		const arg = args[i]
		if (arg === undefined || arg === null) {
			skipped = true
			continue
		}
		let ast: AST | null
		if (param.many) {
			const each = (Array.isArray(arg) ? arg : [arg]).map(one => written(one, refer))
			ast = each.includes(null) ? null : new VecAST(each as AST[])
		} else {
			ast = written(arg, refer)
		}
		if (ast === null) return null
		if (skipped) named.set(param.name, ast)
		else positional.push(ast)
	}
	return new CallAST(head, positional, named.size > 0 ? named : undefined)
}
