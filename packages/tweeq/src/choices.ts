import { shallowReactive } from 'vue'

/**
 * Lists of what can be written, which a host offers by name. A type that says
 * `choicesFrom: "fonts"` has its strings picked from the list a host put here as `fonts`, when
 * the list is not known to the language, as the fonts of a machine are not. What is written
 * need not be on the list.
 */
export const choices = shallowReactive(new Map<string, readonly string[]>())

/**
 * How a host writes an ease that an editor has made, such as where it is held or a midpoint is.
 * An editor's own is a function with nothing to say of how it is written: a host gives back
 * one that says, or nothing for one it has no way to write. Until a host says, none is kept.
 */
export const easeWriter: { write: (ease: unknown) => unknown } = { write: () => undefined }

/**
 * What a host does when a list by this name is about to be picked from, such as bringing the
 * rest of it. It is called as the field is taken, which is something whoever is using it did,
 * so a host can ask them for what a browser only gives then.
 */
export const choiceRequests = new Map<string, () => void>()

/**
 * Something said of a node in its metadata that a host has shown with what the node is given,
 * as a row like any other: what fires something to do, as `^{on: ...}` says, is a row under it.
 * It is only metadata that happens to be shown: the row is selected, referred from, put in a
 * block or a pipe and pointed at something as any row is.
 */
export interface ExposedMeta {
	/** The key in the metadata, as `on` is. */
	readonly key: string
	/** What its row is called. */
	readonly label: string
	readonly icon?: string
	readonly doc?: string
	/** The heading its row is under, apart from what the node is given. */
	readonly section: string
	/** What it is wanted to be, as seen from `env`. */
	expected(env: import('@glisp/lang').Env): import('@glisp/lang').TypeValue | null
	/** Whether a node is one this is said of, without running it. */
	applies(ast: import('@glisp/lang').AST, env: import('@glisp/lang').Env): boolean
}

/** What a host has shown of metadata, by key. A host says each once, as it starts. */
export const exposedMeta = new Map<string, ExposedMeta>()

/**
 * How a host has something edited where it is written a way of its own, which the language
 * says nothing of: an emitter of a key is a call, and is changed by pressing another. Each is
 * asked of what is at a place, with what that place wants, and says how, or null to leave it
 * as it would be shown anyway. What it gives is an editor as `viewOf` has them.
 */
export type HostEditor = (
	ast: import('@glisp/lang').AST,
	env: import('@glisp/lang').Env,
	expected: import('@glisp/lang').TypeValue | null
) => unknown

/** The ways a host has things edited, the first that answers being the one. */
export const hostEditors: HostEditor[] = []

