/**
 * What goes on a clipboard: text, or the same thing as each of several kinds, by the type of
 * each, for whatever pastes it to take the one it knows. `text/plain` is what is left where the
 * rest cannot be written.
 */
export type Copied = string | Readonly<Record<string, string>>

/** Puts `copied` on the clipboard, as every kind it says that can be written here. */
export function writeCopied(copied: Copied): void {
	if (typeof copied === 'string') {
		void navigator.clipboard.writeText(copied)
		return
	}
	const plain = copied['text/plain'] ?? ''
	const canWrite = (type: string): boolean =>
		type === 'text/plain' || (typeof ClipboardItem !== 'undefined' && (ClipboardItem.supports?.(type) ?? false))
	const kinds = Object.entries(copied).filter(([type]) => canWrite(type))
	if (typeof ClipboardItem === 'undefined' || kinds.length <= 1) {
		void navigator.clipboard.writeText(plain)
		return
	}
	const item = new ClipboardItem(Object.fromEntries(kinds.map(([type, text]) => [type, new Blob([text], { type })])))
	// Where the rest is not let through after all, the text still is.
	navigator.clipboard.write([item]).catch(() => navigator.clipboard.writeText(plain))
}
