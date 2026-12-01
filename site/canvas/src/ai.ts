/**
 * Claude working on the program that is open, from the application itself: asked something in
 * words, about what is selected or all of it, it reads and edits the program with the same tools
 * an agent has through the MCP server. The key is the user's own, and goes from this page to the
 * API and nowhere else.
 */

import Anthropic from '@anthropic-ai/sdk'

import { type CanvasForAgent, doCall, type ImageResult } from './mcpBridge'
import { GUIDE_TOPICS, type GuideTopic, MCP_INSTRUCTIONS, MCP_TOOLS } from './mcpTools'

const MODEL = 'claude-opus-5-5'
/** As many turns of asking for tools as one request gets, so that one that goes round and round ends. */
const MAX_TURNS = 40

/** The pages of the guide, which the dev server reads from disk for an agent, here as part of the application. */
const GUIDE_PAGES = import.meta.glob<string>(['../agent/*.md', '../../../spec/{syntax,types,eval}.md'], {
	query: '?raw',
	import: 'default',
})

async function guideOf(topic: unknown): Promise<string> {
	const asked = (typeof topic === 'string' ? topic : 'start') as GuideTopic
	if (!GUIDE_TOPICS.includes(asked)) throw new Error(`There is no guide called ${String(topic)}: ${GUIDE_TOPICS.join(', ')}`)
	const path = asked.startsWith('spec-') ? `../../../spec/${asked.slice('spec-'.length)}.md` : `../agent/${asked}.md`
	const page = GUIDE_PAGES[path]
	if (page === undefined) throw new Error(`The guide ${asked} is not part of this build`)
	return page()
}

const TOOLS: Anthropic.Beta.BetaTool[] = MCP_TOOLS.map(({ name, description, inputSchema }) => ({
	name,
	description,
	input_schema: inputSchema as Anthropic.Beta.BetaTool.InputSchema,
}))

const isImage = (result: unknown): result is ImageResult =>
	typeof result === 'object' && result !== null && typeof (result as ImageResult).image === 'string' && typeof (result as ImageResult).mimeType === 'string'

/** What a tool came to, as what is said back of it: a picture as a picture, and anything else written out. */
function resultOf(result: unknown): Anthropic.Beta.BetaToolResultBlockParam['content'] {
	if (isImage(result)) {
		return [{ type: 'image', source: { type: 'base64', media_type: result.mimeType as 'image/png', data: result.image } }]
	}
	return typeof result === 'string' ? result : JSON.stringify(result ?? null)
}

export interface AskOptions {
	/** The user's own key for the Claude API. */
	readonly apiKey: string
	/** What is asked, in words. */
	readonly prompt: string
	readonly canvas: CanvasForAgent
	/** What it is doing now, to say while it works: the tool it is using, or that it is thinking. */
	readonly onStep?: (step: string) => void
	/** Stops it where it is. */
	readonly signal?: AbortSignal
}

export interface Asked {
	/** What it said at the end, in words. */
	readonly text: string
	/** It declined, which is said as it is and not as an answer. */
	readonly refused: boolean
}

/**
 * Asks Claude to do something with the program on the canvas, and lets it use the tools until it
 * is done. Each edit it makes is one of the program's own, through `canvas.edit`.
 */
export async function askAi({ apiKey, prompt, canvas, onStep, signal }: AskOptions): Promise<Asked> {
	// From a page, with the key of whoever is using it: nobody else's key is in what is served.
	const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
	// What is selected goes with what is asked, in full, as the tool would say it: it is what "this"
	// means, and there is then no asking for it before starting.
	const selection = canvas.selected().length === 0 && canvas.chosen().length === 0 ? null : await doCall(canvas, { tool: 'get_selection', args: {} })
	const about =
		selection === null
			? 'Nothing is selected on the canvas. What is asked is about the whole program. If it points at something with a word alone ("this", "これ"), say that nothing is selected and ask which is meant.'
			: [
					'This is what is selected on the canvas now, as get_selection gives it. A word that points without naming ("this", "these", "it", "これ", "それ") means this, the parts under "chosen" before the rows they are of, and what is asked is about it unless it says otherwise.',
					JSON.stringify(selection, null, 1),
				].join('\n\n')
	const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: `${about}\n\n${prompt}` }]

	for (let turn = 0; turn < MAX_TURNS; turn++) {
		onStep?.('Thinking…')
		const response = await client.beta.messages.create(
			{
				model: MODEL,
				max_tokens: 16000,
				betas: ['server-side-fallback-2026-07-01'],
				// A request that is declined is tried on the model the API falls back to, rather than only stopping.
				fallbacks: 'default',
				thinking: { type: 'adaptive' },
				output_config: { effort: 'medium' },
				// The same for every request, so it is read from the cache after the first.
				system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
				tools: TOOLS,
				messages,
			},
			{ signal }
		)
		const text = response.content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('\n').trim()
		if (response.stop_reason === 'refusal') return { text: response.stop_details?.explanation ?? text, refused: true }

		// All of what it said goes back as it is: what it thought and what it asked for, in their order.
		messages.push({ role: 'assistant', content: response.content })
		if (response.stop_reason === 'pause_turn') continue
		if (response.stop_reason !== 'tool_use') return { text, refused: false }

		const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
		for (const block of response.content) {
			if (block.type !== 'tool_use') continue
			onStep?.(block.name)
			const args = (typeof block.input === 'object' && block.input !== null ? block.input : {}) as Record<string, unknown>
			try {
				const result = block.name === 'guide' ? await guideOf(args.topic) : await doCall(canvas, { tool: block.name, args })
				results.push({ type: 'tool_result', tool_use_id: block.id, content: resultOf(result) })
			} catch (error) {
				// What went wrong is for it to read and go on from, as a problem in what it wrote is.
				results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: error instanceof Error ? error.message : String(error) })
			}
		}
		// All of them in the one message, as they were asked for together.
		messages.push({ role: 'user', content: results })
	}
	return { text: `Stopped after ${MAX_TURNS} turns without finishing.`, refused: false }
}

const SYSTEM = [
	'You are working inside Glisp Canvas, at the request of the person drawing in it.',
	MCP_INSTRUCTIONS,
	'Do what is asked by editing the program with the tools, then say in one or two plain sentences what you changed. If what is asked is a question, answer it without editing anything. Make the smallest edit that does it, and leave the rest of the program as it is.',
].join('\n\n')

/** What went wrong with a request, said for the person who made it. */
export function problemOf(error: unknown): string {
	if (error instanceof Anthropic.AuthenticationError) return 'The API key was not accepted. Check it in Preferences, under AI.'
	if (error instanceof Anthropic.PermissionDeniedError) return 'This API key is not allowed to use the model.'
	if (error instanceof Anthropic.RateLimitError) return 'The API is rate limited for this key. Try again in a little while.'
	if (error instanceof Anthropic.APIUserAbortError) return 'Stopped.'
	if (error instanceof Anthropic.APIConnectionError) return 'Could not reach the Claude API. Check the connection.'
	if (error instanceof Anthropic.APIError) return `The Claude API said: ${error.message}`
	return error instanceof Error ? error.message : String(error)
}
