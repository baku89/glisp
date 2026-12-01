/**
 * What an agent can do with the program on the canvas, as MCP says tools are: the dev server
 * lists them, and the canvas open from it does them (`mcpBridge`). This only says what they are.
 */

export interface McpTool {
	readonly name: string
	readonly description: string
	readonly inputSchema: {
		readonly type: 'object'
		readonly properties: Readonly<Record<string, { readonly type: string; readonly description: string; readonly [more: string]: unknown }>>
		readonly required?: readonly string[]
	}
}

const PATH = {
	type: 'string',
	description:
		'A slot path from the root: slot keys joined by "/", as read_program and slots_at list them, e.g. "binding:rect1/arg0".',
}

const none = { type: 'object', properties: {} } as const

/** What `guide` can be asked about: a page each, written for an agent, and the specification behind them. */
export const GUIDE_TOPICS = ['start', 'syntax', 'canvas', 'metadata', 'handles', 'spec-syntax', 'spec-types', 'spec-eval'] as const
export type GuideTopic = (typeof GUIDE_TOPICS)[number]

/** What an agent is told when it connects, before it has called anything. */
export const MCP_INSTRUCTIONS = [
	'Tools for the Glisp program open on Glisp Canvas, a vector drawing app whose project is a program: what is drawn is what the program comes to, and each edit here is one undo step there.',
	'Glisp is its own language, not Clojure or Scheme: no commas, no keywords, names are given with `=`, functions are `(=> [x: number] ...)`, metadata is `^{...}`. Call `guide` before writing any code: topic "start" for how to work, "syntax" for the language, "canvas" for what a program is and what is drawn, "metadata" for the keys a canvas reads, "handles" for giving a function handles on the canvas.',
	'Whatever you add has to be seen the moment it is added. A function you define says a default for each parameter that would otherwise start at nothing, as `r: (: Length default: 40)`, so that a call added from the canvas with nothing given draws something: a length of 0, an empty text or no points draws nothing. A row you add is given real sizes and a place in view, and a style, as a bare path has no look of its own.',
	'A function you define that comes to a path is taken hold of as any shape is: give it `box` in its metadata as well as `handles`, saying how its parameters change when the selection box around a call is scaled and turned, so that it goes with the box rather than standing still in it (topic "handles"). Leave out only what the shape cannot do, as `turn` for what stays upright, and check with handles_at that the box can scale it.',
	'A function of places can be a tool on the toolbar: bind it with `^{tool: true label: "…" icon: "…"}` and it is clicked (one place), dragged (two) or clicked at each place (`...places`), drawing a call of it where it was used.',
	'Select rows with select, and do what the menus do with list_actions and run_action.',
	'Read with read_program and slots_at. Find functions with `functions` and `signature` rather than guessing names. Edit the smallest slot with edit_at, add metadata with set_meta, and read the problems each edit returns. Look with render, and at handles with handles_at.',
	// What is pointed at with a word is what is selected: asked for by the tool, and never guessed at from the program.
	'When the person points at something with a word alone, in any language ("this", "these", "it", "that one", "the selected one", "これ", "それ", "この図形", "選んでるやつ"), they mean what is selected on the canvas: call get_selection before anything else, and take what it returns as what they mean, the parts under "chosen" before the rows they are of. If nothing is selected, say so and ask which they mean rather than picking one.',
].join(' ')

export const MCP_TOOLS: readonly McpTool[] = [
	{
		name: 'guide',
		description:
			'How to write Glisp and work on the canvas, a page per topic. Read "start" first, then what the task needs: "syntax" (the language), "canvas" (what a program is, what is drawn, paint, artboards, cards), "metadata" (every ^{...} key a canvas reads), "handles" (giving a function handles and a selection box). "spec-syntax", "spec-types" and "spec-eval" are the full specification, and long. Needs no canvas to be open.',
		inputSchema: {
			type: 'object',
			properties: { topic: { type: 'string', enum: [...GUIDE_TOPICS], description: '"start" if left out.' } },
		},
	},
	{
		name: 'read_program',
		description:
			'The Glisp program open on the canvas, as code, with the rows it draws and the slots at its top, each with its path, the type it expects and the type inferred for what is there.',
		inputSchema: none,
	},
	{
		name: 'slots_at',
		description: 'What is right under the slot at a path, to go into a program a level at a time, each with its path and types.',
		inputSchema: { type: 'object', properties: { path: PATH }, required: ['path'] },
	},
	{
		name: 'type_at',
		description:
			'The type the slot at a path expects, the type inferred for what is written there (without evaluating it), and whether that fits.',
		inputSchema: { type: 'object', properties: { path: PATH }, required: ['path'] },
	},
	{
		name: 'signature',
		description: 'How a function is called: its parameters and their types, what it returns, and its doc.',
		inputSchema: {
			type: 'object',
			properties: { name: { type: 'string', description: 'As it is written, e.g. "path.circle" or "vec2.reflect".' } },
			required: ['name'],
		},
	},
	{
		name: 'functions',
		description:
			'The functions there are to call. With no query, their names, grouped by what they are of (path, color, vec2 …). With one, as "circle" or "round corner", those whose name, label, aliases or doc have every word of it, each as how it is called and what it is for. Then `signature` for one in full.',
		inputSchema: {
			type: 'object',
			properties: { query: { type: 'string', description: 'Words to find, e.g. "offset" or "gradient". Leave out to list every name.' } },
		},
	},
	{
		name: 'check',
		description: 'What is wrong with the program, as checking it says, without running it.',
		inputSchema: none,
	},
	{
		name: 'edit_at',
		description:
			'Write Glisp code in place of what is at a path. Metadata, @ and #_ written there are part of what is replaced, and its name is kept. It is one step to undo on the canvas. Returns the problems the program has after.',
		inputSchema: {
			type: 'object',
			properties: { path: PATH, code: { type: 'string', description: 'Glisp code for that slot.' } },
			required: ['path', 'code'],
		},
	},
	{
		name: 'set_meta',
		description:
			'Add metadata to what is at a path, without rewriting it: the keys of a record, over what was said there before, as {label: "Disc"}, {min: 0 max: 100}, {canvas-at: [120 40]}, or {handles: (=> [c: point r: Length] [{at: c}])} on a function\'s definition to give its calls handles. A key given () is removed. One step to undo. Returns the problems the program has after. See guide "metadata" and "handles".',
		inputSchema: {
			type: 'object',
			properties: { path: PATH, meta: { type: 'string', description: 'A Glisp record of the keys to say, e.g. {label: "Disc" icon: "ph:circle"}.' } },
			required: ['path', 'meta'],
		},
	},
	{
		name: 'handles_at',
		description:
			'The handles the row at a path has on the canvas, each with its kind and where it is, how many guides it shows, whether the whole can be moved, and whether the selection box can scale it: to check what `handles` on a function came to, as render does not show them. Give it a row that is drawn, such as a call to the function, not the function itself.',
		inputSchema: { type: 'object', properties: { path: PATH }, required: ['path'] },
	},
	{
		name: 'write_program',
		description:
			'Replace the whole program with Glisp code: what it draws as [name = (…) …], the first in front, or a block {…}. Prefer edit_at for a change to part of it, which keeps the rest as written. It is one step to undo on the canvas.',
		inputSchema: {
			type: 'object',
			properties: { code: { type: 'string', description: 'The whole program.' } },
			required: ['code'],
		},
	},
	{
		name: 'get_selection',
		description:
			'What is selected on the canvas, in the order it was selected, each as its path, its code in full and its inferred type; and under "chosen", the parts picked within it, as the points chosen with the Edit Points tool are, which is what quick-add and apply go by first. This is what the person means by "this", "these", "it" or "これ" when they name nothing: call it first whenever they point at something that way.',
		inputSchema: none,
	},
	{
		name: 'refer',
		description:
			'Have what is at one path refer to what is at another, by name if it can or else by a relative path, so that it goes on being that as the other changes, rather than a copy of its value. One step to undo.',
		inputSchema: {
			type: 'object',
			properties: {
				source: { ...PATH, description: `Where the reference is written. ${PATH.description}` },
				target: { ...PATH, description: `What it refers to. ${PATH.description}` },
			},
			required: ['source', 'target'],
		},
	},
	{
		name: 'apply',
		description:
			'Call a function on what is selected, as quick-add on the canvas does. Each selected path goes into the first argument left of its type (of several of a type, the one listed first comes first; where the rest are listed does not matter). With every argument that some of them could be given, one more that is of what the function returns is where the call is written, in place of what was there: e.g. two points and a line with vec2.reflect make the point listed last the mirror image of the other. Otherwise it is a new row. One step to undo.',
		inputSchema: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'The function, as written, e.g. "vec2.reflect" or "path.circle".' },
				selected: {
					type: 'array',
					items: { type: 'string' },
					description: 'Paths to give it, in order. Leave it out for what is selected on the canvas.',
				},
				at: {
					type: 'array',
					items: { type: 'number' },
					description: 'Where a new shape goes around, as [x y]. [0 0] if left out.',
				},
			},
			required: ['name'],
		},
	},
	{
		name: 'render',
		description:
			'What the program draws: as a PNG image to look at (default), drawn from its SVG, or as the SVG text.',
		inputSchema: {
			type: 'object',
			properties: {
				format: { type: 'string', enum: ['png', 'svg'], description: '"png" (default) or "svg".' },
				width: { type: 'number', description: 'How wide a PNG is, in pixels. 800 if left out.' },
			},
		},
	},
	{
		name: 'select',
		description:
			'Select rows on the canvas, by path, as a click on them would: what the person sees selected, and what an action is done to. An empty list selects nothing.',
		inputSchema: {
			type: 'object',
			properties: { rows: { type: 'array', items: { type: 'string' }, description: 'Paths of the rows to select, as read_program lists them, e.g. "binding:rect1".' } },
			required: ['rows'],
		},
	},
	{
		name: 'list_actions',
		description:
			'What the application can do from its menus, each with its id, its label and what it is given: export, group, align, boolean operations and more. Pass a query to see only those it matches.',
		inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to find actions by, in their id or label.' } } },
	},
	{
		name: 'run_action',
		description:
			'Do one of the actions list_actions gives, as from a menu. What it is given is in order: a row by its path, several rows as a list of paths, and text as it is. With nothing given for rows it takes, it does what it does to what is selected.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'The id of the action, from list_actions.' },
				args: { type: 'array', description: 'What it is given, one for each of what it takes, in order.' },
			},
			required: ['id'],
		},
	},
]
