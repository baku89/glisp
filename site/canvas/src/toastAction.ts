/**
 * A toast as something an application can be asked for: a message, which can be written as
 * Markdown, and an icon that says how it is to be taken, one of three.
 */

import type { ToastOptions } from 'tweeq/Toast'

/** The icons that say how a toast is to be taken, by what each is asked for as. */
export const TOAST_KINDS = {
	info: { icon: 'mdi:information-outline', tone: 'info' },
	warning: { icon: 'mdi:alert-outline', tone: 'warning' },
	alert: { icon: 'mdi:alert-circle-outline', tone: 'error' },
} as const satisfies Record<string, Pick<ToastOptions, 'icon' | 'tone'>>

export type ToastKind = keyof typeof TOAST_KINDS

/** The kinds, in the order they are offered. */
export const TOAST_KIND_NAMES = Object.keys(TOAST_KINDS) as ToastKind[]

/**
 * The toast for `message`, with the icon asked for: `info`, `warning` or `alert`. With none, or
 * anything else, it is `info`. Null for no message.
 */
export function toastOf(message: unknown, asked?: unknown): ToastOptions | null {
	const text = typeof message === 'string' ? message.trim() : typeof message === 'number' ? String(message) : ''
	if (text === '') return null
	// Only its own three: a word that an object has anyway, as `toString`, is none of them.
	const kind = typeof asked === 'string' && Object.hasOwn(TOAST_KINDS, asked) ? (asked as ToastKind) : 'info'
	return { message: text, markdown: true, ...TOAST_KINDS[kind] }
}
