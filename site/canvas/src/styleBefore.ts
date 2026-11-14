/**
 * What was written when `style` took how a path is drawn as arguments of its own, as it is
 * written now, with that in a record: `(style p fill: "red")` is `(style p {fill: "red"})`, and
 * a path that went to one of those arguments, as `./a/fill:`, goes on into the record, as
 * `./a/paint:/fill:`.
 */

import { type AST, childAt, eachPath, enterNode, type Env, keySegment, parse, PathAST, print, rootFrame, withoutMeta } from '@glisp/lang'

/** What `style` took after the path, in that order. It is what was, so it does not grow. */
const BEFORE = ['fill', 'stroke', 'width', 'cap', 'join', 'dash', 'dashOffset', 'miterLimit']

const PAINT = 'paint'

interface Part {
	readonly start: number
	readonly end: number
}

/** What is written directly in the call that opens at `open`, and where it closes, if it does. */
function partsOfCall(text: string, open: number): { parts: Part[]; close: number } | null {
	const parts: Part[] = []
	let depth = 1
	let start = -1
	const flush = (end: number) => {
		if (start >= 0) parts.push({ start, end })
		start = -1
	}
	for (let i = open + 1; i < text.length; i++) {
		const c = text[i]!
		if (c === '"') {
			if (start < 0) start = i
			i++
			while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
			if (i >= text.length) return null
		} else if (depth === 1 && /\s/.test(c)) {
			flush(i)
		} else if (depth === 1 && c === ';') {
			flush(i)
			while (i < text.length && text[i] !== '\n') i++
		} else if ('([{'.includes(c)) {
			if (start < 0) start = i
			depth++
		} else if (')]}'.includes(c)) {
			if (--depth === 0) {
				flush(i)
				return { parts, close: i }
			}
		} else if (start < 0) {
			start = i
		}
	}
	return null
}

/**
 * Where each path between `start` and `end` begins that goes out to what all of that is in, or
 * further: once that is in a record, it is one more level out to the same place.
 */
function pathsOutOf(text: string, start: number, end: number): number[] {
	const found: number[] = []
	let depth = 0
	for (let i = start; i < end; i++) {
		const c = text[i]!
		if (c === '"') {
			i++
			while (i < end && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
		} else if (c === ';') {
			while (i < end && text[i] !== '\n') i++
		} else if ('([{'.includes(c)) {
			depth++
		} else if (')]}'.includes(c)) {
			depth--
		} else if (c === '.' && (i === start || /[\s([{]/.test(text[i - 1]!))) {
			const ups = /^(?:\.\.\/)*/.exec(text.slice(i, end))![0].length / 3
			if ((ups > 0 || text.startsWith('./', i)) && ups >= depth) found.push(i)
			while (i < end && !/[\s()[\]{}]/.test(text[i]!)) i++
			i--
		}
	}
	return found
}

const KEY = /^[A-Za-z][\w-]*\??:$/

/** `text`, with the call to `style` that opens at `open` given a record, if it was not. */
function withRecordAt(text: string, open: number): string {
	const call = partsOfCall(text, open)
	if (call === null) return text
	const said = (part: Part): string => text.slice(part.start, part.end)
	const given = call.parts.slice(1)
	const firstKey = given.findIndex(part => KEY.test(said(part)))
	const keys = firstKey < 0 ? [] : given.slice(firstKey).filter((_, i) => i % 2 === 0)
	// What it says by a name that is not one of those is not from then, or not for here to follow.
	if (keys.some(part => !BEFORE.includes(said(part).replace(/\??:$/, '')))) return text
	const placed = given.slice(0, firstKey < 0 ? given.length : firstKey)
	// A name or metadata on what is given by place leaves no telling which place each is.
	const plain = placed.every(part => said(part) !== '=' && !said(part).startsWith('^'))
	// Past the path, what was given by place was a color first. What is not, is how it is drawn already.
	const byPlace = plain && placed[1] !== undefined && said(placed[1]).startsWith('"') ? placed.slice(1) : []
	if (byPlace.length > BEFORE.length) return text
	const first = byPlace[0] ?? keys[0]
	const last = given.at(-1)
	if (first === undefined || last === undefined) return text
	// At the same place, what is put in first ends up last: the path, then what it is said by, then the brace.
	const edits = [
		{ at: last.end, text: '}', rank: 0 },
		...pathsOutOf(text, first.start, last.end).map(at => ({ at, text: text.startsWith('./', at) ? '.' : '../', rank: 0 })),
		...byPlace.map((part, i) => ({ at: part.start, text: `${BEFORE[i]}: `, rank: 1 })),
		{ at: first.start, text: '{', rank: 2 },
	].sort((a, b) => b.at - a.at || a.rank - b.rank)
	return edits.reduce((out, edit) => out.slice(0, edit.at) + edit.text + out.slice(edit.at), text)
}

/** `source`, with every call to `style` given how to draw as a record. What is so already stays. */
export function withPaintRecords(source: string): string {
	const opens = [...source.matchAll(/\(style(?=\s)/g)].map(match => match.index)
	// From the last, so that one within another is done first, and none before it has moved.
	return opens.reverse().reduce(withRecordAt, source)
}

const isStyle = (ast: AST): boolean => ast.kind === 'call' && print(ast.head) === 'style'

/** The segments of a path, going by way of the record where they went to what is now in it, or null if none did. */
function throughPaint(segments: PathAST['segments'], env: Env): PathAST['segments'] | null {
	const out: Array<PathAST['segments'][number]> = []
	let frame: Env = env
	let here: AST | null = frame?.ast ?? null
	let entered = true
	let changed = false
	/** On to what `segment` reaches from here, or false where it reaches nothing. */
	const step = (segment: PathAST['segments'][number]): boolean => {
		out.push(segment)
		const holder = here === null ? null : withoutMeta(here)
		const child = holder === null ? null : childAt(holder, segment, frame)
		if (holder === null || child === null) return false
		if (!entered) frame = enterNode(holder, frame)
		here = child
		entered = false
		return true
	}
	for (const [i, segment] of segments.entries()) {
		if (segment === '/' || segment === '..') {
			if (segment === '/') frame = rootFrame(env)
			else if (entered) frame = frame?.parent ?? null
			here = frame?.ast ?? null
			entered = true
			out.push(segment)
			continue
		}
		const holder = here === null ? null : withoutMeta(here)
		const wasArgument =
			holder !== null &&
			isStyle(holder) &&
			BEFORE.some(key => keySegment(key) === segment) &&
			childAt(holder, segment, frame) === null
		if (wasArgument) changed = true
		if ((wasArgument && !step(keySegment(PAINT))) || !step(segment)) {
			// Past what cannot be followed, it stays as written.
			if (wasArgument && out.at(-1) !== segment) out.push(segment)
			out.push(...segments.slice(i + 1))
			break
		}
	}
	return changed ? out : null
}

/**
 * `source` as it is written now, from when `style` took how to draw as its own arguments. `env`
 * is where it stands, for where its paths go. What cannot be read keeps its paths as they are.
 */
export function styledByRecord(source: string, env: Env): string {
	const written = withPaintRecords(source)
	let ast: AST
	try {
		ast = parse(written)
	} catch {
		return written
	}
	const edits: Array<{ start: number; end: number; text: string }> = []
	eachPath(ast, env, (path, at) => {
		const range = path.source
		if (range === undefined || range.text !== written) return
		const segments = throughPaint(path.segments, at)
		if (segments !== null) edits.push({ start: range.start, end: range.end, text: new PathAST(segments).printStructural() })
	})
	return edits
		.sort((a, b) => b.start - a.start)
		.reduce((out, { start, end, text }) => out.slice(0, start) + text + out.slice(end), written)
}
