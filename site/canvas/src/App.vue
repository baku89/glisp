<script setup lang="ts">
import { pathsTogether } from '@glisp/tweeq'
import { useMultiSelectStore } from 'tweeq/stores/multiSelect'
import { canBeCard, cardsOf, iconOfColor, valueTypesIn, withCallOver, withCardAt, withCardNamed, withCardsMoved, withoutCard, withValueAdded , withActionAdded , withEmitterAdded } from './cards'
import { extractedValueAt } from '@glisp/tweeq/multiRows'
import { type Program, isProgram } from '@glisp/tweeq/structure'
import { isEmitter, type AST, buildPrelude, type Env, evaluate, infer, type IO, isIO, LetAST, makeType, parse, print, pushLetFrame, SymAST, type TypeValue, typeFits, unwrapLazy, VecAST } from '@glisp/lang'
import type { ActionItemOptions, ActionOptions } from 'tweeq/stores/actions'

import { actionCall } from './actionCall'
import { EMITTERS_TO_ADD, type EmitterSources, exposeTriggers, listening, triggerSaid, triggersOf, watching, withEmitters } from './emitters'
import { actionAsked, actionIcon, actionIdOf, actionsFrame, actionValues, nameOfAction } from './actionValues'
import { hasOffer, numbersAt, numbersOfSnap, type Offer, offersOf } from './offers'
import {
	AstEditor,
	AstMultiInspector,
	AstProgramCode,
	formatOneExpression,
	inspectionOf,
	useGlispDocument,
} from '@glisp/tweeq'
import { combined, type Filter, filtersFor, functionsOfProgram, nameMadeBy, wrappedAt } from '@glisp/tweeq/filters'
import { copiedBySlotCommand, copiedRows, reach, slotCommandAt, withBlanks, withSlotCommand } from '@glisp/tweeq/rowsClipboard'
import { typeTip } from '@glisp/tweeq/typeTip'
import { MAIN, PIPE_ICON, MAIN_ROW, layersOf, renameBindingAt, writtenReference, withLayerAdded, SLOT_COMMANDS, type SlotCommand, slotCommandOfKey, titleOf } from '@glisp/tweeq/structure'
import { useCssVar, useEventListener, useMediaQuery } from '@vueuse/core'
import type { mat2d } from 'linearly'
import { App as TqApp } from 'tweeq/App'
import { Icon } from 'tweeq/Icon'
import { useAppConfigStore } from 'tweeq/stores/appConfig'
import { useActionsStore } from 'tweeq/stores/actions'
import * as Bndr from 'bndr-js'
import { bindOfEvent, capturingBind, sameBind } from 'tweeq/InputBind'
import { InputButton } from 'tweeq/InputButton'
import { useModalStore } from 'tweeq/stores/modal'
import { useThemeStore } from 'tweeq/stores/theme'
import { Menu, type MenuItem } from 'tweeq/Menu'
import { Popover } from 'tweeq/Popover'
import { InputNumber, scaledBy } from 'tweeq/InputNumber'
import { TitleBar } from 'tweeq/TitleBar'
import { useToastStore } from 'tweeq/Toast'
import { choiceRequests, choices, easeWriter, type RowMark, useHostDelete } from '@glisp/tweeq'
import { vTooltip } from 'tweeq/Tooltip'
import { initTweeq } from 'tweeq/useTweeq'
import { onScopeDispose, computed, markRaw, nextTick, provide, ref, shallowRef, useTemplateRef, watch, watchEffect } from 'vue'

import { canListInstalledFonts, FONT_FILES, fontNames, listInstalledFonts, listInstalledFontsIfAllowed, onFontsChange, setFontSource } from './fonts'

import CanvasView from './CanvasView.vue'
import DialPreferences from './DialPreferences.vue'
import AiPreferences from './AiPreferences.vue'
import { isProgramTool } from './brushes'
import { toolsOfProgram } from './programTools'
import { useAiKey } from './aiKey'
import { exportSvg } from './files'
import { type CanvasForAgent, listenForAgent } from './mcpBridge'
import { sourceOfProgram } from '@glisp/tweeq/programSource'
import { inspectRows } from '@glisp/tweeq/multiRows'
import FileTabs from './FileTabs.vue'
import { isPipeAt, isPipeStepAt, nextStepOf, withPipeAround } from './pipes'
import { type GestureEvent, pinchFactor, zoomsItself } from './pinch'
import { useFileTabs } from './useFileTabs'
import { useDial } from './useDial'
import FloatPanel from './FloatPanel.vue'
import { iconOfFunction, SHAPE_ICONS } from './functionIcons'
import { withAliases } from './actionAliases'
import QuickAdd, { type QuickAddItem } from './QuickAdd.vue'
import { addablesIn, areGuides, changesGuides, concerning, fillersAt, nodeOf, nodesGiving, nodesIn, nodesOnWire, nodesTaking, withAdded, withFilled, withNumberTyped } from './quickAdd'
import { flippedRelation, relationOf } from './relations'
import { ARTBOARD_ICON, AXES_ICON, type ArtboardValue, easeWritten, fieldOf, isArtboard, iconOfPath, inkOn, isStyled, lineType, pointCloudType, type Paint, type Path, PathValue, RAY_ICON, rayType, rectType, SHOWN_WHOLE, STRAIGHT_LINE_ICON, withGraphics, isRect, type RectValue, type Vec } from './graphics'
import NodeGraph, { type WireEnd } from './NodeGraph.vue'
import {
	blockAt,
	connected,
	disconnected,
	graphOf,
	type GraphNode,
	rowOfNode,
	withBlockAround,
	withInputExtracted,
	withNodeOnWire,
	type GraphEdge,
	NODE_WIDTH,
	HEADER_HEIGHT,
	ROW_HEIGHT,
	withValue,
	blockAround,
	withBlockAt,
	withNode,
	withNodesAt,
	withNodesPasted,
	withoutNodes,
	BODY,
	RESULT,
	RESULT_INPUT,
	withBodyNamed,
	withAlias,
	withAliasOnWire,
	withNodeInto,
	withNodeTaking,
	grown,
} from './nodeGraph'
import { keptReferences, withStepKept } from '@glisp/tweeq/keptReferences'
import PaintControls from './PaintControls.vue'
import ToolPanel from './ToolPanel.vue'
import { alone, type Place } from './panelLayout'
import { PANEL_DOCK, usePanelLayout } from './usePanelLayout'
import { paintPlace, withPaintCopied, withPaintReferred, withPaintsSwapped } from './paintArguments'
import { switchPaintFront } from './paintFront'
import { loadedSource, PAINT_ROW, paintOfAttributes, shapeAttributesOf, sourceOfAttributes, textStyleOf, withAttribute, withPaintAdded, withPaintTaken } from './toolAttributes'
import { checkWork, onWorkDone } from './heavy'
import { startHeavyWork } from './heavyRunner'
import IsolationBar from './IsolationBar.vue'
import Preferences, { type Appearance } from './Preferences.vue'
import { toastOf } from './toastAction'
import { RULER_THICKNESS } from './rulers'
import RowName from './RowName.vue'
import {
	pickedRows,
	type Arrange,
	arranged,
	pasteStep,
	withRowsMoved,
	type Area,
	crumbsOf,
	boundsOfRows,
	exportedRows,
	generalizedRows,
	partiallyAppliedAt,
	freeName,
	namesIn,
	grouped,
	nameOfRow,
	rowCalled,
	rowsAbout,
	ungrouped,
	viewToFit,
	withFileDropped,
	withSolid,
	withAxesToggled,
	withGraphPaperToggled,
} from './rows'
import { solidOf, canIsolate, isDrawnAt, hasRow, diveAt, drawsAt, axesCall, graphPaperCall, isOfCanvasAt, isWithin, paintAt, paintedRow, pathOfRow, rowsPaintedBy, rowsToTake, valueOfRow, withPaintOfRows, withoutUnfitStyle, withLayersFromOrder, writtenAsNow, isOutlined, sceneOf, referredOnto, type SnapPoint, withTextExpanded, nearestCallOf, isArtboardRow, elementsHeldIn } from './scene'
import { boardOf, withLayerOnto } from './artboards'
import {
	actionTypesOver,
	argumentType,
	blocklessType,
	pipelessType,
	blockType,
	copyableType,
	exportableType,
	ungroupableType,
	cardableType,
	cardType,
	drawingType,
	numberType,
	textType,
	toastIconType,
	pathType,
	rowType,
	type Selected,
	selectedOf,
	slotTypes,
	valueTextOf,
} from './selection'
import { bindingsOfSvg, programInFile, svgOfProgram, svgOfRows } from './svg'
import { styledByRecord } from './styleBefore'
import ToolBar from './ToolBar.vue'
import WorkStatus from './WorkStatus.vue'
import { arranged as arrangedTools, barPanel, type FirstTools, MAIN_BAR } from './toolbar'

initTweeq('app.glisp.canvas', { accentColor: '#1473e6' })

const theme = useThemeStore()
const prefersDark = useMediaQuery('(prefers-color-scheme: dark)')
/** Light or dark: as the system is, unless the preferences say one of them. */
const appearance = useAppConfigStore().ref<Appearance>('glisp.canvas.appearance', 'system')
watchEffect(() => {
	const dark = appearance.value === 'system' ? prefersDark.value : appearance.value === 'dark'
	theme.colorMode = dark ? 'dark' : 'light'
})

const EXAMPLE = `{
  radius = 60
  main = [
    c = (path.circle [240 200] radius)
    r = (path.rect [360 140] [160 120])
    axes1 = (axes)
    graphPaper1 = (graphPaper "dots")
  ]
}`

/**
 * A program to read to see how one is written. What is only said is the graph, in any order,
 * and the vector is what is drawn, the first in front, as it is on top in a list of layers.
 */
const NEW_SKETCH = `{
  ; What is only named is not drawn, and it does not matter which comes first.
  size = 120
  gap = 20
  ring = (path.circle [0 0] size)

  ; What it draws is main, which is what it comes to. What comes first is in front,
  ; and on top in Project.
  main = [
    ; A vector with names in it is a group, which goes on the canvas as one.
    marks = [
      left = (style (path.circle [-60 0] 16) {fill: "#ffffff"})
      right = (style (path.circle [60 0] 16) {fill: "#ffffff"})
    ]

    ; Made from what is named above, which itself draws nothing.
    disc = (style ring {fill: "#1473e6"})
    halo = (style (path.offset ring gap) {stroke: "#1473e6" width: 2})

    ; A name lets the rest of it refer to this, by its name in here, or by a path from anywhere.
    plate = (style (path.rect [-200 -200] [400 400]) {fill: "#f0ece2"})

    ; These are layers like the rest: moved to the front, they cover what is behind.
    axes1 = (axes)
    graphPaper1 = (graphPaper "dots")
    solid1 = (solid "#ffffff")
  ]
}`

// The program stays across reloads, as source, in this browser.
const STORAGE_KEY = 'glisp.canvas.source'

/**
 * A program as written now, from what was written before: `style` was once a member of
 * `path`, what a rectangle starts from was once its `topLeft`, what was drawn went by the
 * order of its bindings, and how a path is drawn was said to `style` itself.
 */
const graphicsEnv = withGraphics(buildPrelude())
function fromBefore(source: string): string {
	const written = styledByRecord(writtenAsNow(source), graphicsEnv)
	try {
		return print(withLayersFromOrder(parse(written), graphicsEnv))
	} catch {
		return written
	}
}

const readsBack = (source: string): boolean => {
	try {
		return isProgram(parse(source))
	} catch {
		return false
	}
}

function stored(): string | null {
	try {
		const source = localStorage.getItem(STORAGE_KEY)
		const kept = source === null ? null : fromBefore(source)
		return kept !== null && readsBack(kept) ? kept : null
	} catch {
		return null
	}
}

/** Each env a program is read in has the actions in it, which are said once they are all there. */
const actionFrames: ReturnType<typeof actionsFrame>[] = []
// What fires something to do is a row of it, wherever it is inspected.
exposeTriggers()

/** Where the things that happen come from here: the keyboard, and the clock. Only once one is listened to. */
let keyboard: ReturnType<typeof Bndr.keyboard> | undefined
const emitterSources: EmitterSources = {
	press(bind, next) {
		// What is pressed while a bind is being captured is for that, and fires nothing.
		const heard = (): void => {
			if (!capturingBind.value) next()
		}
		const button = bind.startsWith('gamepad:') ? bind.slice('gamepad:'.length) : null
		const pressed =
			button !== null
				? Bndr.gamepad().button(/^\d+$/.test(button) ? Number(button) : (button as Bndr.ButtonName)).down()
				: (keyboard ??= Bndr.keyboard()).hotkey(bind, { capture: true, preventDefault: true })
		pressed.on(heard)
		return () => pressed.off(heard)
	},
	interval(ms, next) {
		const timer = window.setInterval(next, ms)
		return () => window.clearInterval(timer)
	},
	timeout(ms, next) {
		const timer = window.setTimeout(next, ms)
		return () => window.clearTimeout(timer)
	},
	now: () => performance.now(),
}
const withActions = (parent: Env): Env => {
	const frame = actionsFrame(withEmitters(withGraphics(parent), emitterSources))
	actionFrames.push(frame)
	return frame.env
}
const document = useGlispDocument(stored() ?? EXAMPLE, { env: withActions })

const toasts = useToastStore()
/** What says that what referred to something deleted is now a value, while it does. */
let keptToast: number | null = null
/**
 * That `rows` referred to what has just been deleted and are now what they came to, said out
 * of the way: with going back to `before`, just before the deleting, whatever is done since,
 * as a step of its own, for that to be undone too.
 */
function sayKept(rows: readonly string[], before: AST): void {
	const names = [...new Set(rows.map(row => /^binding:([^/]+)/.exec(row)?.[1] ?? row))]
	const listed = names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
	if (keptToast !== null) toasts.dismiss(keptToast)
	keptToast = toasts.show({
		icon: 'mdi:link-variant-off',
		tone: 'warning',
		message: `${listed} referred to what was deleted, and ${names.length === 1 ? 'keeps the value it' : 'keep the values they'} had.`,
		actions: [
			{
				label: 'Revert',
				tooltip: 'Back to just before it was deleted. This can be undone.',
				perform: () => {
					// Not more of whatever was done last, which undoing it would take away with it.
					document.release()
					if (isProgram(before)) document.setRoot(before)
				},
			},
		],
	})
}

watch(document.root, root => {
	const source = print(root)
	if (!readsBack(source)) return
	try {
		localStorage.setItem(STORAGE_KEY, source)
	} catch {
		// With nowhere to keep it, it lasts as long as the page.
	}
})

/** A tool's key is said only here. What runs it and what says so all come from this. */
/** What takes a path, but is what the inspector says of one, more than something around it. */
const NOT_FILTERS: ReadonlySet<string> = new Set(['style', 'solid'])

const TOOLS = [
	{ name: 'select', label: 'Select', key: 'v', icon: 'ph:cursor-fill' },
	{ name: 'points', label: 'Edit Points', key: 'a', icon: 'ph:cursor' },
	{ name: 'eyedropper', label: 'Eyedropper', key: 'i', icon: 'ph:eyedropper' },
	{ name: 'pen', label: 'Pen', key: 'p', icon: 'ph:pen-nib' },
	{ name: 'pencil', label: 'Pencil', key: 'b', icon: 'ph:pencil-simple' },
	{ name: 'text', label: 'Text', key: 't', icon: 'ph:text-t' },
	{ name: 'artboard', label: 'Artboard', key: 'f', icon: ARTBOARD_ICON },
	{ name: 'guide', label: 'Guide', key: 'g', icon: 'ph:crosshair-simple' },
	{ name: 'rect', label: 'Rectangle', key: 'r', icon: SHAPE_ICONS.rect },
	{ name: 'ellipse', label: 'Ellipse', key: 'o', icon: SHAPE_ICONS.circle },
	{ name: 'ngon', label: 'Polygon', key: 'n', icon: SHAPE_ICONS.ngon },
	{ name: 'star', label: 'Star', icon: SHAPE_ICONS.star },
	{ name: 'roundRect', label: 'Rounded Rectangle', icon: SHAPE_ICONS.roundRect },
	{ name: 'grid', label: 'Grid', icon: SHAPE_ICONS.grid },
	{ name: 'superellipse', label: 'Superellipse', icon: SHAPE_ICONS.superellipse },
	{ name: 'capsule', label: 'Capsule', icon: SHAPE_ICONS.capsule },
	{ name: 'fan', label: 'Fan', icon: SHAPE_ICONS.fan },
	{ name: 'spiral', label: 'Spiral', icon: SHAPE_ICONS.spiral },
	{ name: 'clothoid', label: 'Clothoid', icon: SHAPE_ICONS.clothoid },
	{ name: 'spray', label: 'Spray', icon: 'ph:spray-bottle' },
	{ name: 'arcStrip', label: 'Arc Strip', icon: 'ph:wave-sine' },
	{ name: 'triangleStrip', label: 'Triangle Strip', icon: 'ph:triangle' },
	{ name: 'radial', label: 'Radial Lines', icon: 'ph:asterisk' },
	{ name: 'dubins', label: 'Dubins Path', icon: 'ph:path' },
	{ name: 'belt', label: 'Belt', icon: SHAPE_ICONS.belt },
] as const
const tool = ref<(typeof TOOLS)[number]['name'] | `program:${string}`>('select')

/** What is on the bar at first: what is taken up most often each in a place of its own, and the rest of what is drawn in one folder. */
const FIRST_TOOLS: FirstTools = {
	shown: [
		'select',
		'points',
		'artboard',
		'eyedropper',
		'pen',
		'pencil',
		'text',
		'rect',
		'ellipse',
		{
			tools: ['capsule', 'roundRect', 'ngon', 'star', 'superellipse', 'fan', 'grid', 'spiral', 'clothoid', 'spray', 'arcStrip', 'triangleStrip', 'radial', 'dubins', 'belt', 'guide'],
			active: 'capsule',
		},
	],
	stowed: [],
}
const toolsKept = useAppConfigStore().ref<unknown>('glisp.canvas.tools', null)
/** What is on the bar with the tools that is turned on and off, by the names it is arranged by. */
const TOGGLE_NAMES = ['dimensions', 'snapping', 'referring'] as const
/** The line between the tools and those, at first. */
const FIRST_DIVIDER = 'divider:1'
/** The tools the program has of its own, as functions it says are tools: on the bar with the rest, after them at first. */
const programTools = computed(() => {
	const root = document.root.value
	return isProgram(root) ? toolsOfProgram(root, document.env.value) : []
})
const toolArrangement = computed(() =>
	arrangedTools(toolsKept.value, { ...FIRST_TOOLS, shown: [...FIRST_TOOLS.shown, ...programTools.value.map(({ name }) => name), FIRST_DIVIDER, ...TOGGLE_NAMES] })
)
// A tool of the program's that it no longer has is put down, for the one that points at what is there.
watch(programTools, tools => {
	if (isProgramTool(tool.value) && !tools.some(({ name }) => name === tool.value)) tool.value = 'select'
})
/** The tool, if it is one that draws: the others point at what is there. */
const drawing = computed(() =>
	tool.value === 'select' || tool.value === 'points' || tool.value === 'eyedropper' ? null : tool.value
)

/** What tools make things from, which stays with the app whatever the program is. */
const toolSource = useAppConfigStore().ref<string | null>('glisp.canvas.tool.attributes', null)
const toolDocument = useGlispDocument(loadedSource(toolSource.value), { env: withGraphics })

// A font is brought from where the app is served, and what did without it is worked out again
// once it is here: nothing of the program has changed, so each document is told to read anew.
setFontSource(async name => {
	const file = FONT_FILES[name]
	if (file === undefined) return null
	const response = await fetch(import.meta.env.BASE_URL + file)
	return response.ok ? response.arrayBuffer() : null
})
// What a font can be is picked from a list, which grows once those installed here are listed.
choices.set('fonts', fontNames())
// An ease made by an editor is written as the canvas has it: `ease.bias`, `ease.hold` and the like.
easeWriter.write = ease => easeWritten(ease as (u: number) => number)
void listInstalledFontsIfAllowed()
// The browser only asks whether it may tell of them in answer to something done, which taking the field is.
choiceRequests.set('fonts', () => void listInstalledFonts())
/** Works out again what did without something that is here now. */
function workOutAgain(): void {
	for (const each of [document, toolDocument]) {
		// The same program as another root, since what a canvas keeps of a root, it keeps by the
		// root being the one it was. Not an edit: nothing to undo.
		const root = each.root.value
		const same = root.kind === 'vec' ? new VecAST(root.elements) : new LetAST(root.bindings, root.body)
		each.adjust(Object.assign(same, { trivia: root.trivia, source: root.source }))
	}
}
onFontsChange(() => {
	choices.set('fonts', fontNames())
	workOutAgain()
})
// Heavy work is done away from the page, which goes on answering, and ESC stops it.
startHeavyWork()
onWorkDone(workOutAgain)
watch(document.root, checkWork, { flush: 'post' })
watch(toolDocument.root, root => (toolSource.value = sourceOfAttributes(root)))
const toolAttributes = computed(() => ({
	paint: paintOfAttributes(toolDocument.root.value, toolDocument.env.value),
	shape: shapeAttributesOf(toolDocument.root.value, toolDocument.env.value),
	textStyle: textStyleOf(toolDocument.root.value, toolDocument.env.value),
}))
const toolPanelOpen = useAppConfigStore().ref('glisp.canvas.tool.open', true)
const PROJECT_PANEL = 'glisp.canvas.project'
const CODE_PANEL = 'glisp.canvas.code'
const INSPECTOR_PANEL = 'glisp.canvas.inspector'
const NODES_PANEL = 'glisp.canvas.nodes'
const TOOL_PANEL = 'glisp.canvas.tool'
/** Where the panels are, which they go by, and which is kept across reloads. */
const $stage = useTemplateRef<HTMLElement>('$stage')
const panels = usePanelLayout($stage, 'glisp.canvas.panels', [
	{
		groups: [{ tabs: [PROJECT_PANEL, CODE_PANEL], active: PROJECT_PANEL }],
		side: 'left',
		inset: 0,
		along: 0,
		full: false,
	},
	{ groups: [alone(INSPECTOR_PANEL)], side: 'right', inset: 0, along: 0, full: false },
	{ groups: [alone(TOOL_PANEL)], side: 'left', inset: 0, along: 'end', full: false },
	{ groups: [alone(barPanel(MAIN_BAR))], side: 'bottom', inset: 0, along: 'middle', full: false },
], () => {
	// The other bars, of tools taken off of one, are panels too, which go where they were let go of.
	const stage = $stage.value
	const [width, height] = [stage?.clientWidth ?? 1000, stage?.clientHeight ?? 800]
	return new Map(
		toolArrangement.value.bars.flatMap(({ id, x, y }): [string, Place][] =>
			id === MAIN_BAR ? [] : [[barPanel(id), { side: x < 0.5 ? 'left' : 'right', inset: Math.round(Math.max(1, (x < 0.5 ? x : 1 - x) * width - 24)), along: Math.round(Math.max(0, y * height - 24)) }]]
		)
	)
}, {
	// The nodes of a block are over the canvas once they are asked for, away from the edges.
	[NODES_PANEL]: { side: 'left', inset: 340, along: 120 },
})
provide(PANEL_DOCK, panels)
const panelJoining = panels.joining
const toolInHand = computed(
	() => TOOLS.find(({ name }) => name === tool.value) ?? programTools.value.find(({ name }) => name === tool.value) ?? TOOLS[0]
)

/** A drag says its numbers exactly, and they can be typed once it is let go of. */
const dimensionsOn = useAppConfigStore().ref('glisp.canvas.dimensions', false)

/** Rulers along the top and the left edge of the window, which the panels float over. */
const rulersOn = useAppConfigStore().ref('glisp.canvas.rulers', true)
const titleBarHeight = useCssVar('--titlebar-area-height', $stage)
/** Where they go on the canvas, which goes on up under the title bar. */
const rulers = computed(() => (rulersOn.value ? { left: 0, top: parseFloat(titleBarHeight.value ?? '') || 0 } : null))
/** Where the way back out of what is isolated goes: under the ruler along the top, if there is one. */
const isolationBarTop = computed(() => (rulers.value ? rulers.value.top + RULER_THICKNESS : 0) + 8)

/** A drag or a drawing goes to what it comes near. */
const snappingOn = useAppConfigStore().ref('glisp.canvas.snapping', true)
/** It goes as well to where a line would be if it went on past its ends, which is most often not meant. */
const snappingBeyond = useAppConfigStore().ref('glisp.canvas.snappingBeyond', false)
/** Whether what is snapped to is referred to, as an expression, rather than only its numbers written. */
const referringOn = useAppConfigStore().ref('glisp.canvas.referring', true)

/** What is turned on and off from the bar the tools are on, each with the action that does the same by a key. */
const TOGGLES = [
	{ name: 'dimensions', label: 'Dimensions', icon: 'ph:ruler', action: 'view_dimensions', on: dimensionsOn },
	{ name: 'snapping', label: 'Snapping', icon: 'ph:magnet', action: 'view_snapping', on: snappingOn },
	{ name: 'referring', label: 'References', icon: 'ph:link-simple', action: 'view_referring', on: referringOn },
] as const

/** What is laid over the canvas to see by, as the program says. */
const toggleAxes = (): void => {
	const root = document.root.value
	if (isProgram(root)) setProgram(withAxesToggled(root, document.env.value))
}
const toggleGraphPaper = (kind: 'dots' | 'lines'): void => {
	const root = document.root.value
	if (isProgram(root)) setProgram(withGraphPaperToggled(root, document.env.value, kind))
}

const toolKeys = new Set<string>(TOOLS.flatMap(tool => ('key' in tool ? [tool.key] : [])))

/** In a drawing app these are tools, before what they mean to a row in the tree. */
/** The keys that the program says fire something, which are its own wherever else they would go. */
const takenBinds = shallowRef<ReadonlySet<string>>(new Set())
/** A key that the app around the list has for something else: a tool's, or one the program takes. */
const isHostKey = (event: KeyboardEvent): boolean => isToolKey(event) || takenBinds.value.has(bindOfEvent(event))

/** What a block is also called, as it is found by in quick add: what it is written as in code, and what it makes. */
const BLOCK_ALIASES = ['let', 'scope']

const isToolKey = (event: KeyboardEvent): boolean =>
	!event.metaKey &&
	!event.ctrlKey &&
	!event.altKey &&
	!event.shiftKey &&
	toolKeys.has(event.key.toLowerCase())

/** The tools as the bar shows them, saying the keys that their actions have. */
const toolsOnBar = computed(() => [
	...TOOLS.map(({ name, label, icon }) => ({
		name,
		icon,
		tooltip: { content: label, shortcut: actions.shortcutOf(`tool_${name}`) },
	})),
	// What the program has of its own, said by it to be tools.
	...programTools.value.map(({ name, label, icon }) => ({ name, icon, tooltip: { content: label } })),
	// What is turned on and off is on the bar among the tools, to be put where they are and with them.
	...TOGGLES.map(({ name, label, icon, action, on }) => ({
		name,
		icon,
		tooltip: { content: label, shortcut: actions.shortcutOf(action) },
		on: on.value,
	})),
])

/** The project floats over the canvas, or is out of the way as a tab, across reloads. */
const projectOpen = useAppConfigStore().ref('glisp.canvas.project.open', true)

const PROJECT_WIDTH = 280
const ORIGIN_MARGIN = 32
/** The top left of what the project leaves showing, and a little in from there. */
const projectWidth = useAppConfigStore().ref('glisp.canvas.project.width', PROJECT_WIDTH)
const TAB_WIDTH = 32
const origin = [
	(projectOpen.value ? projectWidth.value : TAB_WIDTH) + ORIGIN_MARGIN,
	ORIGIN_MARGIN,
] as const

/** Code goes by the room it is given, rather than by how much of it there is. */
const CODE_HEIGHT = 480
const codeOpen = useAppConfigStore().ref('glisp.canvas.code.open', projectOpen.value)
const inspectorOpen = useAppConfigStore().ref('glisp.canvas.inspector.open', true)
const nodesOpen = useAppConfigStore().ref('glisp.canvas.nodes.open', true)
const NODES_WIDTH = 560
const NODES_HEIGHT = 380

const programOf = (root: AST): Program | null =>
	isProgram(root) ? root : null

/** What is in a file as a program, and whether saving could go back to it. */
function readFile(text: string): { readonly root: Program; readonly whole: boolean } | null {
	try {
		const reading = programInFile(text)
		const root = reading && programOf(parse(fromBefore(reading.source)))
		return reading && root ? { root, whole: reading.whole } : null
	} catch {
		return null
	}
}

const blankProgram = (): Program =>
	withLayerAdded(withLayerAdded(new VecAST([]) as Program, 'graphPaper1', graphPaperCall('dots')), 'axes1', axesCall(), 0)

const files = useFileTabs({
	document,
	readFile,
	writeFile: root => svgOfProgram(root, document.env.value),
	sourceOf: sourceOfProgram,
	blank: blankProgram,
	view: {
		get: () => $canvas.value?.view(),
		set: view => $canvas.value?.jumpTo(view),
	},
	// A file is seen all of, the first time, and it has nothing selected in it either way.
	onSwitched(firstTime) {
		selectOnCanvas([])
		// At once: the view of the file before it is nothing to go over from.
		if (firstTime) fit(undefined, false)
	},
})

// A file opened with this app, from outside of it.
const launching = window as unknown as {
	launchQueue?: {
		setConsumer(consumer: (params: { files: FileSystemFileHandle[] }) => void): void
	}
}
launching.launchQueue?.setConsumer(async ({ files: [handle] }) => {
	if (!handle) return
	const file = await handle.getFile()
	await files.openFrom({ text: await file.text(), name: file.name, handle })
})

/** What a file being pulled in would do, where it is now: be added to what is drawn, or open by itself. */
const fileDrop = ref<'canvas' | 'window' | null>(null)
const carriesFile = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') === true
const isReadable = ({ name }: File): boolean => /\.(svg|glisp)$/i.test(name)

useEventListener(window, 'dragover', (event: DragEvent) => {
	if (!carriesFile(event)) return
	// Or else the browser would go to the file, and away from this.
	event.preventDefault()
	fileDrop.value = $canvas.value?.isAt(event.clientX, event.clientY) ? 'canvas' : 'window'
})
useEventListener(window, 'dragleave', (event: DragEvent) => {
	if (event.relatedTarget === null) fileDrop.value = null
})
useEventListener(window, 'drop', (event: DragEvent) => {
	if (!carriesFile(event)) return
	event.preventDefault()
	fileDrop.value = null
	const { clientX, clientY } = event
	const onCanvas = $canvas.value?.isAt(clientX, clientY) === true
	// Only while it is being dropped can any of this be asked.
	const dropped = [...(event.dataTransfer?.items ?? [])].flatMap(item => {
		const file = item.kind === 'file' ? item.getAsFile() : null
		if (file === null || !isReadable(file)) return []
		const asked = item as DataTransferItem & { getAsFileSystemHandle?(): Promise<FileSystemHandle | null> }
		return [{ file, handle: onCanvas ? null : asked.getAsFileSystemHandle?.() }]
	})
	void (async () => {
		if (onCanvas) {
			const place = $canvas.value?.placeAt(clientX, clientY)
			if (place !== undefined) await addFiles(dropped.map(({ file }) => file), place)
			return
		}
		for (const { file, handle } of dropped) {
			const opened = await handle?.catch(() => null)
			await files.openFrom({
				text: await file.text(),
				name: file.name,
				handle: opened?.kind === 'file' ? (opened as FileSystemFileHandle) : null,
			})
		}
	})()
})

/** Files, as one more thing each in what is drawn, at a place. It is all one edit. */
async function addFiles(dropped: readonly File[], place: Vec): Promise<void> {
	const texts = await Promise.all(dropped.map(file => file.text()))
	let root = programOf(document.root.value)
	const rows: string[] = []
	dropped.forEach((file, i) => {
		const reading = readFile(texts[i]!)
		const added = root && reading && withFileDropped(root, document.env.value, reading.root, file.name, place)
		if (!added) return
		root = added.ast
		rows.push(added.row)
	})
	if (rows.length > 0) setProgram(root, rows)
}

/**
 * What is selected, if it is what a function makes of another point, turned round: that one is
 * made of it instead, by the function the other way, and both stay where they are.
 */
function flipRelation(): void {
	const [selectedRow] = selected.value
	const { root, env } = document
	const row = selectedRow === undefined ? null : relationOf(root.value, env.value, selectedRow)
	const next = row === null ? null : flippedRelation(root.value, env.value, row)
	if (next === null) {
		toasts.show({ icon: 'ph:arrows-left-right', tone: 'warning', message: 'Only a point offset or reflected from a point written out can be turned round.' })
		return
	}
	setProgram(next, [selectedRow!])
}

function setProgram(next: Program | null, rows?: readonly string[]): void {
	if (next === null) return
	document.setRoot(next)
	if (rows) selectOnCanvas(rows)
}

function arrange(how: Arrange): void {
	const root = programOf(document.root.value)
	if (root) setProgram(arranged(root, selected.value, how))
}

/** There being a solid, with what chooses its color to hand. */
function setSolid(): void {
	const root = programOf(document.root.value)
	if (root === null) return
	const { ast, row } = withSolid(root, document.env.value, theme.colorBackground)
	setProgram(ast, [row])
	panels.show(INSPECTOR_PANEL)
}

function group(): void {
	const root = programOf(document.root.value)
	const result = root && grouped(root, document.env.value, selected.value)
	if (result) setProgram(result.ast, [result.row])
}

/** What is selected becomes calls to one function, which says what they have in common. */
function generalize(): void {
	const root = programOf(document.root.value)
	const result = root && generalizedRows(root, document.env.value, selected.value)
	if (!result) return
	setProgram(result.ast, selected.value)
	// It is called something made up, which is the first thing to change about it.
	void nextTick(() => $editor.value?.reveal(`binding:${result.name}`, true))
}

/** The call that `paths` are arguments of becomes a call to a function of them, bound beside it. */
function partiallyApply(paths: readonly string[]): void {
	const root = programOf(document.root.value)
	const result = root && partiallyAppliedAt(root, document.env.value, paths)
	if (result) setProgram(result.ast, selected.value)
}

/** The text selected becomes the outlines of its letters, to be worked on as any path is. */
function expandText(): void {
	const next = withTextExpanded(document.root.value, document.env.value, selected.value)
	if (isProgram(next)) setProgram(next, selected.value)
}

function ungroup(): void {
	const root = programOf(document.root.value)
	const result = root && ungrouped(root, document.env.value, selected.value)
	if (result) setProgram(result.ast, result.rows)
}

const FIT_MARGIN = 32

/** What is free of the panels that are open. */
function freeArea(): Area {
	const [width, height] = $canvas.value?.size() ?? [0, 0]
	const [left, right, top, bottom] = (['left', 'right', 'top', 'bottom'] as const).map(side => panels.taken(side))
	return [left! + FIT_MARGIN, top! + FIT_MARGIN, width - right! - FIT_MARGIN, height - bottom! - FIT_MARGIN]
}

/** See all of these rows, or of everything: going over to it, or at once where there is nothing to have come from. */
function fit(rows?: readonly string[], glide = true): void {
	const box = boundsOfRows(document.root.value, document.env.value, rows)
	if (!box) return
	const next = viewToFit(box, freeArea()) as unknown as mat2d
	if (glide) $canvas.value?.glideTo(next)
	else $canvas.value?.jumpTo(next)
}

const ZOOM_STEP = 1.5
/** The editor is there once it has been asked for, and stays, with what is written in it. */
const codeOpened = ref(false)
watchEffect(() => {
	if (panels.isShown(CODE_PANEL)) codeOpened.value = true
})
const codeHasProblem = ref(false)

function showCode(): void {
	panels.show(CODE_PANEL)
}

const selected = ref<readonly string[]>([])

/**
 * What rows are on a clipboard: an SVG, as an image for what takes one, as a slide does, and as
 * its text beside that, for what reads it as code, and for it to be pasted back here.
 */
function copiedAsSvg(rows: readonly string[]): Record<string, string> | null {
	const svg = svgOfRows(document.root.value, document.env.value, rows)
	return svg === null ? null : { 'text/plain': svg, 'image/svg+xml': svg }
}
/** The canvas as an agent has it, to read and edit what is open: each edit one step to undo. */
const canvasForAgent: CanvasForAgent = {
	document,
	selected: () => selected.value,
	chosen: () => chosenParts.value,
	edit: (next, rows) => {
		document.hold()
		setProgram(next, rows)
		document.release()
	},
	paint: () => toolAttributes.value.paint,
	select: rows => {
		const root = document.root.value
		selected.value = rows.filter(row => hasRow(root, document.env.value, row))
	},
	actions: {
		// What is done from the menus, leaving out what only an agent outside or the AI itself asks for.
		list: () =>
			Object.values(actions.allActions)
				.filter(({ id }) => id !== 'ai_ask')
				.map(({ id, label, params }) => ({ id, label, params: (params ?? []).map(({ name, many, optional }) => ({ name, ...(many ? { many } : {}), ...(optional ? { optional } : {}) })) })),
		run: (id, args) => {
			const item = actions.allActions[id]
			if (item === undefined || id === 'ai_ask') throw new Error(`There is no action called ${id}`)
			const params = item.params ?? []
			if (args.length === 0 || params.length === 0) {
				// With nothing given, it is done to what is selected, as from a menu; what it still lacks is said rather than asked.
				const done = actions.run(item)
				return void done
			}
			const rowAt = (path: unknown): Selected => {
				const row = typeof path === 'string' ? selectedRow(path) : null
				if (row === null) throw new Error(`${String(path)} is not a row of this sketch`)
				return row
			}
			const given = params.map(({ many, type }, i) => {
				const arg = args[i]
				if (arg === undefined || arg === null) return undefined
				if (type === numberType || type === textType || type === toastIconType) return arg
				return many ? (Array.isArray(arg) ? arg : [arg]).map(rowAt) : rowAt(arg)
			})
			item.perform(...given)
		},
	},
}
// From the dev server, an agent outside has it through the MCP server there.
if (import.meta.env.DEV) listenForAgent(canvasForAgent, import.meta.env.BASE_URL)

/** The user's own key for the Claude API, kept in this browser, which asking Claude from here goes by. */
const aiKey = useAiKey()
/** Stops what Claude is doing now, if it is doing anything. */
let stopAi: (() => void) | null = null

/** Asks Claude to do something with what is open, or what is selected of it, and says what came of it. */
async function askClaude(prompt: string): Promise<void> {
	const asked = prompt.trim()
	if (asked === '') return
	if (aiKey.value === '') {
		toasts.show({
			icon: 'mdi:key-outline',
			tone: 'warning',
			message: 'Asking Claude needs an API key of your own.',
			actions: [{ label: 'Preferences', perform: () => void actions.perform('preferences') }],
		})
		return
	}
	stopAi?.()
	const stopping = new AbortController()
	stopAi = () => stopping.abort()
	const working = toasts.show({
		icon: 'mdi:creation-outline',
		message: 'Claude is working on it…',
		duration: 0,
		actions: [{ label: 'Stop', perform: () => stopping.abort() }],
	})
	try {
		const { askAi } = await import('./ai')
		const { text, refused } = await askAi({ apiKey: aiKey.value, prompt: asked, canvas: canvasForAgent, signal: stopping.signal })
		toasts.dismiss(working)
		toasts.show({
			icon: refused ? 'mdi:alert-circle-outline' : 'mdi:creation-outline',
			...(refused ? { tone: 'warning' as const } : {}),
			message: text === '' ? (refused ? 'Claude declined to do that.' : 'Done.') : text,
			markdown: true,
			duration: 0,
		})
	} catch (error) {
		toasts.dismiss(working)
		const { problemOf } = await import('./ai')
		toasts.show({ icon: 'mdi:alert-circle-outline', tone: 'error', message: problemOf(error), duration: 0 })
	} finally {
		stopAi = null
	}
}
/** The row that a handle was clicked on, whose part that is what is selected. */
const keptRow = ref<string | null>(null)
/** The rows gone through to the one gone into, as a double click does, outside of which all is faint. */
const isolation = ref<readonly string[]>([])
const isolated = computed(() => isolation.value.at(-1) ?? null)
/**
 * The artboard that is being worked on, which the canvas shows as such. It stays the one it is
 * with nothing selected, until something on another is selected or drawn, or it is gone.
 */
const activeBoard = ref<string | null>(null)
watch(selected, ([row]) => {
	if (row === undefined) return
	const root = document.root.value
	const env = document.env.value
	const board = isArtboardRow(root, env, row) ? row : (boardOf(root, env, row)?.row ?? null)
	// What is selected off every artboard leaves the one that was worked on as it is.
	if (board !== null) activeBoard.value = board
})
watch(
	() => document.root.value,
	root => {
		const board = activeBoard.value
		if (board !== null && !isArtboardRow(root, document.env.value, board)) activeBoard.value = null
	}
)
/**
 * What the project says of an artboard: that it is the one being worked on, which pressing has be
 * none of them, and the whole canvas instead, or that it could be, which pressing has it be.
 */
function markOfRow(row: string): RowMark | null {
	// All the program draws, which is the canvas with no end to it, is worked on when no artboard is.
	if (row === MAIN_ROW) {
		const on = activeBoard.value === null
		return {
			icon: on ? 'mdi:target' : 'mdi:circle-outline',
			label: on ? 'Working on the Whole Canvas' : 'Work on the Whole Canvas',
			on,
			perform: () => (activeBoard.value = null),
		}
	}
	if (!isArtboardRow(document.root.value, document.env.value, row)) return null
	const on = activeBoard.value === row
	return {
		icon: on ? 'mdi:target' : 'mdi:circle-outline',
		label: on ? 'Stop Working on This Artboard' : 'Work on This Artboard',
		on,
		perform: () => (activeBoard.value = on ? null : row),
	}
}

/**
 * Puts what is selected onto the artboard at `board`, or off of any for null, wherever it is:
 * it stays where it is on the canvas, and is cut off by the edge of what it is put onto.
 */
function putOnto(board: string | null, of: readonly string[] = selected.value, stays = true): void {
	const env = document.env.value
	let next: AST = document.root.value
	const rows: string[] = []
	// What is at the back goes first, so that what is in front stays so.
	for (const row of [...of].reverse()) {
		const put = withLayerOnto(next, env, row, board, stays)
		if (put !== null) next = put.ast
		rows.unshift(put?.row ?? row)
	}
	if (next !== document.root.value && isProgram(next)) document.setRoot(next)
	selectOnCanvas(rows)
}

/**
 * What was just pasted goes onto the artboard that is being worked on, if there is one, with
 * its numbers as they were written: what was copied off an artboard is as far from the corner
 * of this one as it was from the corner of that.
 */
function takePasted(rows: readonly string[]): void {
	if (activeBoard.value === null) selectOnCanvas(rows)
	else putOnto(activeBoard.value, rows, false)
	if (pastingInPlace) return
	// Off of where it was copied from, so that it is not right over that, and each time by as much again.
	const root = programOf(document.root.value)
	if (root === null) return
	pastedTimes++
	const by = Math.round(pasteStep($canvas.value?.scaleSeen() ?? 1) * pastedTimes * 1e6) / 1e6
	// What is put on the canvas, as a number or a color is, is where it says it is, and goes from there.
	const cards = withCardsMoved(root, document.env.value, selected.value, [by, by])
	if (!isProgram(cards.ast)) return
	const drawn = selected.value.filter(row => !cards.moved.includes(row))
	setProgram(withRowsMoved(cards.ast, document.env.value, drawn, [by, by]))
}
/** What is pasted now stays where its numbers say, as it does in front or in back, or as a duplicate. */
let pastingInPlace = false
function inPlace(paste: () => void): void {
	pastingInPlace = true
	try {
		paste()
	} finally {
		pastingInPlace = false
	}
}
/** How many times over what is on the clipboard has been pasted, each further off than the last. */
let pastedTimes = 0
for (const taken of ['copy', 'cut', 'blur'] as const) {
	useEventListener(window, taken, () => (pastedTimes = 0), { capture: true })
}
/** In front of what is selected, or behind it, where it was copied from. */
async function pasteBeside(where: 'front' | 'back'): Promise<void> {
	const written = await navigator.clipboard.readText()
	inPlace(() => $editor.value?.pasteBeside(written, where))
}
/**
 * The shape that a part of it picked in the inspector is in, which the inspector stays about,
 * while that part is what is selected on the canvas, with its handles.
 */
const heldInInspector = ref<string | null>(null)
/** What the inspector is about: the whole of a shape, with a part picked out of it. */
const about = computed(() => rowsAbout(selected.value, keptRow.value ?? heldInInspector.value))
/** What is picked out in the inspector of what it is about. */
const pickedOut = computed(() => (about.value === selected.value ? [] : selected.value))
/** The rows selected together in the inspector, each of them as a whole, for the code of all of them to be selected. */
const selectedTogether = ref<readonly string[]>([])
/** The rows of the arguments whose places are chosen on the canvas, with the tool that goes by parts. */
const chosenParts = ref<readonly string[]>([])
/** Places chosen on the canvas are what is chosen now, rather than a row picked in the inspector before, which Tab would fill. */
function chooseParts(parts: readonly string[]): void {
	chosenParts.value = parts
	if (parts.length > 0) inspectorRow.value = null
}
/** How the one thing selected is painted, for a tool to take that, if one thing is. */
const paintOfSelected = computed(() =>
	paintable.value.length === 1 ? paintAt(document.root.value, document.env.value, paintable.value[0]!) : null
)
const paintable = computed(() =>
	about.value.flatMap(row => rowsPaintedBy(document.root.value, document.env.value, row)).filter(row => {
		const [root, env] = [document.root.value, document.env.value]
		// What holds many, each with a color of its own, has nothing to say of them as one.
		if (Array.isArray(valueOfRow(root, env, row))) return false
		// Only a path has a fill or a line, whether it is a row of its own or a part of one: a number
		// has none, however it is bound.
		return !isOfCanvasAt(root, env, row) && pathOfRow(root, env, row) !== null
	})
)
/**
 * What the Tool Options paint: with a tool for drawing, what it will draw; with the tool for
 * selecting, what is selected, so that a style is changed where it is seen, with nothing to open.
 */
const painted = computed(() =>
	drawing.value === null && paintable.value.length > 0
		? { document, rows: paintable.value }
		: { document: toolDocument, rows: [PAINT_ROW] }
)

/**
 * What the tools draw with follows what is selected, as it is selected and as it is painted
 * anew: the one thing pointed at, with a tool that points, is what the next is drawn like. What
 * was only just drawn is left out of this, as a line has no fill of its own and the next shape would
 * lose its fill by it, and so is what is not painted at all, which nothing would be seen drawn like.
 */
watch(
	() => (drawing.value === null ? paintOfSelected.value : null),
	paint => {
		if (paint === null || (paint.fill === 'none' && paint.stroke === 'none')) return
		if (JSON.stringify(paint) === JSON.stringify(toolAttributes.value.paint)) return
		toolDocument.setRoot(withPaintTaken(toolDocument.root.value, toolDocument.env.value, paint))
	}
)

// A solid goes up through the title bar, and the window's own where it has one.
const solid = computed(() => solidOf(document.root.value, document.env.value))
const titleBarStyle = computed(() =>
	solid.value === null
		? undefined
		: { '--tq-titlebar-background': solid.value, color: inkOn(solid.value) }
)
// After the theme, which writes its own background here whenever it changes.
const themeColorMeta = window.document.querySelector('meta[name="theme-color"]')
watchEffect(
	() => themeColorMeta?.setAttribute('content', solid.value ?? theme.colorBackground),
	{ flush: 'post' }
)

const $code = useTemplateRef<{ format(): void }>('$code')
const $editor = useTemplateRef<{
	reveal(path: string, rename?: boolean): void
	deselect(): void
	copy(): void
	cut(): void
	remove(): void
	paste(written: string): void
	pasteBeside(written: string, where: 'front' | 'back'): void
	duplicate(text: string): void
}>('$editor')
const $nodes = useTemplateRef<{ fit(animated?: boolean): void }>('$nodes')
const $canvas = useTemplateRef<{
	isAt(clientX: number, clientY: number): boolean
	middleSeen(): Vec
	scaleSeen(): number
	whipCard(row: string, event: PointerEvent): void
	placeAt(clientX: number, clientY: number): Vec
	glideTo(next: mat2d): void
	zoomBy(factor: number): void
	zoomAt(factor: number, clientX: number, clientY: number): void
	hearsPinchAt(target: EventTarget | null): boolean
	zoomTo(zoom: number, glide?: boolean): void
	zoom(): number
	view(): mat2d
	jumpTo(next: mat2d): void
	rowAtPoint(x: number, y: number): string | null
	leaveIsolated(): void
	diveInto(row: string): boolean
	hover(row: string | null): void
	snapForPick(source: string, at: readonly [number, number] | null, lines?: boolean, itsOwn?: boolean): SnapPoint | null
	size(): readonly [number, number]
}>('$canvas')
const zoom = computed(() => $canvas.value?.zoom() ?? 1)

// A pinch is for how far in the canvas is seen, wherever it is made: over a panel, a card or a bar
// as much as over the canvas. It is never for the page, which a browser would make larger with it.
useEventListener(
	window,
	'wheel',
	(event: WheelEvent) => {
		// A pinch on a trackpad is a wheel with CTRL, as a wheel turned with CTRL held is.
		if (!event.ctrlKey) return
		event.preventDefault()
		// Over the canvas itself, or over what is zoomed in itself, it is heard of there.
		if ($canvas.value?.hearsPinchAt(event.target) || zoomsItself(event.target)) return
		event.stopPropagation()
		$canvas.value?.zoomAt(pinchFactor(event.deltaY), event.clientX, event.clientY)
	},
	{ capture: true, passive: false }
)
// Safari says a pinch as a gesture, and no wheel: how many times as large it has come to since it began.
let pinchedBy = 1
useEventListener(
	window,
	'gesturestart',
	(event: Event) => {
		event.preventDefault()
		pinchedBy = 1
	},
	{ capture: true }
)
useEventListener(
	window,
	'gesturechange',
	(event: Event) => {
		event.preventDefault()
		const { scale, clientX, clientY, target } = event as GestureEvent
		const by = scale / pinchedBy
		pinchedBy = scale
		if (!zoomsItself(target)) $canvas.value?.zoomAt(by, clientX, clientY)
	},
	{ capture: true }
)
/** Once it has been said, the keys are for the canvas again. */
const leaveZoomField = (): void => (window.document.activeElement as HTMLElement | null)?.blur()
const asPercent = scaledBy(100)
const MIN_ZOOM = 0.01
const zoomPresets = computed<MenuItem[]>(() => [
	...[0.5, 1, 2].map(zoom => ({
		label: `${zoom * 100}%`,
		perform: () => $canvas.value?.zoomTo(zoom, true),
	})),
	{ separator: true },
	{ label: 'Fit All', icon: 'mdi:fit-to-screen-outline', bindIcon: ['⇧', '1'], perform: () => fit() },
	...(selected.value.length === 0
		? []
		: [
				{
					label: 'Fit Selection',
					icon: 'mdi:selection-search',
					bindIcon: ['⇧', '2'],
					perform: () => fit(selected.value),
				},
			]),
])

// Going by what is selected, from anywhere, to what is outside of it is leaving it, and so is
// its no longer being there to be in.
watch(about, rows => {
	const at = isolated.value
	if (at !== null && rows.some(row => !isWithin(row, at))) isolation.value = []
})
watch(
	() => document.root.value,
	root => {
		const at = isolated.value
		// A row gone into by itself, as a point is, has only to be there still.
		if (at !== null && !canIsolate(root, document.env.value, at) && !hasRow(root, document.env.value, at)) isolation.value = []
	}
)

const crumbs = computed(() => crumbsOf(document.root.value, document.env.value, isolation.value))

/** Back out to a level, with what was gone into from there being what is selected. */
function goToCrumb(index: number): void {
	const crumb = crumbs.value[index]
	const next = crumbs.value[index + 1]
	if (crumb === undefined || next === undefined) return
	isolation.value = crumb.through
	selectOnCanvas([next.row])
}

function backOneLevel(): void {
	if (crumbs.value.length > 1) goToCrumb(crumbs.value.length - 2)
	else $canvas.value?.leaveIsolated()
}

/** Goes into a row, as a double click does on the canvas. */
function isolateRow(row: string): void {
	const [root, env] = [document.root.value, document.env.value]
	const dive = diveAt(root, env, row, rowsPaintedBy(root, env, row)[0], [])
	if (dive === null || dive.isolated === null) return
	isolation.value = [...new Set([...isolation.value, row, dive.isolated])]
	selectOnCanvas(dive.rows)
}

/**
 * What the cursor or what is selected in the code is in: each the nearest call it is in, for the
 * inspector to show, with what it is in that picked out there, as a number of a place is.
 */
function selectFromCode(rows: readonly string[]): void {
	const { root, env } = document
	const nodes = rows.map(row => nearestCallOf(root.value, env.value, row))
	selectOnCanvas([...new Set(nodes)])
	const [only] = rows
	if (rows.length === 1 && only !== nodes[0]) void nextTick(() => $editor.value?.reveal(only!))
}
function selectOnCanvas(rows: readonly string[]): void {
	selected.value = rows
	const [first] = rows
	if (first === undefined) $editor.value?.deselect()
	else $editor.value?.reveal(first)
}

/** What the inspector shows: one row, as several have nothing in common to show. */
const inspected = computed(() =>
	about.value.length === 1 ? insideOf(about.value[0]!) : null
)
/** What is there to inspect of a row, past the style it is only given. */
const insideOf = (row: string): string =>
	paintedRow(document.root.value, document.env.value, row)
const insideRows = computed(() => about.value.map(insideOf))
/**
 * The rows the inspector shows of several: what is selected, or, among points, the points chosen
 * where those are not one argument of each of them, as a point and a corner of a rect are two points.
 */
const inspectedRows = computed((): readonly string[] => {
	const parts = chosenParts.value
	if (tool.value !== 'points' || parts.length < 2) return insideRows.value
	const inspection = inspectRows(document.root.value, document.env.value, insideRows.value)
	const isAnArgument = inspection?.args.some(arg => parts.every(part => arg.places.some(({ path }) => path === part)))
	return isAnArgument ? insideRows.value : parts
})
/** What the row selected is called, as what it is called is the row, not what is in it. */
const selectedName = computed(() => {
	const [row] = about.value
	return row === undefined
		? null
		: (inspectionOf(document.root.value, document.env.value, row)?.name ?? null)
})

const renamed = (row: string, name: string) =>
	renameBindingAt(document.root.value, document.env.value, row, name)

function renameRow(row: string, name: string): void {
	const next = renamed(row, name)
	if (!(isProgram(next))) return
	// What is gone into is there under its new name, whatever else there is to say of it.
	isolation.value = isolation.value.map(through =>
		isWithin(through, row) ? `${rowCalled(row, name)}${through.slice(row.length)}` : through
	)
	const board = activeBoard.value
	if (board !== null && isWithin(board, row)) activeBoard.value = `${rowCalled(row, name)}${board.slice(row.length)}`
	// The block whose nodes are showing, if it is this or in it, goes on showing.
	const shown = graphPath.value
	if (shown !== null && isWithin(shown, row)) graphPath.value = `${rowCalled(row, name)}${shown.slice(row.length)}`
	document.setRoot(next)
	if (about.value.includes(row)) {
		const called = rowCalled(row, name)
		if (keptRow.value === row) keptRow.value = called
		selectOnCanvas(
			selected.value.map(it =>
				it === row || it.startsWith(`${row}/`) ? `${called}${it.slice(row.length)}` : it
			)
		)
	}
}

const inspectedIsBlock = computed(
	() => inspected.value !== null && blockAt(document.root.value, document.env.value, inspected.value) !== null
)
const inspection = computed(() =>
	inspected.value === null
		? null
		: inspectionOf(document.root.value, document.env.value, inspected.value)
)

/** The block whose nodes are shown, by its row. */
const graphPath = ref<string | null>(null)
const graphBlock = computed(() =>
	graphPath.value === null ? null : blockAt(document.root.value, document.env.value, graphPath.value)
)
const graph = computed(() => (graphBlock.value === null ? null : graphOf(graphBlock.value.block, graphBlock.value.env, graphBlock.value.expected)))
/** The nodes whose rows are selected. */
const graphSelected = computed(() => {
	const [path, nodes] = [graphPath.value, graph.value?.nodes ?? []]
	return path === null ? [] : nodes.map(({ key }) => key).filter(key => selected.value.includes(rowOfNode(path, key)))
})
const graphName = computed(() => (graphPath.value === null ? null : nameOfRow(graphPath.value)))
/** What a value is shown by in a list of rows: a path by its shape, and a color by a disc of it. */
const iconOfValue = (value: unknown): string | null => actionIcon(value) ?? iconOfPath(value) ?? iconOfColor(value)
const iconOfNode = (node: GraphNode): string | null =>
	node.field?.kind === 'color' ? iconOfColor(node.field.value) : node.fn === null ? null : iconOfFunction(node.fn)

// The node editor goes with what is selected: the block that it is, past the style it is only
// given, or that it is in. With none, or with more than one, it stays on what it was showing.
watch(selected, rows => {
	const [root, env] = [document.root.value, document.env.value]
	// A node of what is showing is selected there, and is not gone into for being a block itself.
	const shown = graphPath.value
	if (shown !== null && rows.every(row => row.slice(0, Math.max(0, row.lastIndexOf('/'))) === shown)) return
	const blocks = new Set(rows.flatMap(row => blockAround(root, env, paintedRow(root, env, row)) ?? []))
	const [only] = blocks
	if (blocks.size === 1 && only !== graphPath.value) graphPath.value = only!
})

/** The node at `key` is called `name`: what a block ends with that has no name comes to have one. */
function renameNode(key: string, name: string): void {
	const path = graphPath.value
	if (path === null) return
	if (key !== BODY) return renameRow(rowOfNode(path, key), name)
	// A name that can be written, and that nothing has: one that is taken would catch what refers to the other.
	if (parseName(name) === null || namesIn(document.root.value).has(name)) return
	editGraph(block => withBodyNamed(block, name), [rowOfNode(path, `binding:${name}`)])
}
/** `name`, if it is written as a name is and as nothing else. */
const parseName = (name: string): string | null => {
	try {
		const read = parse(name)
		return read.kind === 'sym' && read.name === name ? name : null
	} catch {
		return null
	}
}

/** The nodes at `keys` are what is selected, each as the row it is, for the inspector and the canvas to be about. */
function selectNodes(keys: readonly string[]): void {
	const [path, root, env] = [graphPath.value, document.root.value, document.env.value]
	if (path === null) return
	// The inspector is about the node itself, and not about a shape it was kept on that the node is in.
	keptRow.value = heldInInspector.value = null
	// Not shown in the list of rows as well: that has no row for what a block comes to, and would
	// select the block it is in instead, which is to select nothing of this.
	selected.value = keys.map(key => rowOfNode(path, key)).filter(row => hasRow(root, env, row))
}

function openNodes(path: string): void {
	graphPath.value = path
	panels.show(NODES_PANEL)
}

/** The program with the block whose nodes are shown now what `edit` makes of it. */
function editGraph(edit: (block: LetAST, env: Env) => LetAST | null, rows?: readonly string[]): void {
	const [path, found] = [graphPath.value, graphBlock.value]
	if (path === null || found === null) return
	const block = edit(found.block, found.env)
	const next = block === null ? null : withBlockAt(document.root.value, document.env.value, path, block)
	if (isProgram(next)) setProgram(next, rows)
}

function wireNodes(
	from: string,
	to: { key: string; input: string | null } | null,
	was: { key: string; input: string | null } | null
): void {
	editGraph((block, env) => {
		// What the block ended with that had no name is called something, to stay when the end is wired anew.
		const called = freeName(document.root.value, 'value')
		const free = was === null ? block : disconnected(block, env, was.key, was.input, graphBlock.value?.expected ?? null, called)
		if (free === null || to === null) return free
		return connected(free, env, from, to.key, to.input, called)
	})
}

/** The rows of the nodes at `keys` that there can be another of, which are those that have names. */
const copyableNodes = (keys: readonly string[]): string[] => keys.filter(key => key.startsWith('binding:'))

/** What is on a clipboard for the nodes at `keys`: what each is bound as, a line to each. */
function copiedNodes(keys: readonly string[]): string {
	const path = graphPath.value
	if (path === null) return ''
	return copiedRows(document.root.value, document.env.value, copyableNodes(keys).map(key => rowOfNode(path, key)))
}

/** What `text` binds, as more nodes of the block that is shown, which are then what is selected. */
function pasteNodes(text: string, place: (was: Vec | null, index: number) => Vec | null): boolean {
	let keys: readonly string[] = []
	const after = copyableNodes(graphSelected.value).at(-1) ?? null
	editGraph((block, env) => {
		const pasted = withNodesPasted(block, env, text, after, place)
		keys = pasted?.keys ?? []
		return pasted?.block ?? null
	})
	if (keys.length > 0) selectNodes(keys)
	return keys.length > 0
}

/** Copies of the nodes of `places`, each where it says, with the nodes left where they were. */
function copyNodesTo(places: ReadonlyMap<string, Vec>): void {
	const keys = copyableNodes([...places.keys()])
	const text = copiedNodes(keys)
	if (text !== '' && text.split('\n').length === keys.length) pasteNodes(text, (_, i) => places.get(keys[i]!) ?? null)
}

// A copy or a paste made in the graph is of its nodes: before the rows of the program have their
// say, which would paste them as rows, each right on top of what it is a copy of.
const inGraph = (event: Event): boolean => {
	const target = event.target as Element | null
	return target?.closest?.('.NodeGraph') != null && target.closest('input, textarea, [contenteditable]') === null
}
for (const taking of ['copy', 'cut'] as const) {
	useEventListener(
		window,
		taking,
		(event: ClipboardEvent) => {
			if (!inGraph(event)) return
			const text = copiedNodes(graphSelected.value)
			if (text === '') return
			event.preventDefault()
			event.stopImmediatePropagation()
			event.clipboardData?.setData('text/plain', text)
			pastedTimes = 0
			if (taking === 'cut') removeNodes(copyableNodes(graphSelected.value))
		},
		{ capture: true }
	)
}
useEventListener(
	window,
	'paste',
	(event: ClipboardEvent) => {
		if (!inGraph(event)) return
		// Off of where each was copied from, and each time by as much again: where it says nothing
		// of where it is, it goes where what it is wired to has it.
		const by = NODE_PASTE_STEP * (pastedTimes + 1)
		if (!pasteNodes(event.clipboardData?.getData('text') ?? '', was => (was === null ? null : [was[0] + by, was[1] + by]))) return
		pastedTimes++
		event.preventDefault()
		event.stopImmediatePropagation()
	},
	{ capture: true }
)
/** How far off a node that is pasted goes, each way, in the graph. */
const NODE_PASTE_STEP = 24

/** Without the nodes, and with what referred to them now what they came to. */
function removeNodes(keys: readonly string[]): void {
	const [path, found, root] = [graphPath.value, graphBlock.value, document.root.value]
	if (path === null || found === null) return
	const without = withBlockAt(root, document.env.value, path, withoutNodes(found.block, found.env, keys, found.expected))
	if (without === null) return
	const { ast } = keptReferences(root, without, document.env.value)
	if (isProgram(ast)) setProgram(ast, [])
}

/** Where a node is being added, in the graph and on screen. */
const graphAdd = ref<{ readonly at: Vec; readonly screen: Vec; readonly onto: GraphEdge | null; readonly wire: WireEnd | null } | null>(null)
const graphAddItems = computed<readonly QuickAddItem[]>(() => {
	const [adding, path, root] = [graphAdd.value, graphPath.value, programOf(document.root.value)]
	if (adding === null || path === null || root === null) return []
	const env = document.env.value
	const { onto, wire } = adding
	const nodeAt = (key: string): GraphNode | undefined => graph.value?.nodes.find(node => node.key === key)
	/** Another name: for an expression, with nothing else to it, which is a dot that wires go through. */
	const alias = (perform: (called: string) => LetAST | null | ((block: LetAST, env: Env) => LetAST | null)): QuickAddItem => ({
		id: 'node_alias',
		name: 'alias',
		label: 'Alias',
		aliases: ['name', 'reroute', 'dot', 'rename'],
		group: 'Values',
		icon: 'ph:dot-outline-fill',
		perform() {
			const called = freeName(root, 'alias')
			editGraph((block, at) => {
				const made = perform(called)
				return typeof made === 'function' ? made(block, at) : made
			}, [rowOfNode(path, `binding:${called}`)])
		},
	})
	const itemOf = ({ name, label, aliases, group, icon }: { name: string; label: string; aliases?: readonly string[]; group: string; icon?: string }, add: (block: LetAST, at: Env, called: string, ast: AST) => LetAST | null): QuickAddItem => ({
		id: `node_${name}`,
		name,
		label,
		...(aliases ? { aliases } : {}),
		group,
		// A value by the icon of its type, which it has said, and a function by its own.
		icon: icon ?? iconOfFunction(name) ?? (group === 'Values' ? 'ph:circle-dashed' : 'mdi:function-variant'),
		perform() {
			const node = nodeOf(root, env, name)
			if (node === null) return
			const called = freeName(root, node.stem)
			editGraph((block, at) => add(block, at, called, node.ast), [rowOfNode(path, `binding:${called}`)])
		},
	})
	// What a wire carries is what the node it comes from is, by name, as the block sees it.
	const found = graphBlock.value
	const inside = found === null ? env : pushLetFrame(found.block, found.env)
	const probeOf = (key: string): AST | null => (key.startsWith('binding:') ? new SymAST(key.slice('binding:'.length)) : null)
	/** `items` with another name among them: after the values, where there are any, and never the first to be chosen. */
	const withAliasAmong = (item: QuickAddItem, items: readonly QuickAddItem[]): QuickAddItem[] => {
		const values = items.map(({ group }) => group).lastIndexOf('Values')
		return [...items.slice(0, values + 1), ...(values < 0 ? items : []), item, ...(values < 0 ? [] : items.slice(values + 1))]
	}
	// At the end of a wire pulled out of a node: only what takes what it carries, which it then goes into.
	if (wire !== null && 'from' in wire) {
		const { from } = wire
		return withAliasAmong(
			alias(called => block => withAlias(block, called, from, adding.at)),
			nodesTaking(root, env, probeOf(from), inside).map(item =>
				itemOf(item, (block, at, called, ast) => withNodeTaking(block, at, from, called, ast, item.arg, adding.at))
			)
		)
	}
	// At the end of one pulled back out of an input: only what gives what that wants, which then goes into it.
	if (wire !== null) {
		const { key, input } = wire.to
		const into = nodeAt(key)
		const wanted = (input === null ? into?.type : into?.inputs.find(other => other.key === input)?.type) ?? null
		// What the block ended with that had no name is called something, to stay when the end is wired anew.
		const ended = freeName(root, 'value')
		const giving = nodesGiving(root, env, wanted).map(item =>
			itemOf(item, (block, at, called, ast) => withNodeInto(block, at, key, input, called, ast, adding.at, ended))
		)
		// What is written there, under a name of its own.
		return input === null ? giving : withAliasAmong(alias(called => (block, at) => withInputExtracted(block, at, key, input, called, adding.at)), giving)
	}
	// Onto a wire, only what takes what it carries and gives the same, which the wire then goes through.
	const carried = onto === null ? null : (graph.value?.nodes.find(node => node.key === onto.from)?.type ?? null)
	if (onto !== null) {
		return withAliasAmong(
			alias(called => (block, at) => withAliasOnWire(block, at, onto, called, [adding.at[0] + NODE_WIDTH / 2, adding.at[1]])),
			(carried === null ? [] : nodesOnWire(root, env, carried, probeOf(onto.from), inside)).map(({ name, label, aliases, group, arg, icon }) => ({
					id: `node_${name}`,
					name,
					label,
					...(aliases ? { aliases } : {}),
					group,
					icon: icon ?? iconOfFunction(name) ?? 'mdi:function-variant',
					perform() {
						const node = nodeOf(root, env, name)
						if (node === null) return
						const called = freeName(root, node.stem)
						editGraph((block, at) => withNodeOnWire(block, at, onto, called, node.ast, arg, adding.at), [rowOfNode(path, `binding:${called}`)])
					},
				}))
		)
	}
	return withAliasAmong(alias(called => block => withAlias(block, called, null, adding.at)), nodesIn(root, env).map(({ name, label, aliases, group, icon }) => ({
		id: `node_${name}`,
		name,
		label,
		...(aliases ? { aliases } : {}),
		group,
		icon: icon ?? iconOfFunction(name) ?? (group === 'Values' ? 'ph:circle-dashed' : 'mdi:function-variant'),
		perform() {
			const node = nodeOf(root, env, name)
			if (node === null) return
			const called = freeName(root, node.stem)
			editGraph(block => withNode(block, called, node.ast, adding.at), [rowOfNode(path, `binding:${called}`)])
		},
	})))
})

function openNodeMenu(key: string, [x, y]: Vec, input: string | null): void {
	const [node, path, root] = [graph.value?.nodes.find(other => other.key === key), graphPath.value, document.root.value]
	if (node === undefined || path === null) return
	// What is written in an input, and is not another node already, can be a node of its own.
	const row = node.inputs.findIndex(other => other.key === input)
	const written = row < 0 || node.inputs[row]!.from !== null ? null : node.inputs[row]!
	offerMenu.value = {
		at: [x, y],
		items: [
			...(written === null
				? []
				: [
						{
							label: 'Extract as Node',
							icon: 'mdi:export',
							perform() {
								const called = freeName(root, written.label.replace(/[^a-zA-Z0-9]/g, '').replace(/^./, first => first.toLowerCase()) || 'value')
								// To the left of what it goes into, level with the input it was in.
								const at: Vec = [node.at[0] - NODE_WIDTH - 80, node.at[1] + HEADER_HEIGHT + row * ROW_HEIGHT]
								editGraph((block, env) => withInputExtracted(block, env, key, written.key, called, at), [rowOfNode(path, `binding:${called}`)])
							},
						},
					]),
			...(node.result || node.name === null || graph.value?.edges.some(edge => edge.from === key && edge.to === RESULT)
				? []
				: [{ label: 'Set as Result', icon: 'ph:flag', perform: () => setResult(key) }]),
			...(node.result ? [] : [{ label: 'Delete', icon: 'mdi:delete-outline', perform: () => removeNodes([key]) }]),
		],
	}
}

/** The node wired into where the graph ends, which is the block coming to it. */
function setResult(key: string): void {
	const called = freeName(document.root.value, 'value')
	editGraph((block, env) => connected(block, env, key, RESULT, RESULT_INPUT, called))
}

/** The shape that a block added from the canvas starts with. */
const BLOCK_STARTS_AS = 'path.circle'

/** What there is to do with a row in the inspector about blocks: to show its nodes, or to give it some. */
/** What a row comes to, if that is something to be done: an `IO`, which is run when it is asked to be. */
const ioAt = (row: string): IO | null => {
	const value = valueOfRow(document.root.value, document.env.value, row)
	return isIO(value) ? value : null
}

const blockCommandsFor = (row: string): MenuItem[] => [
	...(ioAt(row) === null ? [] : [{ label: `Run: ${ioAt(row)!.description}`, icon: 'mdi:play', perform: () => void ioAt(row)?.run() }]),
	...(blockAt(document.root.value, document.env.value, row) !== null
		? [{ label: 'Open in Node Editor', icon: 'ph:graph', perform: () => openNodes(row) }]
		: [{ label: 'Put in a Block', icon: 'mdi:code-braces', perform: () => putInBlock(row) }]),
	...(isPipeAt(document.root.value, document.env.value, row)
		? []
		: [{ label: 'Put in a Pipe', icon: PIPE_ICON, perform: () => putInPipe(row) }]),
]

/** What is at a row in a block of its own, with its nodes showing. */
function putInBlock(row: string): void {
	const root = document.root.value
	const next = withBlockAround(root, document.env.value, row, freeName(root, 'value'))
	if (!isProgram(next)) return
	setProgram(next)
	openNodes(row)
}

/** What is at a row as what a pipe starts from, for steps to be added to it. */
function putInPipe(row: string): void {
	const next = withPipeAround(document.root.value, document.env.value, row)
	if (isProgram(next)) setProgram(next)
}

/** The panels, as what can be closed and brought back. */
const WINDOWS = [
	{ id: 'window_project', panel: PROJECT_PANEL, label: 'Project' },
	{ id: 'window_code', panel: CODE_PANEL, label: 'Code' },
	{ id: 'window_inspector', panel: INSPECTOR_PANEL, label: 'Inspector' },
	{ id: 'window_tool', panel: TOOL_PANEL, label: 'Tool Options' },
	{ id: 'window_nodes', panel: NODES_PANEL, label: 'Node Editor' },
	{ id: 'window_tools', panel: barPanel(MAIN_BAR), label: 'Tools' },
] as const

const actions = useActionsStore()

/** What this was built from, at the end of a menu, to tell which it is that is running. */
const COMMIT: string = import.meta.env.VITE_COMMIT
actions.setMenuExtras('file', [
	{
		label: `Copy Commit ID (${COMMIT})`,
		icon: 'mdi:source-commit',
		perform: () => void navigator.clipboard.writeText(COMMIT),
	},
])

const selection = computed(() =>
	selectedOf(document.root.value, document.env.value, selected.value)
)
/**
 * What the actions are about: what is selected, or among points, the points chosen in it, which
 * are what is done to next and are not what they are of, as a corner of a rect is not the rect.
 */
const subject = computed(() =>
	tool.value === 'points' && chosenParts.value.length > 0
		? // A point chosen is a place, even where it is all of a row, and not a row to arrange or export.
			selectedOf(document.root.value, document.env.value, chosenParts.value).map(chosen => ({ ...chosen, isRow: false }))
		: selection.value
)
/** What a hole can be filled from, when nothing selected fills it. */
const rowsToChoose = computed(() => {
	const root = programOf(document.root.value)
	return root
		? selectedOf(root, document.env.value, layersOf(root).map(name => rowCalled('', name)))
		: []
})
/** The row of a list of rows at a place on the screen, if there is one. */
function listedRowAt(x: number, y: number): Selected | null {
	const row = window.document
		.elementFromPoint(x, y)
		?.closest('.TqParameterTreeItem')
		?.querySelector('.row .row-path')
		?.getAttribute('data-path')
	return row ? selectedRow(row) : null
}
const selectedRow = (row: string): Selected | null =>
	selectedOf(document.root.value, document.env.value, [row])[0] ?? null

/**
 * What can be put around what is selected: what takes all of it, each in turn. One thing is
 * given to it where it is, and several become one row, as there is only one place for it.
 */
const wraps = computed(() => {
	const env = document.env.value
	const chosen = selection.value
	const root = programOf(document.root.value)
	const together = chosen.length > 1
	if (root === null || chosen.length === 0 || (together && !chosen.every(({ isRow }) => isRow))) {
		return []
	}
	const rows = chosen.map(({ row }) => row)
	// Values that are gone by, as cards are, are not made into one thing: what is made of them is a
	// row of its own that refers to them, and they stay to be changed.
	if (chosen.every(({ isRow, onCanvas, value }) => isRow && onCanvas !== undefined && typeof value !== 'object' && typeof value !== 'function')) {
		return filtersFor(chosen.map(({ value }) => value), env, functionsOfProgram(root, env))
			.filter(({ name, more }) => !NOT_FILTERS.has(name) && more.length === 0)
			.map(filter => ({
				id: `wrap_${filter.name}`,
				label: filter.label,
				keywords: ['Wrap', ...(filter.aliases ?? [])],
				tag: 'Wrap',
				icon: iconOfFunction(filter.name) ?? 'mdi:function-variant',
				around: false,
				over: true,
				perform(): void {
					const canvas = $canvas.value
					// As far below as a card is tall and a little more, however far in the canvas is.
					const below = canvas ? canvas.placeAt(0, CARD_BELOW)[1] - canvas.placeAt(0, 0)[1] : CARD_BELOW
					const made = withCallOver(root, env, filter, rows, below)
					if (made) setProgram(made.ast, [made.row])
				},
			}))
	}
	// What is drawn of a row is what goes in. How it is drawn is not part of what it is given,
	// and goes on to what they become, if that is something drawn.
	const namesOf = (of: readonly string[]) => of.map(row => nameOfRow(row) ?? '')
	const insideOf = (of: readonly string[]) =>
		of.map(row => reach(root, env, paintedRow(root, env, row))?.chain.at(-1)?.ast) as AST[]
	// What they become is called what makes it, and each of them goes on being called what it was, in there.
	const all = (filter: Filter, of: readonly string[]): Program | null =>
		combined(
			root,
			env,
			namesOf(of),
			insideOf(of),
			filter,
			call => (filter.fn.returnType === pathType ? withPaintOfRows(root, env, of, call) : call),
			nameMadeBy(root, filter)
		)
	/** The row of what `row` has become, called `name`, if it was called something there. */
	const renamedRow = (row: string, name: string): string =>
		nameOfRow(row) === null ? row : row.replace(/[^/]*$/, `binding:${name}`)
	const firstOf = (of: readonly string[], filter: Filter): string[] => [renamedRow(of[0]!, nameMadeBy(root, filter))]
	return filtersFor(chosen.map(({ value }) => value), env, functionsOfProgram(root, env))
		.filter(({ name }) => !NOT_FILTERS.has(name))
		.flatMap(filter => {
			const item = {
				id: `wrap_${filter.name}`,
				label: filter.label,
				keywords: ['Wrap', ...(filter.aliases ?? [])],
				tag: 'Wrap',
				icon: iconOfFunction(filter.name) ?? 'mdi:function-variant',
				around: changesGuides(filter.fn),
			}
			// What it wants more of is asked for, and it goes with what it takes when that is there.
			if (filter.more.length > 0) {
				return [
					{
						...item,
						params: filter.more.map(param => ({ ...param, asked: true })),
						perform(...picked: readonly Selected[]) {
							const of = [...rows, ...picked.map(({ row }) => row)]
							const next = new Set(of).size === of.length ? all(filter, of) : null
							if (next) setProgram(next, firstOf(of, filter))
						},
					},
				]
			}
			const around = together ? null : wrappedAt(root, env, paintedRow(root, env, rows[0]!), filter, nameOfRow(rows[0]!))
			// What it becomes may be nothing to draw with a style, as places scattered are not: it goes
			// around what is drawn all the same, which is let out of its style then, as nothing it takes.
			const done = together ? all(filter, rows) : around && withoutUnfitStyle(root, around, env, rows[0]!)
			if (!(isProgram(done))) return []
			// What is around it now is called what it is.
			const perform = (): void => {
				const renamed = together || nameOfRow(rows[0]!) === null ? null : renameBindingAt(done, env, rows[0]!, nameMadeBy(root, filter))
				if (isProgram(renamed)) setProgram(renamed, firstOf(rows, filter))
				else setProgram(done, together ? firstOf(rows, filter) : rows.slice(0, 1))
			}
			return [{ ...item, perform }]
		})
		.sort((a, b) => Number('params' in a) - Number('params' in b))
})

/** The row of what is at a place on the screen, listed or drawn. */
function rowOnScreenAt(x: number, y: number): Selected | null {
	const drawn = $canvas.value?.rowAtPoint(x, y)
	return listedRowAt(x, y) ?? (drawn ? selectedRow(drawn) : null)
}

actions.provideContext({
	types: actionTypesOver({
		rows: () => rowsToChoose.value,
		at: rowOnScreenAt,
		from: rowOnScreenAt,
		// As the row has it among the layers: what it is drawn as, or what makes it.
		icon: ({ value }) => iconOfPath(value) ?? (isRect(value) ? 'mdi:crop-free' : isArtboard(value) ? ARTBOARD_ICON : undefined),
	}),
	subject: () => subject.value,
	suggestions: () => {
		const items = wraps.value
		return items.length === 0 ? null : { heading: 'Wrap', items }
	},
})

// What a form asks for is pointed at, which a tool for drawing would take for drawing.
watch(
	() => actions.form,
	form => {
		if (form) tool.value = 'select'
	}
)

/** Of what is selected, or with nothing selected, of what the tools draw with. */
function swapPaints(): void {
	const [painted, rows] = selected.value.length > 0 ? [document, paintable.value] : [toolDocument, [PAINT_ROW]]
	const next = withPaintsSwapped(painted.root.value, painted.env.value, rows)
	if (isProgram(next) && next !== painted.root.value) painted.setRoot(next)
}

/** Does `act` to the rows it was given, which are then what is selected, if they were not. */
const onRows =
	(act: () => unknown) =>
	async (chosen: readonly Selected[]): Promise<void> => {
		const rows = chosen.map(({ row }) => row)
		if (rows.join() !== selected.value.join()) {
			selectOnCanvas(rows)
			await nextTick()
		}
		act()
	}

// In the code, what the cursor is in is what is selected, and these are not anything being typed.
// On the canvas, it is the places chosen with the tool that goes by parts, or else what is selected.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		const command = slotCommandOfKey(event)
		if (command !== 'step' && command !== 'all') return
		// On a Mac, Control+E goes to the end of the line, in anything that is typed in.
		if (/mac|ipod|iphone|ipad/i.test(navigator.userAgent) && !event.metaKey) return
		if (!(event.target as Element | null)?.closest?.('.AstProgramCode')) return
		event.preventDefault()
		event.stopPropagation()
		// A cursor in a number has nothing to step, and is in what does.
		const before = document.root.value
		for (const row of selected.value) {
			const parts = row.split('/')
			for (let upTo = parts.length; upTo > 0; upTo--) {
				const next = withStepKept(before, document.env.value, [parts.slice(0, upTo).join('/')], command)
				if (next === null || print(next) === print(before)) continue
				document.setRoot(next as Program)
				return
			}
		}
	},
	{ capture: true }
)

/** What a step goes by, outside of what is typed in: the places chosen with the tool that goes by parts, or else what is selected. */
const rowsToStep = (): readonly string[] => (chosenParts.value.length > 0 ? chosenParts.value : selected.value)

/** Steps `rows`, or works them out all the way. Whether anything changed. */
function stepRows(rows: readonly string[], command: 'step' | 'all'): boolean {
	const next = rows.length === 0 ? null : withStepKept(document.root.value, document.env.value, rows, command)
	if (!(isProgram(next))) return false
	setProgram(next)
	return true
}

// Anywhere else, unless a panel saw to it already, as one with a field selected does, or it is typed in.
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.defaultPrevented) return
	const command = slotCommandOfKey(event)
	if (command !== 'step' && command !== 'all') return
	if (/mac|ipod|iphone|ipad/i.test(navigator.userAgent) && !event.metaKey) return
	if ((event.target as Element | null)?.closest?.('input, textarea, [contenteditable], .AstProgramCode')) return
	if (stepRows(rowsToStep(), command)) event.preventDefault()
})

/** An artboard, for what is put onto one to be asked which. */
const artboardRowType = makeType('artboard', isArtboard, null)

/** What takes all that is selected, whatever it is. */
const rowsParam = { name: 'rows', type: rowType, many: true }

/**
 * One of what can be done to a slot, as an action. It goes by the rows it is given, which may
 * be parts of rows, and not by what is selected. A key that is a tool's does not do this.
 */
function slotAction(command: SlotCommand) {
	const { label, icon, ...rest } = SLOT_COMMANDS[command]
	const keys = 'keys' in rest ? rest.keys : undefined
	const isTool = keys?.length === 1 && toolKeys.has(keys[0].toLowerCase())
	const root = () => document.root.value
	return {
		id: `slot_${command}`,
		label,
		icon,
		...(keys && !isTool ? { hint: [...keys] } : {}),
		params: [{ name: 'rows', type: slotTypes[command], many: true }],
		describe(chosen: readonly Selected[]) {
			const here = chosen[0] && slotCommandAt(root(), document.env.value, chosen[0].row, command)
			return here ? { label: here.label, icon: here.icon } : null
		},
		perform(chosen: readonly Selected[]) {
			const rows = chosen.map(({ row }) => row)
			if (command === 'copy') {
				const text = copiedBySlotCommand(root(), document.env.value, rows, command)
				void navigator.clipboard.writeText(text)
				return
			}
			// Places chosen on the canvas are what is selected of what they are on.
			if ((command === 'step' || command === 'all') && chosenParts.value.length > 0 && rows.join() === selected.value.join()) {
				stepRows(chosenParts.value, command)
				return
			}
			const next = withSlotCommand(root(), document.env.value, rows, command)
			if (isProgram(next)) setProgram(next, command === 'delete' ? [] : undefined)
		},
	}
}

/** What was last known of where the pointer is, for what comes up there. */
let pointerAt: [number, number] | null = null
/** The part of the program whose row in a list the pointer is over, if it is over one. */
const slotUnderPointer = ref<string | null>(null)
useEventListener(window, 'pointermove', (event: PointerEvent) => {
	pointerAt = [event.clientX, event.clientY]
	// Held down, it is dragging what it was over, as a number is, which it may go off the row of.
	if (event.buttons !== 0) return
	// Anywhere on its row, which its name is on as much as what it has: the first there is in it, of
	// those of the rows inside it too, is its own.
	const target = event.target as Element | null
	const own = target?.closest?.('[data-row-path]') ?? target?.closest?.('.TqParameterTreeItem')?.querySelector('[data-row-path], .row-path[data-path]')
	const under = own?.getAttribute('data-row-path') ?? own?.getAttribute('data-path') ?? null
	if (under !== slotUnderPointer.value) slotUnderPointer.value = under
}, { passive: true, capture: true })

/**
 * The field to show on the canvas, as where places go, for it to be seen while it is changed: the
 * one whose row the pointer is over, or else the one that is selected or gone into. Something
 * that is part of a field, as how far a noise carries is, stands for the field it is part of.
 */
const fieldShown = computed(() => {
	const { root, env } = { root: document.root.value, env: document.env.value }
	const fieldAt = (from: string | null): ((place: Vec) => Vec) | null => {
		for (let path = from; path; path = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null) {
			const slot = reach(root, env, path)?.chain.at(-1)
			if (slot === undefined) continue
			const field = fieldOf(evaluate(slot.ast, slot.env).value, slot.expected ?? infer(slot.ast, slot.env))
			if (field !== null) return field
		}
		return null
	}
	for (const from of [slotUnderPointer.value, inspectorRow.value, ...selected.value, isolated.value]) {
		const field = fieldAt(from)
		if (field !== null) return field
	}
	return null
})

/** Where what is searched for by Tab comes up, while it is up. */
const quickAddAt = ref<readonly [number, number] | null>(null)
/** The parameter picked out in the inspector, which is what a Tab is about, if there is one. */
const inspectorRow = ref<string | null>(null)
/** Where what is searched for goes, if it goes in a value, and is not added to what is drawn. */
const quickFillAt = ref<string | null>(null)
// Going to the canvas is leaving what was picked out there.
useEventListener(window, 'pointerdown', (event: PointerEvent) => {
	if ((event.target as HTMLElement | null)?.closest?.('.canvas')) inspectorRow.value = null
}, { capture: true })
/** Where that was asked for in what is drawn, which is where a shape goes. */
const quickAddPlace = shallowRef<Vec>([0, 0])

/**
 * A row picked in the inspector that is a path a shape is made from is what is selected on the
 * canvas, with its own handles, while the inspector stays about the shape. Another row picked
 * there goes back to all of the shape.
 */
function pickInInspector(row: string | null): void {
	inspectorRow.value = row
	const [whole, other] = about.value
	const [root, env] = [document.root.value, document.env.value]
	if (row !== null && whole !== undefined && other === undefined && row.startsWith(`${whole}/`)) {
		if (pathOfRow(root, env, row) !== null) {
			heldInInspector.value = whole
			keptRow.value = null
		} else {
			// Any other parameter is picked out of the shape, which keeps its handles, as pressing
			// the handle for it does, for that one to say so.
			heldInInspector.value = null
			keptRow.value = whole
			keptByInspector = true
		}
		selected.value = [row]
		return
	}
	const back = heldInInspector.value ?? (keptByInspector ? keptRow.value : null)
	if (back !== null && pickedOut.value.length > 0) selected.value = [back]
	heldInInspector.value = null
	keptByInspector = false
}
/** Whether what is picked out of the shape kept was picked in the inspector, to go back from there. */
let keptByInspector = false

/**
 * Into a row from a list of them, as a double click on what it draws goes: what is gone into is
 * what the inspector is about, and not a part picked out of the shape it is in.
 */
function diveIntoRow(row: string): boolean {
	const [kept, held, byInspector] = [keptRow.value, heldInInspector.value, keptByInspector]
	keptRow.value = heldInInspector.value = null
	keptByInspector = false
	if ($canvas.value?.diveInto(row)) return true
	;[keptRow.value, heldInInspector.value, keptByInspector] = [kept, held, byInspector]
	return false
}
// Anything else selected, from anywhere, is not the shape that was held any more.
watch(selected, rows => {
	const held = heldInInspector.value
	if (held !== null && !rows.every(row => row.startsWith(`${held}/`))) heldInInspector.value = null
})

// Deleting a path that a shape is made from leaves nothing there, rather than taking the shape.
useHostDelete(() => {
	if (pickedOut.value.length === 0) return false
	// So does deleting what a parameter that is pointed at for refers to, for another to be.
	const cleared = heldInInspector.value !== null || pickedOut.value.every(row => isPointedAt(expectedAt(row)))
	if (!cleared) return false
	const next = withBlanks(document.root.value, document.env.value, pickedOut.value)
	if (isProgram(next)) setProgram(next)
	return true
})

/** Something chosen for where nothing is, or in place of what is, from among what fits there, coming up by it. */
function fillBlank(path: string, from: Element, blank = true): void {
	const { left, bottom } = from.getBoundingClientRect()
	// A shape goes in the middle of what is seen, there being nowhere on the canvas that was pointed at.
	quickAddPlace.value = $canvas.value?.placeAt(window.innerWidth / 2, window.innerHeight / 2) ?? [0, 0]
	quickFillAt.value = path
	// What is there already, as a function that is written out, can be gone around as well as replaced.
	fillingBlank.value = blank
	quickAddAt.value = [left, bottom + 4]
}
/** Whether what is being filled is where nothing is, which has nothing to wrap. */
const fillingBlank = ref(false)
watch(quickAddAt, at => {
	if (at === null) fillingBlank.value = false
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.key !== 'Tab' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return
	if (event.defaultPrevented || quickAddAt.value !== null) return
	const target = event.target as HTMLElement | null
	if (target?.closest?.('input, textarea, select, [contenteditable]')) return
	event.preventDefault()
	const middle: [number, number] = [window.innerWidth / 2, window.innerHeight / 2]
	const at: [number, number] = pointerAt ?? middle
	// What is drawn is added to, a guide too. A value on its own, however it is selected, wants another.
	const [only, other] = selection.value
	const isValue =
		only !== undefined &&
		other === undefined &&
		!drawingType.fits(only.value) &&
		!drawsAt(document.root.value, document.env.value, only.row)
	// Several places chosen on the canvas are what is added takes, not something to fill.
	// A part of how something is painted is one place only where one thing is painted.
	const picked = inspectorRow.value !== null && paintKeyOf(inspectorRow.value) !== null && paintable.value.length !== 1 ? null : inspectorRow.value
	quickFillAt.value = chosenParts.value.length > 1 ? null : (picked ?? (isValue ? only.row : null))
	// A shape goes where it is pointed at on the canvas, or else in the middle of what is seen: what
	// fills a place is not pointed at anywhere, and a panel the pointer is over would only hide it.
	const pointed = quickFillAt.value === null && pointerAt !== null && ($canvas.value?.isAt(at[0], at[1]) ?? false)
	const placed = pointed ? at : middle
	quickAddPlace.value = $canvas.value?.placeAt(placed[0], placed[1]) ?? [0, 0]
	quickAddAt.value = at
})

/** The part of how something is painted that a row of the style in the inspector is of, if it is one. */
const PAINT_ROW_PATH = 'paint:'
const paintKeyOf = (path: string): keyof Paint | null => (path.startsWith(PAINT_ROW_PATH) ? (path.slice(PAINT_ROW_PATH.length) as keyof Paint) : null)

/**
 * Where what is searched for goes, in the program it goes into. A part of how something is painted
 * goes where its style says it: which is said first, as what it is, where it is not, in a program
 * that is only the document's once something is chosen.
 */
const fillPlace = computed<{ program: Program; at: string; said: boolean } | null>(() => {
	const [filling, program] = [quickFillAt.value, programOf(document.root.value)]
	if (filling === null || program === null) return null
	const key = paintKeyOf(filling)
	if (key === null) return { program, at: filling, said: true }
	const [row, other] = paintable.value
	const place = row === undefined || other !== undefined ? null : paintPlace(program, document.env.value, row, key)
	return place !== null && isProgram(place.program) ? { program: place.program, at: place.at, said: place.said } : null
})

/** A number typed where one is wanted, as it is written, in place of what is there. */
function quickAddTyped(query: string): QuickAddItem | null {
	if (fillPlace.value === null) return null
	const { program, at: filling } = fillPlace.value
	const next = withNumberTyped(program, document.env.value, filling, query)
	if (!isProgram(next)) return null
	const written = query.trim()
	return { id: 'fill_typed', name: '', label: written, group: 'Values', icon: 'mdi:pound', action: 'replace', perform: () => setProgram(next) }
}

/** What takes what is selected, and then all there is to add, as what can be searched for. */
const quickAddItems = computed<readonly QuickAddItem[]>(() => {
	if (quickAddAt.value === null) return []
	const program = fillPlace.value?.program ?? programOf(document.root.value)
	if (quickFillAt.value !== null) {
		if (fillPlace.value === null || program === null) return []
		const { at: filling, said } = fillPlace.value
		// What is not said yet has nothing written there to go around: it is only chosen.
		const blank = fillingBlank.value || !said
		const isBlock = blockAt(program, document.env.value, filling) !== null
		const isStep = isPipeStepAt(program, document.env.value, filling)
		const block: QuickAddItem[] = blank || isStep
			? []
			: [
					...(isBlock ? [] : [{ id: 'fill_block', name: 'block', label: 'Block', aliases: BLOCK_ALIASES, group: 'Wrap', icon: 'mdi:code-braces', action: 'wrap' as const, perform: () => putInBlock(filling) }]),
					// A pipe goes around anything, as a block does: what was there is what its steps start from.
					...(isPipeAt(program, document.env.value, filling)
						? []
						: [{ id: 'fill_pipe', name: 'pipe', label: 'Pipe', aliases: ['|>', 'steps', 'chain'], group: 'Wrap', icon: PIPE_ICON, action: 'wrap' as const, perform: () => putInPipe(filling) }]),
				]
		// With a pipe there, what is asked for is first of all one more step of it.
		const nextStep = blank ? null : nextStepOf(program, document.env.value, filling)
		const steps: QuickAddItem[] =
			nextStep === null
				? []
				: fillersAt(program, document.env.value, nextStep).map(filler => ({
						id: `step_${filler.name}`,
						name: filler.name,
						label: filler.label,
						...(filler.aliases ? { aliases: filler.aliases } : {}),
						group: 'Add Step',
						icon: iconOfFunction(filler.name) ?? 'mdi:function-variant',
						perform() {
							const next = withFilled(program, document.env.value, nextStep, filler, quickAddPlace.value)
							if (isProgram(next)) setProgram(next)
						},
					}))
		if (steps.length > 0) return [...steps, ...block]
		return [...block, ...fillersAt(program, document.env.value, filling)
					.filter(filler => !blank || filler.group !== 'Wrap')
					.map(filler => ({
					id: `fill_${filler.value ? 'value_' : ''}${filler.name}`,
					name: filler.name,
					label: filler.label,
					...(filler.aliases ? { aliases: filler.aliases } : {}),
					group: filler.group,
					icon: filler.value ? 'mdi:at' : (iconOfFunction(filler.name) ?? 'mdi:function-variant'),
					action: filler.group === 'Wrap' ? ('wrap' as const) : ('replace' as const),
					perform() {
						const next = withFilled(program, document.env.value, filling, filler, quickAddPlace.value)
						if (isProgram(next)) setProgram(next)
					},
				}))]
	}
	const env = document.env.value
	const root = program
	// Points chosen within a shape stand for it, as a vertex picked with the white arrow does.
	const parts = chosenParts.value
	const given = [...selected.value.filter(row => !parts.some(part => part === row || part.startsWith(`${row}/`))), ...parts]
	const every = root === null ? [] : addablesIn(root, env)
	// With something selected, only what has to do with it: what takes one of its kind, or gives one.
	const addable = root === null ? [] : concerning(root, env, every, given)
	const drawn = new Set(addable.filter(({ alone }) => !alone).map(({ name }) => name))
	// Points and other guides stay where they are, referred to by what is made of them.
	const referred = root !== null && areGuides(root, env, selected.value)
	// Unless it is what makes more of the same of them, as distorting a point cloud does, which goes around them.
	// What is made of values that are gone by is anything that takes them, drawn or not.
	const taken = wraps.value.filter(item => 'over' in item || ((!referred || item.around) && drawn.has(item.id.slice('wrap_'.length)))).map(item => ({
		id: item.id,
		name: item.id.slice('wrap_'.length),
		label: item.label,
		// All but the first is what else it is known as, which it is searched for by here too.
		...(item.keywords.length > 1 ? { aliases: item.keywords.slice(1) } : {}),
		group: 'Selected',
		icon: item.icon,
		action: 'wrap' as const,
		// Whatever it would want more of goes by what it starts as, with nothing asked for here.
		perform: item.perform as () => void,
		// Made of values that are gone by, it is beside them as it is.
		...('over' in item ? {} : { beside: () => addBeside(item.id.slice('wrap_'.length)) }),
	}))
	/** `name` as a row of its own beside what is selected, made of it by referring to it, which stays as it is. */
	const addBeside = (name: string): void => {
		if (root === null) return
		// What is drawn with a style of its own is referred to as the path that is drawn, inside the style.
		const styled = parts.length === 0 && selected.value.some(row => paintedRow(root, env, row) !== row)
		const added = withAdded(root, env, name, quickAddPlace.value, styled ? given.map(row => paintedRow(root, env, row)) : given)
		if (!added) return
		tool.value = 'select'
		// What went into one of what is selected leaves that as it is selected.
		if (added.into) return setProgram(added.ast)
		// An artboard is as it is put down: nothing is drawn of it to give a style, and it is on no other.
		if (added.whole) return setProgram(added.ast, [added.row])
		const painted = withPaintAdded(added.ast, env, added.row, toolAttributes.value.paint)
		// It goes onto the artboard that is being worked on, where it was put on the canvas.
		const put = activeBoard.value === null ? null : withLayerOnto(painted, env, added.row, activeBoard.value)
		if (put !== null && isProgram(put.ast)) setProgram(put.ast, [put.row])
		else setProgram(painted, [added.row])
	}
	const already = new Set(taken.map(({ name }) => name))
	// A block for nodes: around the one row that is selected, inside the style it is drawn with, or
	// else a row of its own that starts with a shape where it was asked for.
	const around = root !== null && parts.length === 0 && selected.value.length === 1 ? paintedRow(root, env, selected.value[0]!) : null
	// A shape put down where it was asked for, as any is, for a block or a pipe to go around: inside
	// its style, which leaves what goes around it as the path that takes.
	const startedShape = (): { ast: AST; row: string; inside: string } | null => {
		if (root === null) return null
		const added = withAdded(root, env, BLOCK_STARTS_AS, quickAddPlace.value)
		if (!added) return null
		tool.value = 'select'
		const painted = withPaintAdded(added.ast, env, added.row, toolAttributes.value.paint)
		const put = activeBoard.value === null ? null : withLayerOnto(painted, env, added.row, activeBoard.value)
		const [ast, row] = put !== null && isProgram(put.ast) ? [put.ast, put.row] : [painted, added.row]
		return { ast, row, inside: paintedRow(ast, env, row) }
	}
	const block: QuickAddItem[] =
		root === null || selected.value.length > 1 || parts.length > 0 || (around !== null && blockAt(root, env, around) !== null)
			? []
			: around !== null
				? [
						{ id: 'wrap_block', name: 'block', label: 'Block', aliases: BLOCK_ALIASES, group: 'Selected', icon: 'mdi:code-braces', action: 'wrap', perform: () => putInBlock(around) },
						...(isPipeAt(root, env, around)
							? []
							: [{ id: 'wrap_pipe', name: 'pipe', label: 'Pipe', aliases: ['|>', 'steps', 'chain'], group: 'Selected', icon: PIPE_ICON, action: 'wrap' as const, perform: () => putInPipe(around) }]),
					]
				: [
						{
							id: 'add_block',
							name: 'block',
							label: 'Block',
							aliases: [...BLOCK_ALIASES, 'nodes'],
							group: 'Shapes',
							icon: 'mdi:code-braces',
							perform() {
								// A block comes to its last, so it starts with something: a shape, as a row of a canvas
								// says nothing of what it wants, put down as any shape is and then given the block.
								const started = startedShape()
								if (started === null) return
								const next = withBlockAround(started.ast, env, started.inside, freeName(started.ast, 'value'))
								if (!isProgram(next)) return
								setProgram(next, [started.row])
								openNodes(started.inside)
							},
						},
						{
							id: 'add_pipe',
							name: 'pipe',
							label: 'Pipe',
							aliases: ['|>', 'steps', 'chain'],
							group: 'Shapes',
							icon: PIPE_ICON,
							perform() {
								// A pipe starts from something as a block does: a shape, for steps to be added to.
								const started = startedShape()
								if (started === null) return
								const next = withPipeAround(started.ast, env, started.inside)
								if (isProgram(next)) setProgram(next, [started.row])
							},
						},
					]
	return [
		...taken,
		...block,
		...addable
			.filter(({ name }) => !already.has(name))
			.map(({ name, label, aliases, group, quiet }) => ({
				id: `add_${name}`,
				name,
				label,
				...(aliases ? { aliases } : {}),
				group,
				...(quiet ? { quiet } : {}),
				icon: iconOfFunction(name) ?? 'mdi:function-variant',
				// What does not go around what is selected, as a guide is a row of its own, is made of it there.
				perform: () => addBeside(name),
			})),
		// When something happens, put on the canvas as a card that lights up each time it does.
		...(root === null
			? []
			: EMITTERS_TO_ADD.map(({ name, label, icon, code, aliases }) => ({
					id: `emitter_${name}`,
					name: `emitter.${name}`,
					label,
					aliases,
					group: 'Values',
					icon,
					perform() {
						const added = withEmitterAdded(root, env, parse(code), name, quickAddPlace.value)
						if (!added) return
						tool.value = 'select'
						setProgram(added.ast, [added.row])
					},
				}))),
		// A value of any type that can be written out, put where it was asked for as a card.
		...(root === null
			? []
			: valueTypesIn(env)
					// What is added as a guide already, as a point is, is not listed again as a value.
					.filter(({ name }) => !addable.some(item => item.name === name) && !already.has(name))
					.map(({ name, label, icon, common }) => ({
					id: `value_${name}`,
					name,
					label,
					group: 'Values',
					...(common ? {} : { quiet: true }),
					icon: icon ?? 'mdi:tag-outline',
					perform() {
						const added = withValueAdded(root, env, name, quickAddPlace.value)
						if (!added) return
						tool.value = 'select'
						setProgram(added.ast, [added.row])
					},
				}))),
	]
})

// What a handle picked out of a row is what a key is about, rather than all of the row.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		const command = slotCommandOfKey(event)
		if (command === null || pickedOut.value.length === 0 || event.defaultPrevented) return
		const target = event.target as HTMLElement | null
		if (target?.closest?.('input, textarea, [contenteditable], .monaco-editor')) return
		event.stopPropagation()
		event.preventDefault()
		const next = withSlotCommand(document.root.value, document.env.value, pickedOut.value, command)
		if (isProgram(next)) setProgram(next)
	},
	{ capture: true }
)

/** The same for each row of what is selected, of which there can be very many to list it for. */
const selectionMenu = computed(() => actions.menuFor(selection.value))

const multiSelect = useMultiSelectStore()

// A Detent Dial, if there is one, turns the number selected last, or picked out by a handle.
useDial(() => (pickedOut.value.length > 0 ? pickedOut.value : chosenParts.value))

/** What can be done to the slot at `path`, or to all that is selected, if it is among that. */
function commandsFor(path: string): MenuItem[] {
	if (selected.value.includes(path)) return selectionMenu.value
	// Or to all of the fields selected along with it, as several numbers of a shape are.
	return actions.menuFor(selectedOf(document.root.value, document.env.value, pathsTogether(path, multiSelect.selectedInputs)))
}

/** How far under the cards it is made of a card is put, on screen. */
const CARD_BELOW = 44

/** How far apart, on the canvas, cards are that are put on it together. */
const CARD_GAP = 32

/** The rows are put on the canvas as cards, in the middle of what is seen of it, one under another. */
function putOnCanvas(rows: readonly string[]): void {
	const [x, y] = $canvas.value?.middleSeen() ?? [0, 0]
	const env = document.env.value
	const next = rows.reduce<AST>((root, row, i) => cardPutAt(root, row, [x, y + i * CARD_GAP]) ?? root, document.root.value)
	if (isProgram(next)) document.setRoot(next)
}

/**
 * A row pulled out of a list onto the canvas is put there as a card, if it is something one can
 * be of: a row of the program as it is, and what is written inside one under a name of its own.
 */
function dragRowOut(row: string, x: number, y: number): void {
	const canvas = $canvas.value
	const { root, env } = { root: document.root.value, env: document.env.value }
	if (!canvas?.isAt(x, y)) return
	// What is written inside something else, as an argument is, is given a name of its own first.
	if (!elementsHeldIn(root, env).some(held => held.row === row)) return extractOntoCanvas(row, x, y)
	if (!canBeCard(root, env, row)) return
	const next = cardPutAt(root, row, canvas.placeAt(x, y))
	if (isProgram(next)) setProgram(next, [row])
}

/** `root`, with the row at `row` a card at a place on the canvas, wide enough to show what it is called, as one pulled there is. */
function cardPutAt(root: AST, row: string, at: Vec): AST | null {
	const env = document.env.value
	const placed = withCardAt(root, env, row, at)
	return placed === null ? null : (withCardNamed(placed, env, row) ?? placed)
}

/**
 * What is written at `path` is given a name of its own and put on the canvas as a card, at a place
 * on screen, with where it was written referring to it.
 */
function extractOntoCanvas(path: string, x: number, y: number): void {
	const canvas = $canvas.value
	const env = document.env.value
	if (!canvas?.isAt(x, y)) return
	const extracted = extractedValueAt(document.root.value, env, path)
	if (extracted !== null) extractedOntoCanvas(extracted, x, y)
}

/** What has been given a name of its own, as a program with it in, is put on the canvas as a card, at a place on screen. */
function extractedOntoCanvas(extracted: { ast: AST; name: string }, x: number, y: number): void {
	const canvas = $canvas.value
	const env = document.env.value
	if (!canvas?.isAt(x, y)) return
	const row = `binding:${extracted.name}`
	const next = canBeCard(extracted.ast, env, row) ? cardPutAt(extracted.ast, row, canvas.placeAt(x, y)) : extracted.ast
	if (isProgram(next)) setProgram(next)
}

function takeOffCanvas(rows: readonly string[]): void {
	const env = document.env.value
	const next = rows.reduce<AST>((root, row) => withoutCard(root, env, row) ?? root, document.root.value)
	if (isProgram(next)) document.setRoot(next)
}

const canvasMenu = ref<readonly [number, number] | null>(null)
/** The row a right click was on, which may be a card, and has more to offer then. */
const canvasMenuRow = ref<string | null>(null)
const canvasMenuItems = computed((): MenuItem[] => {
	if (canvasMenu.value === null) return []
	const row = canvasMenuRow.value
	const card = row === null ? undefined : cardsOf(document.root.value, document.env.value).find(each => each.row === row)
	if (row === null || card === undefined) return actions.menuFor(subject.value)
	// What is done to what is selected is not done to a card that is not selected.
	const rest: MenuItem[] = selected.value.includes(row)
		? actions.menuFor(subject.value)
		: [{ label: 'Take off Canvas', icon: 'mdi:pin-off-outline', perform: () => takeOffCanvas([row]) }]
	return [
		{
			label: 'Link',
			icon: 'mdi:link-variant',
			// Only its end is pulled, onto what is to go by the card.
			perform: () => {},
			drag: { icon: 'ph:spiral', start: event => $canvas.value?.whipCard(row, event) },
		},
		{ separator: true },
		...rest,
	]
})

/** A right click is on what is under it, along with what it is selected with. */
function openCanvasMenu(x: number, y: number, row: string | null): void {
	if (row === null) return
	// A card keeps what is selected, so that it can be pulled onto what the inspector shows of that.
	const isCard = cardsOf(document.root.value, document.env.value).some(card => card.row === row)
	if (!isCard && !selected.value.includes(row)) selectOnCanvas([row])
	canvasMenuRow.value = row
	canvasMenu.value = [x, y]
}

/** Where a menu of the inspector's was opened on the canvas, for what it opens to write in to open from there. */
const menuFrom = ref<readonly [number, number] | null>(null)
const $menuFrom = useTemplateRef<HTMLElement>('$menuFrom')

/**
 * A right click on a handle is on what it is about, and offers what the inspector does for that:
 * for one that is about several things, each of them, under what it is called.
 */
async function openHandleMenu(x: number, y: number, parameters: readonly string[], row: string): Promise<void> {
	const inspector = $inspector.value
	if (!inspector) return openCanvasMenu(x, y, row)
	menuFrom.value = [x, y]
	/** The row there is of `path` in the inspector: of itself, or of what it is in, as a number of a size that is closed. */
	const shown = (path: string): string | null => {
		for (let at = path; at.length > row.length; at = at.slice(0, at.lastIndexOf('/'))) {
			if (inspector.menuAt(at) !== null) return at
		}
		return null
	}
	let paths = [...new Set(parameters.flatMap(path => shown(path) ?? []))]
	// What is alone is brought into view there, if none of it is, as a row inside one that is closed.
	if (paths.length === 0 && parameters.length === 1) {
		inspector.reveal(parameters[0]!)
		await nextTick()
		await nextTick()
		paths = parameters.filter(path => inspector.menuAt(path) !== null)
	}
	const { root, env } = document
	const offered = paths.flatMap(path => {
		const items = inspector.menuAt(path, $menuFrom.value ?? undefined) ?? []
		const slot = reach(root.value, env.value, path)?.chain.at(-1)
		return items.length === 0 || slot === undefined ? [] : [{ label: titleOf(slot), items }]
	})
	// With nothing of the inspector to offer, it is a click on the shape.
	if (offered.length === 0) return openCanvasMenu(x, y, row)
	offerMenu.value = {
		at: [x, y],
		items: offered.length === 1 ? offered[0]!.items : offered.map(({ items, ...said }) => ({ ...said, children: items })),
	}
}

// Each with what else it is known as, to be found by.
const registered = withAliases([
	{
		// Claude, asked in words to do something with what is selected, or with all of it if nothing is:
		// it reads and edits the program as an agent does, with the key the user gave in Preferences.
		id: 'ai_ask',
		label: 'Ask AI...',
		order: 980,
		icon: 'mdi:creation-outline',
		bind: 'command+k',
		params: [{ name: 'prompt', type: textType, asked: true }],
		perform: (prompt: string) => void askClaude(prompt),
	},
	{
		// A notice, from a script or from here: what it says can be Markdown, and its icon says how
		// it is to be taken, `info`, `warning` or `alert`, or is any icon by its name.
		id: 'toast',
		label: 'Show a Toast',
		order: 990,
		icon: 'mdi:message-alert-outline',
		params: [
			{ name: 'message', type: textType, asked: true },
			{ name: 'icon', type: toastIconType, asked: true, optional: true },
		],
		perform: (message: string, icon?: string) => {
			const toast = toastOf(message, icon)
			if (toast !== null) toasts.show(toast)
		},
	},
	{
		id: 'preferences',
		label: 'Preferences',
		order: 1000,
		icon: 'mdi:cog-outline',
		bind: 'command+,',
		perform: () =>
			void useModalStore().promptTabs(
				[
					{ id: 'appearance', title: 'Appearance', component: markRaw(Preferences), props: { appearance } },
					{ id: 'ai', title: 'AI', component: markRaw(AiPreferences) },
					{ id: 'dial', title: 'Dial', component: markRaw(DialPreferences) },
				],
				{ title: 'Preferences' }
			),
	},
	{
		id: 'file',
		order: 10,
		icon: 'mdi:file-outline',
		children: [
			{
				id: 'file_new',
				label: 'New',
				icon: 'mdi:file-plus-outline',
				perform() {
					void files.add()
				},
			},
			{
				id: 'file_new_sketch',
				label: 'New Sketch',
				icon: 'mdi:file-document-edit-outline',
				perform() {
					void files.add(parse(NEW_SKETCH) as Program)
				},
			},
			{ id: 'file_open', label: 'Open...', icon: 'mdi:folder-open-outline', bind: 'command+o', perform: () => files.open() },
			{ id: 'file_save', label: 'Save', icon: 'mdi:content-save-outline', bind: 'command+s', perform: () => files.save(false) },
			{ id: 'file_save_as', label: 'Save As...', icon: 'mdi:content-save-edit-outline', bind: 'command+shift+s', perform: () => files.save(true) },
			// The browser asks before it tells which fonts are installed, and only in answer to a press.
			...(canListInstalledFonts()
				? [{ id: 'fonts_installed', label: 'Use Installed Fonts', icon: 'ph:text-aa', perform: () => void listInstalledFonts() }]
				: []),
			{
				id: 'file_export_svg',
				label: 'Export Region...',
				icon: 'mdi:export-variant',
				// All of a program is what saving it writes. This is one region of it.
				// Which region: an area, which is that much of everything, an artboard, which is as large as it is
				// with what is on it, or something drawn, which is as much as it takes up.
				params: [{ name: 'region', type: exportableType }],
				perform(chosen: Selected) {
					const root = document.root.value
					const env = document.env.value
					const { value, row } = chosen
					const area = isRect(value) ? value : isArtboard(value) ? (value as ArtboardValue).area : undefined
					const drawings = isRect(value) ? [] : [row]
					const svg = svgOfRows(root, env, exportedRows(root, env, drawings), area)
					// It says so when it comes to nothing, or cannot be written, rather than only not happening.
					if (svg === null) {
						toasts.show({ icon: 'mdi:export-variant', tone: 'warning', message: 'There is nothing drawn there to export.' })
						return
					}
					void exportSvg(svg, files.activeTab.value?.name ?? 'sketch').then(how => {
						if (how === 'downloaded') {
							toasts.show({ icon: 'mdi:export-variant', tone: 'info', message: 'Exported to your downloads, as the save dialog could not be opened.' })
						}
					})
				},
			},
		],
	},
	{
		id: 'edit',
		order: 20,
		icon: 'mdi:pencil-outline',
		children: [
			{
				id: 'edit_format_code',
				label: 'Format Code',
				icon: 'mdi:format-align-left',
				hint: ['⌘', '⇧', 'F'],
				perform: async () => {
					// What is open for one thing to be written is what it is about, and nothing else.
					if (formatOneExpression()) return
					showCode()
					await nextTick()
					$code.value?.format()
				},
			},
			{ id: 'edit_undo', label: 'Undo', icon: 'mdi:undo', perform: () => document.undo() },
			{ id: 'edit_redo', label: 'Redo', icon: 'mdi:redo', perform: () => document.redo() },
			{ id: 'edit_cut', label: 'Cut', icon: 'mdi:content-cut', params: [rowsParam], perform: onRows(() => $editor.value?.cut()) },
			{ id: 'edit_copy', label: 'Copy', icon: 'mdi:content-copy', params: [rowsParam], perform: onRows(() => $editor.value?.copy()) },
			{
				id: 'edit_copy_value',
				label: SLOT_COMMANDS.value.label,
				icon: SLOT_COMMANDS.value.icon,
				params: [{ name: 'values', type: copyableType, many: true }],
				perform(chosen: readonly Selected[]) {
					const texts = chosen.flatMap(({ row }) => {
						const current = selectedRow(row)
						return (current && valueTextOf(current, document.env.value)) ?? []
					})
					void navigator.clipboard.writeText(texts.join('\n'))
				},
			},
			{
				id: 'edit_paste',
				label: 'Paste',
				icon: 'mdi:content-paste',
				async perform() {
					$editor.value?.paste(await navigator.clipboard.readText())
				},
			},
			{ id: 'edit_paste_front', label: 'Paste in Front', icon: 'mdi:arrange-bring-forward', bind: 'command+f', perform: () => pasteBeside('front') },
			{ id: 'edit_paste_back', label: 'Paste in Back', icon: 'mdi:arrange-send-backward', bind: 'command+b', perform: () => pasteBeside('back') },
			{
				id: 'edit_duplicate',
				label: 'Duplicate',
				icon: 'mdi:content-duplicate',
				bind: 'command+d',
				params: [rowsParam],
				perform: onRows(() => {
					const text = copiedRows(document.root.value, document.env.value, selected.value)
					if (text !== '') inPlace(() => $editor.value?.duplicate(text))
				}),
			},
			...(['copy', 'delete'] as const).map(slotAction),
			{
				id: 'edit_select_all',
				label: 'Select All',
				icon: 'mdi:select-all',
				bind: 'command+a',
				perform: () => selectOnCanvas(rowsToTake(document.root.value, document.env.value, isolated.value)),
			},
		],
	},
	{
		id: 'object',
		order: 30,
		icon: 'mdi:shape-outline',
		children: [
			{ id: 'object_front', label: 'Bring to Front', icon: 'mdi:arrange-bring-to-front', bind: 'shift+]', params: [rowsParam], perform: onRows(() => arrange('front')) },
			{ id: 'object_forward', label: 'Bring Forward', icon: 'mdi:arrange-bring-forward', bind: ']', params: [rowsParam], perform: onRows(() => arrange('forward')) },
			{ id: 'object_backward', label: 'Send Backward', icon: 'mdi:arrange-send-backward', bind: '[', params: [rowsParam], perform: onRows(() => arrange('backward')) },
			{ id: 'object_back', label: 'Send to Back', icon: 'mdi:arrange-send-to-back', bind: 'shift+[', params: [rowsParam], perform: onRows(() => arrange('back')) },
			...(['step', 'all', 'pin', 'hide'] as const).map(slotAction),
			{ id: 'object_isolate', label: 'Isolate', icon: 'mdi:target', params: [rowsParam], perform: onRows(() => isolateRow(selected.value[0]!)) },
			{ id: 'object_exit_isolation', label: 'Exit Isolation', icon: 'mdi:arrow-collapse-up', perform: () => $canvas.value?.leaveIsolated() },
			{ id: 'object_swap_paint', label: 'Swap Fill and Stroke', icon: 'mdi:swap-horizontal', bind: 'shift+x', perform: swapPaints },
			{ id: 'object_switch_paint_front', label: 'Switch Between Fill and Stroke', icon: 'ph:intersect-square', bind: 'x', perform: switchPaintFront },
			{ id: 'object_expand_text', label: 'Expand Text to Outlines', icon: 'ph:text-outdent', bind: 'command+e', params: [rowsParam], perform: onRows(() => expandText()) },
			{ id: 'object_flip_relation', label: 'Flip Relation', icon: 'ph:arrows-left-right', params: [rowsParam], perform: onRows(() => flipRelation()) },
			{
				id: 'object_onto_artboard',
				label: 'Put onto Active Artboard',
				icon: ARTBOARD_ICON,
				params: [rowsParam],
				perform: onRows(() => {
					if (activeBoard.value !== null) putOnto(activeBoard.value)
				}),
			},
			{
				id: 'object_move_to_artboard',
				label: 'Move to Artboard...',
				icon: ARTBOARD_ICON,
				// Which artboard is asked for, by pointing at one, and what is selected goes straight onto it.
				params: [{ name: 'artboard', type: artboardRowType, asked: true }],
				perform(picked: Selected) {
					putOnto(picked.row)
				},
			},
			{ id: 'object_off_artboard', label: 'Take off Artboard', icon: 'mdi:tray-arrow-up', params: [rowsParam], perform: onRows(() => putOnto(null)) },
			{ id: 'object_group', label: 'Group', icon: 'mdi:group', bind: 'command+g', params: [rowsParam], perform: onRows(() => group()) },
			{ id: 'object_generalize', label: 'Make into a Function', icon: 'mdi:function-variant', params: [rowsParam], perform: onRows(() => generalize()) },
			{
				id: 'object_partially_apply',
				label: 'Partially Apply',
				icon: 'mdi:function',
				// The arguments chosen are what the function goes on being given, and the rest is said in it.
				params: [{ name: 'arguments', type: argumentType, many: true }],
				perform: (chosen: readonly Selected[]) => partiallyApply(chosen.map(({ row }) => row)),
			},
			{
				id: 'object_put_on_canvas',
				label: 'Put on Canvas',
				icon: 'mdi:pin-outline',
				params: [{ name: 'values', type: cardableType, many: true }],
				perform: (chosen: readonly Selected[]) => putOnCanvas(chosen.map(({ row }) => row)),
			},
			{
				id: 'object_take_off_canvas',
				label: 'Take off Canvas',
				icon: 'mdi:pin-off-outline',
				params: [{ name: 'cards', type: cardType, many: true }],
				perform: (chosen: readonly Selected[]) => takeOffCanvas(chosen.map(({ row }) => row)),
			},
			{
				id: 'object_open_nodes',
				label: 'Open in Node Editor',
				icon: 'ph:graph',
				params: [{ name: 'block', type: blockType }],
				perform: ({ row }: Selected) => openNodes(row),
			},
			{
				id: 'object_put_in_block',
				label: 'Put in a Block',
				icon: 'mdi:code-braces',
				params: [{ name: 'expression', type: blocklessType }],
				perform: ({ row }: Selected) => putInBlock(row),
			},
			{
				id: 'object_put_in_pipe',
				label: 'Put in a Pipe',
				icon: PIPE_ICON,
				params: [{ name: 'value', type: pipelessType }],
				perform: ({ row }: Selected) => putInPipe(row),
			},
			{ id: 'object_ungroup', label: 'Ungroup', icon: 'mdi:ungroup', bind: 'command+shift+g', params: [{ name: 'groups', type: ungroupableType, many: true }], perform: onRows(ungroup) },
		],
	},
	{
		id: 'view',
		order: 40,
		icon: 'mdi:eye-outline',
		children: [
			{ id: 'view_fit', label: 'Fit All', icon: 'mdi:fit-to-screen-outline', bind: 'shift+1', perform: () => fit() },
			{ id: 'view_fit_selection', label: 'Fit Selection', icon: 'mdi:selection-search', bind: 'shift+2', params: [rowsParam], perform: onRows(() => fit(selected.value)) },
			{ id: 'view_actual', label: 'Actual Size', icon: 'mdi:numeric-1-box-outline', bind: 'command+0', perform: () => $canvas.value?.zoomTo(1) },
			{
				id: 'view_zoom_to',
				label: 'Zoom To',
				icon: 'mdi:magnify',
				params: [{ name: 'percent', type: numberType, asked: true }],
				perform: (percent: number) => $canvas.value?.zoomTo(percent / 100),
			},
			{ id: 'view_zoom_in', label: 'Zoom In', icon: 'mdi:magnify-plus-outline', bind: 'command+=', perform: () => $canvas.value?.zoomBy(ZOOM_STEP) },
			{ id: 'view_zoom_out', label: 'Zoom Out', icon: 'mdi:magnify-minus-outline', bind: 'command+-', perform: () => $canvas.value?.zoomBy(1 / ZOOM_STEP) },
			{ id: 'view_dimensions', label: 'Toggle Dimensions', icon: 'ph:ruler', bind: 'd', perform: () => (dimensionsOn.value = !dimensionsOn.value) },
			{ id: 'view_rulers', label: 'Toggle Rulers', icon: 'mdi:ruler-square', bind: 'shift+r', perform: () => (rulersOn.value = !rulersOn.value) },
			{ id: 'view_snapping', label: 'Toggle Snapping', icon: 'ph:magnet', bind: 'command+u', perform: () => (snappingOn.value = !snappingOn.value) },
			{ id: 'view_referring', label: 'Toggle References', icon: 'ph:link-simple', bind: 'l', perform: () => (referringOn.value = !referringOn.value) },
			{ id: 'view_snapping_beyond', label: 'Toggle Snapping Beyond Lines', icon: 'ph:line-segments', perform: () => (snappingBeyond.value = !snappingBeyond.value) },
			{ id: 'view_dots', label: 'Toggle Dots', icon: 'ph:dots-nine', perform: () => toggleGraphPaper('dots') },
			{ id: 'view_lines', label: 'Toggle Lines', icon: 'ph:grid-four', perform: () => toggleGraphPaper('lines') },
			{ id: 'view_axes', label: 'Toggle Axes', icon: AXES_ICON, perform: toggleAxes },
			{ id: 'view_solid', label: 'Set Solid', icon: 'ph:paint-bucket', perform: setSolid },
		],
	},
	{
		id: 'window',
		order: 60,
		icon: 'ph:app-window',
		// Each is there or is not, which the mark beside it says, as closing one takes it away.
		children: WINDOWS.map(({ id, panel, label }) => ({
			id,
			label,
			icon: 'mdi:check',
			describe: () => ({ icon: panels.isClosed(panel) ? '' : 'mdi:check' }),
			perform: () => (panels.isClosed(panel) ? panels.reopen(panel) : panels.close(panel)),
		})),
	},
	{
		id: 'tool',
		order: 50,
		icon: 'ph:cursor-fill',
		children: TOOLS.map(item => ({
			id: `tool_${item.name}`,
			// Said to be a tool, where it is listed among what is done and what is added: Ellipse Tool.
			label: `${item.label} Tool`,
			icon: item.icon,
			// Letting go of whatever else is being done is going back to selecting.
			...('key' in item ? { bind: item.name === 'select' ? [item.key, 'esc'] : item.key } : {}),
			perform() {
				tool.value = item.name
			},
		})),
	},
])
actions.register(registered)

// Each is a value of the language as well: an `IO`, or a function that comes to one, under `action`.
{
	const leaves = (options: readonly ActionOptions[]): ActionItemOptions[] =>
		options.flatMap(option => ('children' in option ? leaves(option.children) : [option]))
	const byId = new Map(leaves(registered).map(item => [item.id, item]))
	/** A value as the row it is of, which is what an action is given: found by being the very value that row comes to. */
	const rowOf = (value: unknown): Selected | undefined => rowsToChoose.value.find(row => row.value === value)
	/** What is typed in or picked from a few, rather than pointed at, is given as it is, and says what it is. */
	const isTyped = (type: unknown): boolean => type === numberType || type === textType || type === toastIconType
	const values = actionValues(
		[...byId.values()].map(({ id, label, icon, params }) => ({ id, label: label ?? id, ...(typeof icon === 'string' ? { icon } : {}), ...(params ? { params: params.map(({ name, many, optional, type }) => ({ name, ...(many ? { many } : {}), ...(optional ? { optional } : {}), ...(isTyped(type) ? { type: type as TypeValue } : {}) })) } : {}) })),
		(id, args) => {
			const item = byId.get(id)
			if (item === undefined) return
			if (!item.params || item.params.length === 0) return void actions.perform(id)
			const given = item.params.map(({ many, type }, i) => {
				const arg = args[i]
				if (isTyped(type)) return (type as TypeValue).fits(arg) ? arg : undefined
				// Any number of them is a vector of them, unless it is itself what a row comes to.
				if (many) return (Array.isArray(arg) && rowOf(arg) === undefined ? arg : [arg]).map(rowOf)
				return rowOf(arg)
			})
			// Each has to be what a row is, for the action to know which it is to do something with: one
			// that can go unsaid is left out by being nothing.
			if (given.some((each, i) => (each === undefined && !item.params![i]!.optional) || (Array.isArray(each) && each.some(row => row === undefined)))) {
				toasts.show({ icon: 'mdi:play', tone: 'warning', message: `${item.label ?? id}: what it is given is not a row of this sketch.` })
				return
			}
			item.perform(...given)
		}
	)
	actionFrames.forEach(frame => frame.set(values))
}

// An action whose form is pulled away to float is kept in the program from then on: a call of
// it, with what had been filled in, on the canvas as a card where the form was let go. It is done
// from there as often as it is wanted, and what it is given is changed as anything written is.
/** The rows that have just fired, or been done, which light up for a moment where they are shown. */
const firing = ref<readonly string[]>([])
const FLASH_MS = 400
const flashTimers = new Map<string, number>()
function flash(row: string): void {
	window.clearTimeout(flashTimers.get(row))
	// Taken away first, so that firing again while it still shows lights it up again.
	firing.value = firing.value.filter(other => other !== row)
	requestAnimationFrame(() => {
		firing.value = [...firing.value, row]
		flashTimers.set(row, window.setTimeout(() => (firing.value = firing.value.filter(other => other !== row)), FLASH_MS))
	})
}

// What the program says is fired by something, with `^{on: ...}`, is done each time that fires:
// an `IO` as it is, and an action that still needs something as it is from its card, with what is
// selected or by asking. What is listened to follows the program as it changes.
{
	let running = new Map<string, () => void>()
	let watched = new Map<string, () => void>()
	watch(
		() => [document.root.value, document.env.value] as const,
		([root, env]) => {
			const triggers = triggersOf(root, env)
			running = listening(running, triggers, ({ row, io, asks }) => {
				flash(row)
				if (io !== null) io.run()
				else if (asks !== null) void actions.perform(asks)
			})
			// What the program says fires an action takes the place of the key the application gives it,
			// and a key the program uses is its own, whatever the application has it do.
			const binds = triggers.flatMap(({ row }) => {
				const said = triggerSaid(root, env, row)
				return said?.kind === 'bind' ? [said.bind] : []
			})
			takenBinds.value = new Set(binds.map(sameBind))
			actions.takeBinds(
				triggers.flatMap(({ io, asks }) => asks ?? actionIdOf(io) ?? []),
				binds
			)
			// An emitter on the canvas shows each time it fires, whatever goes by it.
			const shown = cardsOf(root, env).flatMap(card =>
				isEmitter(card.value) ? [{ row: card.row, emitter: card.value, written: card.bind ?? card.value.description }] : []
			)
			watched = watching(watched, shown, flash)
		},
		{ immediate: true }
	)
	onScopeDispose(() => {
		running = listening(running, [], () => {})
		watched = watching(watched, [], () => {})
	})
}

/**
 * What is inspected, as something to do, if it is that: an `IO`, which is done as it is, or an
 * action that still needs something, which asks for it first unless what is selected is all of it.
 */
const toRun = computed((): { label: string; now: boolean; run(): void } | null => {
	const row = inspected.value
	if (row === null) return null
	const value = valueOfRow(document.root.value, document.env.value, row)
	if (isIO(value)) return { label: value.description, now: true, run: () => void value.run() }
	const asks = actionAsked(value)
	if (asks === null) return null
	const item = actions.allActions[asks]
	return {
		label: item === undefined ? asks : actions.labelOf(item),
		now: actionRunsNow(asks),
		run: () => void actions.perform(asks),
	}
})

/**
 * What a row that is something to do is, for the inspector to say above it: the action by what the
 * application calls it, with its icon, and what it still needs before it can be done.
 */
function aboutToRun(row: string): { label: string; doc: string | null; icon: string | null } | null {
	const value = valueOfRow(document.root.value, document.env.value, row)
	if (isIO(value)) {
		return { label: value.description, doc: 'Something the application does, when it is run.', icon: actionIcon(value) ?? 'mdi:play-outline' }
	}
	const asks = actionAsked(value)
	if (asks === null) return null
	const item = actions.allActions[asks]
	const needs = (item?.params ?? []).filter(({ optional }) => !optional).map(({ name }) => name)
	return {
		label: item?.label ?? asks,
		doc:
			needs.length === 0
				? 'Something the application does, when it is run.'
				: `Something the application does, when it is run. It needs ${needs.join(', ')}: what is selected, if that is all of it, or else it asks.`,
		icon: actionIcon(value) ?? 'mdi:play-outline',
	}
}

/** Whether the action `id` would be done at once: what is selected is all that it still needs. */
const actionRunsNow = (id: string): boolean => {
	const item = actions.allActions[id]
	return item !== undefined && actions.filled(item).missing.length === 0
}

actions.takeFloatingForm((form, [x, y]) => {
	const root = programOf(document.root.value)
	const canvas = $canvas.value
	const { id, params } = form.action
	if (root === null || !canvas || params === undefined) return false
	// What is selected goes where it fits, as it does when the action is done: what was given in the form, over it.
	const selection = actions.filled(form.action).args
	const args = params.map((_, i) => form.holes.find(hole => hole.index === i)?.value ?? form.args[i] ?? selection[i])
	const [root0, env] = [document.root.value, document.env.value]
	const refer = (row: string): AST | null => {
		const text = writtenReference(root0, env, row)
		return text === null ? null : parse(text)
	}
	const call = actionCall(id, params, args, refer)
	const added = call === null ? null : withActionAdded(root, document.env.value, call, nameOfAction(id), canvas.placeAt(x, y))
	if (added === null) return false
	setProgram(added.ast, [added.row])
	return true
})


/** A click on a row, with what the keys held mean, as they do on a canvas and in a list. */
const $inspector = useTemplateRef<InstanceType<typeof AstEditor>>('$inspector')
/** The value being chosen for, by pointing at a shape on the canvas or in the tree. */
const pickingFor = ref<string | null>(null)
/** Where the list of what can be chosen is, if it is up. */
const pickListAt = ref<readonly [number, number] | null>(null)
const PICK_LIST_WIDTH = 280
/** What is drawn as itself, and so can be chosen by pointing at it, where one is asked for. */
const POINTED_AT: readonly TypeValue[] = [pathType, lineType, rayType, rectType, pointCloudType]
const isPointedAt = (expected: TypeValue | null | undefined): expected is TypeValue => {
	if (expected == null) return false
	// What may be any of several things is pointed at if any of them is, as what a hull goes around is.
	const { shape } = unwrapLazy(expected)
	if (shape.kind === 'union') return shape.members.some(isPointedAt)
	return POINTED_AT.some(
		type => type === expected || (type.typeName === expected.typeName && typeFits(type, expected) && typeFits(expected, type))
	)
}
/** What is asked for at the row `path`, if it is a parameter. */
const expectedAt = (path: string): TypeValue | null =>
	reach(document.root.value, document.env.value, path)?.chain.at(-1)?.expected ?? null
/**
 * Whether the row `row` can be what is at `source`: what it is, or what it is made from, as
 * a style is of a path, is of the type asked for there.
 */
function canPick(source: string, row: string): boolean {
	const expected = expectedAt(source)
	const value = selectedRow(row)?.value
	if (expected === null || value === undefined) return false
	if (!expected.fits(value) && !(isStyled(value) && expected.fits(value.path))) return false
	return $inspector.value?.canLink(source, row) ?? false
}
/**
 * A number, or a place as two numbers: what a part of something pointed at can be, as a corner of it
 * or one of its numbers is, chosen from what it offers.
 */
const isNumbers = (expected: TypeValue | null | undefined): boolean => {
	if (expected == null || expected.typeName === '_') return false
	if (expected.typeName === 'number') return true
	const { shape } = unwrapLazy(expected)
	return shape.kind === 'tuple' && expected.fits([0, 0]) && !expected.fits(0)
}
/** Where something pointed at is not what is asked for, what it has in it that is, to choose from. */
const offerMenu = ref<{ readonly at: readonly [number, number]; readonly items: MenuItem[] } | null>(null)
function offer(source: string, row: string, at: readonly [number, number]): boolean {
	const expected = expectedAt(source)
	if (expected === null) return false
	return offerAll(offersOf(document.root.value, document.env.value, source, row, expected), at)
}
/** What is worked out from the program is told by the color an expression is shown in. */
const EXPRESSION_COLOR = 'var(--tq-color-info)'
function offerAll(offers: readonly Offer[], at: readonly [number, number]): boolean {
	const asItems = (offers: readonly Offer[]): MenuItem[] =>
		offers.map(({ label, icon, detail, expression, written, children }) => {
			const shown = {
				label,
				...(icon === undefined ? {} : { icon }),
				...(detail === undefined ? {} : { detail }),
				...(expression ? { color: EXPRESSION_COLOR } : {}),
			}
			return children !== undefined
				? { ...shown, children: asItems(children) }
				: {
						...shown,
						perform() {
							if (isProgram(written)) setProgram(written)
							pickingFor.value = null
							pickListAt.value = null
						},
					}
		})
	if (!hasOffer(offers)) return false
	// Once what pointed at it has been let go, as that would otherwise be a press outside of it.
	const open = () => setTimeout(() => (offerMenu.value = { at, items: asItems(offers) }), OFFER_AFTER_MS)
	if (pointerHeld) window.addEventListener('pointerup', open, { once: true })
	else open()
	return true
}
/** How long after the pointer is let go what is offered comes up, for the click that ends it to be over. */
const OFFER_AFTER_MS = 50
/** Whether the pointer is being held down, anywhere. */
let pointerHeld = false
useEventListener(window, 'pointerdown', () => (pointerHeld = true), { capture: true })
useEventListener(window, 'pointerup', () => (pointerHeld = false), { capture: true })
/** What is snapped to on the canvas, while a row that takes a place is pulled from, to refer to when let go. */
let pickedSnap: SnapPoint | null = null
/** What is said to be under the pointer, while that is what it is over. */
const PICKED_SNAP = '\0snap'
/** A place in the inspector, while a number is pulled over it, to choose one of its numbers from. */
let pickedPlace: string | null = null
const PICKED_PLACE = '\0place'
/** Whether what is asked for is a place, as two numbers are. */
const isPlaceAsked = (expected: TypeValue | null): boolean => isNumbers(expected) && expected!.typeName !== 'number'
/** Whether what is asked for is one number, which either number of a place can be. */
const isNumberAsked = (expected: TypeValue | null): expected is TypeValue => isNumbers(expected) && expected!.typeName === 'number'
/** The part of the program shown in a list at a place on the screen, if it is one. */
const listedSlotAt = ([x, y]: readonly [number, number]): string | null =>
	window.document.elementFromPoint(x, y)?.closest('[data-row-path]')?.getAttribute('data-row-path') ?? null
/** Whether what is asked for is a line, as it is to reflect across. */
const isLineAsked = (expected: TypeValue): boolean =>
	expected === lineType || (expected.typeName === lineType.typeName && typeFits(lineType, expected) && typeFits(expected, lineType))
const valuePicker = {
	wants: (expected: TypeValue | null) => isPointedAt(expected) || isNumbers(expected),
	isFor: (path: string) => pickingFor.value === path,
	toggle(path: string, from: Element) {
		const isOff = pickingFor.value === path
		pickingFor.value = isOff ? null : path
		const { left, top } = from.getBoundingClientRect()
		pickListAt.value = isOff ? null : [left - PICK_LIST_WIDTH - 8, top]
	},
	// What is under the pointer, in a list of rows or drawn, that it could be, which is drawn as hovered.
	over(path: string, at: readonly [number, number] | null): string | null {
		// A place goes onto a place on what is drawn, as it would be dragged there, which is marked,
		// and a line onto a line, as the axes are, which are not drawn as anything to point at.
		const expected = expectedAt(path)
		const lineAsked = expected !== null && isLineAsked(expected)
		// A number goes onto a place, listed or drawn, for which of its numbers to be chosen when let go.
		const numberAsked = isNumberAsked(expected)
		if (numberAsked && at !== null) {
			const place = listedSlotAt(at)
			if (place !== null && numbersAt(document.root.value, document.env.value, path, place, expected).length > 0) {
				pickedPlace = place
				$canvas.value?.snapForPick(path, null)
				$canvas.value?.hover(null)
				return PICKED_PLACE
			}
		}
		if (isPlaceAsked(expected) || lineAsked || numberAsked) {
			let snap = $canvas.value?.snapForPick(path, at, lineAsked, numberAsked) ?? null
			if (snap !== null && numberAsked && numbersOfSnap(document.root.value, document.env.value, path, snap, expected).length === 0) {
				snap = $canvas.value?.snapForPick(path, null) ?? null
			}
			// Let go of, it is still what it was over, until it is picked.
			if (at !== null) pickedSnap = snap
			if (snap !== null) {
				$canvas.value?.hover(null)
				return PICKED_SNAP
			}
		}
		// What is not itself what is asked for may have something in it that is, to choose from when let go.
		const row = at === null ? null : (rowOnScreenAt(at[0], at[1])?.row ?? null)
		$canvas.value?.hover(row)
		return row
	},
	pick(path: string, row: string): boolean {
		const expected = expectedAt(path)
		const { root, env } = { root: document.root.value, env: document.env.value }
		if (row === PICKED_PLACE) {
			const place = pickedPlace
			pickedPlace = null
			return place !== null && isNumberAsked(expected) && pointerAt !== null && offerAll(numbersAt(root, env, path, place, expected), pointerAt)
		}
		if (row === PICKED_SNAP) {
			const snap = pickedSnap
			pickedSnap = null
			if (snap !== null && isNumberAsked(expected)) {
				return pointerAt !== null && offerAll(numbersOfSnap(root, env, path, snap, expected), pointerAt)
			}
			const next = snap === null ? null : referredOnto(root, env, path, snap)
			if (!(isProgram(next))) return false
			setProgram(next)
			return true
		}
		if (canPick(path, row)) return $inspector.value?.link(path, row) ?? false
		return pointerAt !== null && offer(path, row, pointerAt)
	},
}
/** A row pressed in the inspector, while choosing, is what is chosen, rather than selected. */
function pickRowInInspector(row: string): boolean {
	if (pickingFor.value === null) return true
	if (row !== pickingFor.value) picked(row)
	return false
}
/** What there is to choose from by name, which it can refer to. */
const pickItems = computed<readonly QuickAddItem[]>(() => {
	const source = pickingFor.value
	if (source === null || pickListAt.value === null) return []
	return sceneOf(document.root.value, document.env.value)
		.filter(({ row }) => canPick(source, row))
		.map(({ row, draw, value }) => ({
			id: row,
			name: '',
			label: nameOfRow(row) ?? row,
			group: 'Shapes',
			icon:
				draw === 'line'
					? STRAIGHT_LINE_ICON
					: draw === 'ray'
						? RAY_ICON
						: isOutlined(draw)
							? (iconOfPath(new PathValue(value as Path)) ?? 'ph:path')
							: 'mdi:crop-free',
			perform: () => picked(row),
		}))
})

/** A row of the project pulled onto what takes one, which is the same as choosing it. */
let dragged: { row: string; x: number; y: number } | null = null
let dropOn: Element | null = null
function setDropOn(target: Element | null): void {
	dropOn?.removeAttribute('data-drop-here')
	dropOn = target
	dropOn?.setAttribute('data-drop-here', '')
}
useEventListener(
	window,
	'pointerdown',
	(event: PointerEvent) => {
		const target = event.target as Element | null
		const item = target?.closest?.('[data-panel="glisp.canvas.project"] .TqParameterTreeItem')
		// What is drawn is pulled from the canvas as much as its row is from the list.
		const row =
			item?.querySelector('.row-path')?.getAttribute('data-path') ??
			(target?.closest?.('.CanvasView') ? $canvas.value?.rowAtPoint(event.clientX, event.clientY) : null)
		dragged = row == null ? null : { row, x: event.clientX, y: event.clientY }
	},
	{ capture: true }
)
useEventListener(window, 'pointermove', (event: PointerEvent) => {
	if (dragged === null) return
	if (Math.hypot(event.clientX - dragged.x, event.clientY - dragged.y) < 4) return
	setDropOn(window.document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-takes-drop]') ?? null)
})
useEventListener(
	window,
	'pointerup',
	(event: PointerEvent) => {
		const source = dropOn?.getAttribute('data-takes-drop')
		if (source != null && dragged !== null && canPick(source, dragged.row)) {
			// It was only ever being brought here, as the canvas it was dragged from can tell by this.
			event.preventDefault()
			// Once the canvas has gone back to how it was before the drag, which would undo this with it.
			const row = dragged.row
			setTimeout(() => $inspector.value?.link(source, row))
		}
		setDropOn(null)
		dragged = null
	},
	{ capture: true }
)
/** It goes on being asked, if that is what it cannot refer to, as what it is in cannot be. */
function picked(row: string): void {
	const source = pickingFor.value
	if (source === null) return
	if (canPick(source, row) && $inspector.value?.link(source, row)) {
		pickingFor.value = null
		pickListAt.value = null
		return
	}
	// What is not what is asked for offers what it has in it that is, where it was pointed at.
	if (pointerAt !== null) offer(source, row, pointerAt)
}
watch(selected, () => {
	pickingFor.value = null
	pickListAt.value = null
})

/**
 * Takes how the row at `row` is drawn, as an eyedropper does: for what is selected, or with
 * nothing selected, for what is drawn from here on. What is selected has a copy of it, or with
 * `referring`, refers to it where it can, so that they go on being drawn alike.
 */
function takeStyleOf(row: string, referring: boolean): void {
	const env = document.env.value
	const root = document.root.value
	const paint = paintAt(root, env, row)
	if (paint === null) return
	const onto = paintable.value.filter(other => other !== row)
	if (onto.length === 0) {
		const next = withPaintTaken(toolDocument.root.value, toolDocument.env.value, paint)
		toolDocument.setRoot(next)
		return
	}
	const next = onto.reduce<AST>(
		(program, other) =>
			(referring ? withPaintReferred(program, env, other, row) : null) ?? withPaintCopied(program, env, other, paint),
		root
	)
	setProgram(programOf(next), selected.value)
}

/** What pointing at a row on the canvas is for: what is being asked for, or else the tool in hand. */
function pickedOnCanvas(row: string, referring: boolean): void {
	if (pickingFor.value !== null) picked(row)
	else if (tool.value === 'eyedropper') takeStyleOf(row, referring)
}
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.key === 'Escape') pickingFor.value = null
})

function pickInTree(row: string, event: MouseEvent): boolean {
	// A menu is about what is selected, or else about this.
	if (event.type === 'contextmenu') return true
	if (pickingFor.value !== null) {
		picked(row)
		return false
	}
	const how = event.metaKey || event.ctrlKey ? 'toggle' : event.shiftKey ? 'range' : 'only'
	const next = pickedRows(document.root.value, document.env.value, selected.value, row, how)
	selected.value = next
	if (next.includes(row)) return true
	const last = next.at(-1)
	if (last === undefined) $editor.value?.deselect()
	else $editor.value?.reveal(last)
	return false
}

// A row that is one of several stays one of several, as the tree only has the one.
function selectInTree(row: string | null): void {
	if (row === null) selected.value = []
	else if (!selected.value.includes(row)) selected.value = [row]
}
</script>

<template>
	<TqApp>
		<template #title>
			<TitleBar class="title-bar" name="Glisp Canvas" icon="favicon.svg" :style="titleBarStyle">
				<template #left>
					<FileTabs
						:tabs="files.tabs.value"
						:active="files.active.value"
						@select="files.switchTo"
						@close="files.close"
						@rename="files.rename"
						:canRename="files.canRename"
						@move="files.move"
						@add="files.add()"
					/>
				</template>
				<template #right>
					<InputNumber
						class="zoom"
						leftIcon="mdi:magnify"
						:modelValue="zoom"
						:display="asPercent"
						:min="MIN_ZOOM"
						:clampMax="false"
						:precision="0"
						suffix="%"
						:presets="zoomPresets"
						@update:modelValue="$canvas?.zoomTo($event)"
						@confirm="leaveZoomField"
					/>
				</template>
			</TitleBar>
		</template>
		<template #default>
			<div ref="$stage" class="stage">
				<div v-if="fileDrop !== null" class="file-drop" :class="fileDrop">
					<span class="file-drop-says">{{ fileDrop === 'canvas' ? 'Add to this drawing' : 'Open as a new file' }}</span>
				</div>
				<CanvasView
					ref="$canvas"
					class="canvas"
					@pick="pickedOnCanvas"
					:document="document"
					:selected="selected"
					:picking="pickingFor !== null || tool === 'eyedropper'"
					:origin="origin"
					:drawing="drawing"
					:byPoints="tool === 'points'"
					:actionRunsNow="actionRunsNow"
					:firing="firing"
					@askAction="id => void actions.perform(id)"
					:attributes="toolAttributes"
					:dimensions="dimensionsOn"
					:snapping="snappingOn"
					:snappingBeyond="snappingBeyond"
					:referring="referringOn"
					:rulers="rulers"
					:field="fieldShown"
					:addingAt="quickAddAt !== null && quickFillAt === null ? quickAddPlace : null"
					v-model:keptRow="keptRow"
					v-model:isolation="isolation"
					v-model:activeBoard="activeBoard"
					:canLinkCard="(row, path) => canPick(path, row)"
					@linkCard="(row, path) => $inspector?.link(path, row)"
					@select="selectOnCanvas"
					@menu="openCanvasMenu"
					@handleMenu="openHandleMenu"
					@attribute="(name, value) => toolDocument.setRoot(withAttribute(toolDocument.root.value, name, value))"
					@chosen="chooseParts"
				/>
				<IsolationBar v-if="crumbs.length > 0" :crumbs="crumbs" :style="{ top: `${isolationBarTop}px` }" @back="backOneLevel" @go="goToCrumb" />
				<WorkStatus />
				<div ref="$menuFrom" class="menu-from" :style="menuFrom ? { left: `${menuFrom[0]}px`, top: `${menuFrom[1]}px` } : undefined" />
				<QuickAdd
					v-if="pickListAt !== null && pickingFor !== null"
					:items="pickItems"
					:at="pickListAt"
					placeholder="Find a shape, or point at one"
					@close="pickListAt = null"
				/>
				<QuickAdd
					v-if="quickAddAt !== null"
					:items="quickAddItems"
					:at="quickAddAt"
					:typed="quickAddTyped"
					:placeholder="quickFillAt === null ? 'Add…' : fillingBlank || fillPlace?.said === false ? 'Fill…' : 'Replace or wrap…'"
					@close="quickAddAt = null"
				/>
				<Popover
					v-if="offerMenu !== null"
					:reference="null"
					:placement="offerMenu.at"
					:open="true"
					teleport=".TqViewport"
					@update:open="$event || (offerMenu = null)"
				>
					<Menu :items="offerMenu.items" @close="offerMenu = null" />
				</Popover>
				<Popover
					v-if="canvasMenu && canvasMenuItems.length > 0"
					:reference="null"
					:placement="canvasMenu"
					:open="true"
					teleport=".TqViewport"
					@update:open="$event || (canvasMenu = null)"
				>
					<Menu :items="canvasMenuItems" @close="canvasMenu = null" />
				</Popover>
				<FloatPanel
					v-model:open="projectOpen"
					:name="PROJECT_PANEL"
					:width="PROJECT_WIDTH"
					label="Project"
					icon="ph:tree-view"
				>
					<div class="tab-content">
						<AstEditor
							ref="$editor"
							@dragOut="dragRowOut"
							:document="document"
							compact
							layers
							:hostKey="isHostKey"
							:commandsFor="commandsFor"
							:iconOfValue="iconOfValue"
							:alsoSelected="about"
							:isolated="isolation"
							:shownWhole="SHOWN_WHOLE"
							:pickRow="pickInTree"
							:diveInto="diveIntoRow"
							:markOf="markOfRow"
							:faint="row => !isDrawnAt(document.root.value, document.env.value, row)"
							mainIcon="ph:infinity"
							:copyAs="copiedAsSvg"
							:pasteAs="bindingsOfSvg"
							@select="selectInTree"
							@code="showCode"
							@pasted="takePasted"
							@kept="sayKept"
						/>
					</div>
				</FloatPanel>
				<FloatPanel
					v-model:open="codeOpen"
					:name="CODE_PANEL"
					:width="PROJECT_WIDTH"
					:height="CODE_HEIGHT"
					:alert="codeHasProblem ? 'This cannot be read' : null"
					label="Code"
					icon="ph:code"
				>
					<div v-if="codeOpened" class="tab-content">
						<AstProgramCode
							ref="$code"
							:document="document"
							:selected="selectedTogether.length > 1 ? selectedTogether : selected"
							@problem="codeHasProblem = $event"
							@select="selectFromCode"
						/>
					</div>
				</FloatPanel>
				<FloatPanel
					v-model:open="inspectorOpen"
					:name="INSPECTOR_PANEL"
					:width="320"
					data-selects-rows
					label="Inspector"
					icon="ph:sliders-horizontal"
				>
					<template #header>
						<button
							v-if="inspection?.outer && inspected === about[0]"
							v-tooltip="'What holds this'"
							class="outer"
							aria-label="What holds this"
							@click="selectOnCanvas([inspection!.outer!])"
						>
							<Icon icon="ph:arrow-up-left" />
						</button>
						<button
							v-if="inspectedIsBlock"
							v-tooltip="'Open in Node Editor'"
							class="outer"
							aria-label="Open in Node Editor"
							@click="openNodes(inspected!)"
						>
							<Icon icon="ph:graph" />
						</button>
						<span class="panel-title">
							<Icon class="panel-icon" icon="ph:sliders-horizontal" />
							<template v-if="inspection">
								<RowName
									:key="about[0]"
									:row="about[0]!"
									:label="selectedName ?? ''"
									:source="nameOfRow(about[0]!)"
									:can="(row, name) => renamed(row, name) !== null"
									@rename="renameRow"
								/>
							</template>
							<template v-else-if="about.length > 1">
								<span class="name">{{ about.length }} selected</span>
							</template>
							<span v-else class="name">Inspector</span>
						</span>
					</template>
					<AstMultiInspector
						v-if="inspectedRows.length > 1"
						:document="document"
						:rows="inspectedRows"
						:iconOfFunction="iconOfFunction"
						:picked="chosenParts"
					>
						<PaintControls v-if="paintable.length > 0" :document="document" :rows="paintable" @extractOut="extractedOntoCanvas" />
					</AstMultiInspector>
					<AstEditor
						v-else
						:document="document"
						:inspect="inspected"
						:openBlock="openNodes"
						ref="$inspector"
						@dragOut="dragRowOut"
						:valuePicker="valuePicker"
						:alsoSelected="pickedOut.length > 0 ? pickedOut : chosenParts"
						:iconOfValue="iconOfValue"
						:fillBlank="fillBlank"
						:moreCommandsFor="blockCommandsFor"
						:pickRow="pickRowInInspector"
						:diveInto="diveIntoRow"
						@select="pickInInspector"
						@selectTogether="selectedTogether = $event"
						@kept="sayKept"
						:copyAs="copiedAsSvg"
						:pasteAs="bindingsOfSvg"
						:iconOfFunction="iconOfFunction"
						:aboutOf="aboutToRun"
					>
						<p v-if="selected.length === 0" class="nothing-selected">Nothing selected</p>
						<!-- Something to do is done from here as well, whatever else there is to see of it. -->
						<div v-if="toRun !== null" class="run-row">
							<InputButton
								:icon="toRun.now ? 'mdi:play' : 'mdi:play-outline'"
								:label="toRun.now ? 'Run' : 'Run…'"
								:tooltip="toRun.now ? toRun.label : `${toRun.label}: asks for what it needs first`"
								@click="toRun.run()"
							/>
						</div>
						<PaintControls v-if="paintable.length > 0" :document="document" :rows="paintable" @extractOut="extractedOntoCanvas" />
					</AstEditor>
				</FloatPanel>
				<FloatPanel
					v-model:open="nodesOpen"
					:name="NODES_PANEL"
					:width="NODES_WIDTH"
					:height="NODES_HEIGHT"
					label="Node Editor"
					icon="ph:graph"
					:menu="[{ label: 'Fit All', icon: 'mdi:fit-to-screen-outline', perform: () => $nodes?.fit(true) }]"
				>
					<template #header>
						<span class="panel-title">
							<Icon class="panel-icon" icon="ph:graph" />
							<span class="name">{{ graph === null ? 'Node Editor' : (graphName ?? 'Block') }}</span>
						</span>
					</template>
					<div class="tab-content">
						<NodeGraph
							v-if="graph !== null"
							ref="$nodes"
							:key="graphPath ?? ''"
							:graph="graph"
							:selected="graphSelected"
							:iconOf="iconOfNode"
							:tipOf="type => typeTip(type, document.env.value)"
							:adding="graphAdd !== null"
							@select="selectNodes"
							@move="places => editGraph(block => withNodesAt(block, places))"
							@copy="copyNodesTo"
							@wire="wireNodes"
							@remove="removeNodes"
							@add="(at, screen, onto, wire) => (graphAdd = { at, screen, onto, wire })"
							@menu="openNodeMenu"
							@rename="renameNode"
							@grow="key => editGraph((block, env) => grown(block, env, key))"
							@set="(key, input, value) => editGraph((block, env) => withValue(block, env, key, input, value))"
						/>
						<p v-else class="nothing-selected">
							No block is open. Select one and choose Open in Node Editor, or put something in a block.
						</p>
					</div>
				</FloatPanel>
				<QuickAdd
					v-if="graphAdd !== null"
					:items="graphAddItems"
					:at="graphAdd.screen"
					placeholder="Add a node…"
					@close="graphAdd = null"
				/>
				<ToolPanel
					v-model:open="toolPanelOpen"
					:document="toolDocument"
					:tool="tool"
					:label="tool === 'select' || tool === 'points' ? 'Tool Options' : toolInHand.label"
					:icon="toolInHand.icon"
					:paintOfSelected="paintOfSelected"
					:painted="painted"
				/>
				<div
					v-if="panelJoining"
					class="panel-joining"
					:class="[panelJoining.kind, { across: panelJoining.kind !== 'tab' && panelJoining.width === 0 }]"
					:style="{
						left: `${panelJoining.left}px`,
						top: `${panelJoining.top}px`,
						width: panelJoining.width === 0 ? undefined : `${panelJoining.width}px`,
						height: panelJoining.height === 0 ? undefined : `${panelJoining.height}px`,
					}"
				/>
				<ToolBar
					:tools="toolsOnBar"
					:active="tool"
					:arrangement="toolArrangement"
					@select="tool = $event as typeof tool"
					@toggle="name => TOGGLES.forEach(toggle => toggle.name === name && (toggle.on.value = !toggle.on.value))"
					@update:arrangement="toolsKept = $event"
				/>
			</div>
		</template>
	</TqApp>
</template>

<style scoped>
/* Over all of it, and in the way of nothing, as what is under it is what says where it goes. */
.file-drop {
	position: fixed;
	inset: 0;
	z-index: 1000;
	display: flex;
	align-items: flex-end;
	justify-content: center;
	padding-bottom: 96px;
	pointer-events: none;
	box-shadow: inset 0 0 0 3px var(--tq-color-accent);
}
.file-drop.window {
	background: color-mix(in srgb, var(--tq-color-accent) 12%, transparent);
}
.file-drop-says {
	padding: 6px 12px;
	border-radius: var(--tq-radius-input);
	background: var(--tq-color-accent);
	color: var(--tq-color-on-accent);
}
/* The tabs go from the name of the app up to the zoom, so there is no middle to keep clear. */
.title-bar.title-bar {
	grid-template-columns: minmax(0, 1fr) 0 min-content;
}
.title-bar.title-bar :deep(.left) {
	min-width: 0;
}
.zoom {
	width: 6em;
}

.stage {
	position: relative;
	height: 100%;
}
/* The canvas goes on up under the title bar, and only the canvas: panels stay below it. */
.stage .canvas {
	position: absolute;
	top: calc(-1 * var(--titlebar-area-height));
	height: calc(100% + var(--titlebar-area-height));
}
/* Where a panel being held would join others: a line along which, or the header it would be a tab of. */
.panel-joining {
	position: absolute;
	z-index: 50;
	background: var(--tq-color-accent);
	pointer-events: none;
}
.panel-joining:is(.stack, .beside) {
	height: 3px;
	margin-top: -1px;
}
/* A line that goes up and down. */
.panel-joining:is(.stack, .beside).across {
	width: 3px;
	margin-top: 0;
	margin-left: -1px;
}
.panel-joining.tab {
	opacity: 0.3;
}
.panel-title {
	display: flex;
	gap: var(--tq-gap-related);
	align-items: center;
	height: 24px;
	padding-inline: 6px;
}
.panel-title {
	flex: 1;
	min-width: 0;
	white-space: nowrap;
}
.panel-icon {
	flex: none;
}
.panel-title .name {
	overflow: hidden;
	text-overflow: ellipsis;
	font-weight: 600;
}
.outer {
	display: grid;
	flex: none;
	place-items: center;
	width: 24px;
	height: 24px;
	border: none;
	border-radius: var(--tq-radius-input);
	background: none;
	color: var(--tq-color-text-mute);
	cursor: pointer;
}
.outer:hover {
	background: var(--tq-color-input-hover);
	color: var(--tq-color-text);
}
.tab-content {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-height: 0;
}
.tab-content > :deep(*) {
	flex: 1 1 auto;
	min-height: 0;
}
.tools-divider {
	align-self: center;
	width: 1px;
	height: 20px;
	margin-inline: 4px;
	background: var(--tq-color-border);
}
.pane {
	box-sizing: border-box;
	height: 100%;
	padding: var(--tq-pane-padding);
}
.menu-from {
	position: fixed;
	width: 1px;
	height: 1px;
	pointer-events: none;
}

/* What is inspected is something to do: the button that does it, under what it is given. */
.run-row {
	display: flex;
	justify-content: flex-end;
	/* In line with the fields above it, which go to the edge of what holds them. */
	padding-block: var(--tq-gap-control, 9px);
}
.nothing-selected {
	padding-block: 12px;
	color: var(--tq-color-text-mute);
	text-align: center;
}
</style>
