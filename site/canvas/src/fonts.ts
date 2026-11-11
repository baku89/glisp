/**
 * The fonts text is set in. A font is a file, which comes from outside a program, so that
 * evaluation does not wait for one: what asks for a font that is not here yet does without,
 * says so to the language with `awaiting`, and is worked out again once it is here.
 */

import { awaiting } from '@glisp/lang'
import { type Font, readFont } from '@qnu/typography'

/** The font of text that names none, and of text whose font is not to be had. */
export const DEFAULT_FONT = 'Noto Sans JP'

/** Where the file of each font that comes with the app is, from where the app is served. */
export const FONT_FILES: Readonly<Record<string, string>> = {
	'Noto Sans JP': 'fonts/NotoSansJP-Regular.otf',
}

/** A font installed on this machine, as the browser tells of it. */
interface InstalledFont {
	readonly fullName: string
	readonly postscriptName: string
	blob(): Promise<Blob>
}

const fonts = new Map<string, Font>()
/** The fonts installed on this machine, by what each is called in full, once they have been listed. */
const installed = new Map<string, InstalledFont>()
const asked = new Set<string>()
const missing = new Set<string>()
const listeners = new Set<() => void>()

/** Brings the bytes of a font by name, or null if there is no such font. */
type Source = (name: string) => Promise<ArrayBuffer | Uint8Array | null>
let source: Source | null = null

/**
 * The font called `name`, if it is here. If it is yet to come, this says so to the evaluation
 * in progress, and has it brought. A font whose file cannot be read is undefined for good.
 */
export function fontNamed(name: string): Font | undefined {
	const font = fonts.get(name)
	if (font !== undefined || missing.has(name)) return font
	// A name that no font here goes by is awaited too: one may, once those installed are listed.
	awaiting(`font:${name}`)
	bring(name)
	return undefined
}

function bring(name: string): void {
	if (asked.has(name)) return
	const local = installed.get(name)
	const bytes =
		local !== undefined
			? local.blob().then(blob => blob.arrayBuffer())
			: name in FONT_FILES && source !== null
				? source(name)
				: null
	if (bytes === null) return
	asked.add(name)
	bytes
		.then(bytes => {
			if (bytes === null) missing.add(name)
			// A file can hold several faces, of which the one by this name is meant.
			else fonts.set(name, readFont(bytes, local ? { name: local.postscriptName } : {}))
		})
		.catch(() => {
			// The browser hands over nothing of what is installed while the page is not to be seen,
			// so that is asked for again once it is. Otherwise its file could not be read, so it is
			// not to be had, and what names it stops waiting.
			if (local !== undefined && hidden()) {
				asked.delete(name)
				onceVisible(() => {
					for (const listener of listeners) listener()
				})
			} else missing.add(name)
		})
		.finally(() => {
			for (const listener of listeners) listener()
		})
}

/** Has the fonts that come with the app brought by `bring` from now on. */
export function setFontSource(bring: Source): void {
	source = bring
}

/** Puts a font here by its bytes, as a test does, or a host that already has the file. */
export function provideFont(name: string, bytes: ArrayBuffer | Uint8Array): void {
	fonts.set(name, readFont(bytes))
	missing.delete(name)
	for (const listener of listeners) listener()
}

/** Takes a font away again, for a test to start from nothing. */
export function forgetFont(name: string): void {
	fonts.delete(name)
	asked.delete(name)
	missing.delete(name)
}

/** Calls `listener` whenever a font has come, or has turned out not to be had. Returns how to stop. */
export function onFontsChange(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Every font there is to name: those that come with the app, then those installed here, once listed. */
export const fontNames = (): string[] => [
	...Object.keys(FONT_FILES),
	...[...installed.keys()].filter(name => !(name in FONT_FILES)).sort((a, b) => a.localeCompare(b)),
]

type LocalFonts = { queryLocalFonts(): Promise<InstalledFont[]> }
const localFonts = (): LocalFonts | null =>
	typeof window !== 'undefined' && 'queryLocalFonts' in window ? (window as unknown as LocalFonts) : null

/** Whether this browser can tell which fonts are installed, as Chrome and Edge can. */
export const canListInstalledFonts = (): boolean => localFonts() !== null

/**
 * Lists the fonts installed on this machine, for them to be named like any other. The browser
 * asks whoever is using it the first time, which it only does in answer to something they did,
 * such as a click. A font that was named before it could be had is asked for again.
 * @returns How many there are, or null if the browser cannot say or was told not to.
 */
export async function listInstalledFonts(): Promise<number | null> {
	const api = localFonts()
	if (api === null) return null
	if (listing !== null) return listing
	listing = listed(api)
	const count = await listing
	// Told not to, or told of none, it can be asked again another time.
	if (count === null || count === 0) listing = null
	return count
}

/** The listing in progress or done, so that it is asked for once. */
let listing: Promise<number | null> | null = null

async function listed(api: LocalFonts): Promise<number | null> {
	let found: InstalledFont[]
	try {
		found = await api.queryLocalFonts()
	} catch {
		return null
	}
	for (const font of found) {
		installed.set(font.fullName, font)
		if (missing.delete(font.fullName)) asked.delete(font.fullName)
	}
	for (const listener of listeners) listener()
	return found.length
}

/**
 * Lists them without asking, if whoever is using this has said before that it may. The browser
 * tells of none while the page is not to be seen, as one loaded in a tab behind another is not,
 * so then they are listed once it is.
 */
export async function listInstalledFontsIfAllowed(): Promise<number | null> {
	if (!canListInstalledFonts()) return null
	try {
		const { state } = await navigator.permissions.query({ name: 'local-fonts' as PermissionName })
		if (state !== 'granted') return null
		const count = await listInstalledFonts()
		if (count === null && hidden()) onceVisible(() => void listInstalledFontsIfAllowed())
		return count
	} catch {
		return null
	}
}

const hidden = (): boolean => typeof document !== 'undefined' && document.visibilityState !== 'visible'

/** Calls `then` the next time the page is to be seen. */
function onceVisible(then: () => void): void {
	const seen = (): void => {
		if (hidden()) return
		document.removeEventListener('visibilitychange', seen)
		then()
	}
	document.addEventListener('visibilitychange', seen)
}
