/**
 * Text as rich text, which is what a clipboard has of it beside its characters: HTML that says
 * the font, the size and what is between the characters, for whatever takes rich text to set it
 * as it was, and for text here to be kerned as it was when it comes back.
 */

/** What is added before characters, by where each is among them, in thousandths of an em. */
export type Kerns = ReadonlyArray<readonly [at: number, amount: number]>

export interface RichTextStyle {
	readonly size: number
	readonly font: string
	/** What is added after every character, in the units the size is in. */
	readonly letterSpacing: number
}

const escaped = (text: string): string =>
	text.replace(/[&<>]/g, c => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;')).replace(/\n/g, '<br>')

const px = (n: number): string => `${Number(n.toFixed(4))}px`

/**
 * `text` as HTML: all of it in one element that says how it is set, and each character that
 * something is added after in one of its own. CSS only has what is after a character, so what is
 * added before one is said of the one before it, on top of what is after every character.
 */
export function htmlOfText(text: string, kerning: Kerns, { size, font, letterSpacing }: RichTextStyle): string {
	const after = new Map(kerning.map(([at, amount]) => [at - 1, amount]))
	let inner = ''
	let plain = ''
	const flush = (): void => {
		inner += escaped(plain)
		plain = ''
	}
	for (let i = 0; i < text.length; i++) {
		const amount = after.get(i)
		if (amount === undefined || amount === 0) {
			plain += text[i]
			continue
		}
		flush()
		inner += `<span style="letter-spacing:${px(letterSpacing + (amount / 1000) * size)}">${escaped(text[i]!)}</span>`
	}
	flush()
	const family = `'${font.replace(/['\\]/g, '')}'`
	return `<span style="font-family:${family};font-size:${px(size)};letter-spacing:${px(letterSpacing)};white-space:pre-wrap">${inner}</span>`
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const unescaped = (text: string): string =>
	text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) =>
		name[0] === '#'
			? String.fromCodePoint(name[1]!.toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1)))
			: (ENTITIES[name.toLowerCase()] ?? whole)
	)

/** A length in CSS as so many thousandths of an em, at a size in pixels if it is in those. */
const thousandths = (length: string | undefined, size: number | null): number | null => {
	const [, n, unit] = /^(-?[\d.]+)(px|em)?$/.exec(length?.trim() ?? '') ?? []
	if (n === undefined) return null
	if (unit === 'em') return Number(n) * 1000
	return size !== null && size > 0 ? (Number(n) / size) * 1000 : null
}

const declared = (style: string, property: string): string | undefined =>
	new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i').exec(style)?.[1]

/** What is not text in HTML, though it is between tags. */
const UNSEEN = new Set(['style', 'script', 'head', 'title'])
/** What has no end of its own. */
const VOID = new Set(['br', 'meta', 'img', 'hr', 'link', 'input', 'wbr'])

/**
 * What rich text says its characters are, and what is added before each beyond what is after
 * every one of them: its kerning, as the spacing of each character over that of the element all
 * of it is in. Null where it cannot be read. Whoever asks is to see that the characters are those
 * they have, as HTML may say more or less than the text beside it.
 */
export function textOfHtml(html: string): { text: string; kerning: Kerns } | null {
	interface Open {
		readonly tag: string
		readonly spacing: number | null
		readonly size: number | null
	}
	const stack: Open[] = []
	/** The spacing after each character, as it is said. */
	const spacings: (number | null)[] = []
	let text = ''
	let base: number | null | undefined
	// A browser says where what was copied is, among what it puts around it.
	const fragment = /<!--StartFragment-->([\s\S]*)<!--EndFragment-->/.exec(html)?.[1] ?? html
	const body = fragment.replace(/<!--[\s\S]*?-->/g, '')
	for (const [token] of body.matchAll(/<[^>]*>|[^<]+/g)) {
		if (token[0] !== '<') {
			if (stack.some(({ tag }) => UNSEEN.has(tag))) continue
			const said = unescaped(token)
			// Outside of anything, what is between tags is how the HTML is laid out, and not what it says.
			if ((stack.length === 0 || stack.at(-1)!.tag === 'html' || stack.at(-1)!.tag === 'body') && said.trim() === '') continue
			text += said
			for (let i = 0; i < said.length; i++) spacings.push(stack.at(-1)?.spacing ?? null)
			continue
		}
		const [, closing, name = '', rest = ''] = /^<(\/?)([a-z][\w-]*)([^>]*)>$/i.exec(token) ?? []
		const tag = name.toLowerCase()
		if (tag === '') continue
		if (closing) {
			const at = stack.map(open => open.tag).lastIndexOf(tag)
			if (at >= 0) stack.length = at
			continue
		}
		if (tag === 'br') {
			text += '\n'
			spacings.push(null)
		}
		if (VOID.has(tag) || rest.endsWith('/')) continue
		const style = /style\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(rest)
		const css = unescaped(style?.[1] ?? style?.[2] ?? '')
		const above = stack.at(-1)
		const sizeSaid = /^([\d.]+)px$/.exec(declared(css, 'font-size')?.trim() ?? '')
		const sizeNow = sizeSaid ? Number(sizeSaid[1]) : (above?.size ?? null)
		const spacing = thousandths(declared(css, 'letter-spacing'), sizeNow) ?? above?.spacing ?? null
		// What all of it is in says what is after every character, which is not kerning.
		if (base === undefined && !UNSEEN.has(tag) && tag !== 'html' && tag !== 'body') base = spacing
		stack.push({ tag, spacing, size: sizeNow })
	}
	const kerning = spacings.flatMap((spacing, i): Array<readonly [number, number]> => {
		const amount = Math.round((spacing ?? 0) - (base ?? 0))
		return amount === 0 || i + 1 >= text.length ? [] : [[i + 1, amount]]
	})
	return { text, kerning }
}
