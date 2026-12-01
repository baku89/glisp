/**
 * What else each thing to do is known as, which it is found by when searched for: the ellipse
 * tool is how a circle is drawn, and a rectangle is a square as well. Nothing is called by one of
 * these: they only find it.
 */

import type { ActionOptions } from 'tweeq/stores/actions'

export const ACTION_ALIASES: Readonly<Record<string, readonly string[]>> = {
	preferences: ['settings', 'options', 'config', 'theme', 'appearance'],
	toast: ['notify', 'notification', 'message', 'alert', 'warning', 'info'],

	file_new: ['create', 'blank', 'document'],
	file_new_sketch: ['create', 'blank', 'document', 'canvas'],
	file_open: ['load', 'import', 'browse'],
	file_save: ['write', 'store', 'keep'],
	file_save_as: ['save copy', 'export', 'rename', 'duplicate file'],
	fonts_installed: ['typeface', 'system fonts', 'local fonts'],
	file_export_svg: ['save svg', 'download', 'output', 'render', 'vector'],

	edit_format_code: ['prettify', 'tidy', 'indent', 'beautify', 'reformat'],
	edit_undo: ['back', 'revert', 'step back'],
	edit_redo: ['forward', 'again', 'step forward'],
	edit_cut: ['remove', 'move', 'clipboard'],
	edit_copy: ['clipboard', 'yank', 'duplicate'],
	edit_copy_value: ['clipboard', 'evaluated', 'result', 'literal'],
	edit_paste: ['clipboard', 'insert', 'place'],
	edit_paste_front: ['clipboard', 'paste in place', 'same place', 'above'],
	edit_paste_back: ['clipboard', 'paste in place', 'same place', 'below', 'behind'],
	edit_duplicate: ['copy', 'clone', 'repeat', 'twin'],
	edit_select_all: ['everything', 'whole'],

	object_front: ['top', 'above', 'raise', 'order', 'arrange', 'z-index'],
	object_forward: ['up', 'above', 'raise', 'order', 'arrange', 'z-index'],
	object_backward: ['down', 'below', 'lower', 'order', 'arrange', 'z-index'],
	object_back: ['bottom', 'below', 'lower', 'order', 'arrange', 'z-index'],
	object_isolate: ['enter', 'dive', 'focus', 'edit inside', 'solo'],
	object_exit_isolation: ['leave', 'back out', 'up a level', 'escape'],
	object_swap_paint: ['exchange', 'flip colors', 'reverse colors'],
	object_switch_paint_front: ['toggle', 'active color', 'focus fill', 'focus stroke'],
	object_expand_text: ['convert to paths', 'create outlines', 'vectorize', 'flatten text'],
	object_flip_relation: ['reverse', 'swap', 'invert', 'direction'],
	object_onto_artboard: ['move', 'frame', 'page', 'put in'],
	object_move_to_artboard: ['frame', 'page', 'send to', 'reparent'],
	object_off_artboard: ['remove from', 'frame', 'page', 'out'],
	object_group: ['combine', 'collect', 'bundle', 'together'],
	object_ungroup: ['split', 'separate', 'break apart', 'release'],
	object_generalize: ['extract function', 'abstract', 'component', 'symbol', 'reuse', 'lambda'],
	object_partially_apply: ['curry', 'bind arguments', 'preset', 'fix arguments'],
	object_put_on_canvas: ['card', 'pin', 'show value', 'place'],
	object_take_off_canvas: ['card', 'unpin', 'hide value', 'remove'],
	object_open_nodes: ['graph', 'node view', 'wires', 'let', 'scope', 'block'],
	object_put_in_block: ['let', 'nodes', 'scope', 'wrap', 'graph'],
	object_put_in_pipe: ['|>', 'steps', 'chain', 'wrap', 'thread'],

	view_fit: ['zoom to fit', 'show all', 'everything', 'reset view', 'frame all'],
	view_fit_selection: ['zoom to selection', 'focus', 'frame selected', 'center'],
	view_actual: ['100%', 'one to one', 'reset zoom', 'original size'],
	view_zoom_to: ['scale', 'percent', 'magnify'],
	view_zoom_in: ['closer', 'magnify', 'bigger', 'enlarge'],
	view_zoom_out: ['further', 'smaller', 'shrink'],
	view_dimensions: ['measurements', 'sizes', 'lengths', 'annotations'],
	view_rulers: ['scale', 'measure', 'units', 'guides'],
	view_snapping: ['magnet', 'align', 'stick', 'snap'],
	view_referring: ['links', 'relations', 'constraints', 'connections'],
	view_snapping_beyond: ['extend', 'extensions', 'continue lines', 'snap'],
	view_dots: ['grid', 'graph paper', 'background', 'points'],
	view_lines: ['grid', 'graph paper', 'background', 'squares'],
	view_axes: ['origin', 'x and y', 'cross', 'coordinates'],
	view_solid: ['background color', 'canvas color', 'fill canvas', 'backdrop'],

	window_project: ['layers', 'tree', 'outline', 'rows', 'panel'],
	window_code: ['source', 'editor', 'text', 'program', 'panel'],
	window_inspector: ['properties', 'parameters', 'attributes', 'details', 'panel'],
	window_tool: ['tool settings', 'brush', 'style', 'paint', 'panel'],
	window_nodes: ['graph', 'node view', 'wires', 'let', 'panel'],
	window_tools: ['toolbar', 'toolbox', 'palette', 'bar'],

	tool_select: ['arrow', 'pointer', 'move', 'pick', 'cursor', 'black arrow'],
	tool_points: ['direct select', 'anchors', 'vertices', 'nodes', 'white arrow', 'handles'],
	tool_eyedropper: ['color picker', 'sample', 'pick style', 'dropper', 'copy style'],
	tool_pen: ['bezier', 'path', 'curve', 'anchors', 'vector'],
	tool_pencil: ['freehand', 'draw', 'sketch', 'brush', 'stroke'],
	tool_text: ['type', 'font', 'letters', 'words', 'label', 'write'],
	tool_artboard: ['frame', 'page', 'canvas', 'board', 'slide'],
	tool_guide: ['point', 'line', 'construction', 'helper', 'reference'],
	tool_rect: ['square', 'box', 'rectangle'],
	tool_ellipse: ['circle', 'oval', 'round', 'disc'],
	tool_ngon: ['triangle', 'pentagon', 'hexagon', 'octagon', 'regular polygon', 'sides'],
	tool_star: ['burst', 'spikes', 'points', 'asterisk'],
	tool_roundRect: ['rounded square', 'round corners', 'pill', 'box'],
	tool_grid: ['table', 'cells', 'rows and columns', 'lattice', 'mesh'],
	tool_superellipse: ['squircle', 'lame curve', 'rounded square'],
	tool_capsule: ['pill', 'stadium', 'rounded line', 'lozenge'],
	tool_fan: ['sector', 'wedge', 'pie', 'arc', 'donut', 'ring'],
	tool_spiral: ['coil', 'swirl', 'helix', 'archimedean'],
	tool_clothoid: ['euler spiral', 'cornu', 'transition curve'],
	tool_spray: ['airbrush', 'scatter', 'dots', 'particles', 'splatter'],
	tool_arcStrip: ['wave', 'scallop', 'arcs', 'ribbon'],
	tool_triangleStrip: ['zigzag', 'mesh', 'ribbon', 'triangles'],
	tool_radial: ['rays', 'burst', 'spokes', 'sunburst', 'lines'],
	tool_dubins: ['car path', 'turning radius', 'smooth route', 'arcs and lines'],
	tool_belt: ['rope', 'pulley', 'wrap around circles', 'tangent circles', 'string'],
}

/** `options`, each with what else it is known as, and so with what is in it. One that says its own keeps them too. */
export function withAliases(options: readonly ActionOptions[]): ActionOptions[] {
	return options.map(option => {
		if ('children' in option) return { ...option, children: withAliases(option.children) }
		const aliases = ACTION_ALIASES[option.id]
		if (aliases === undefined) return option
		return { ...option, keywords: [...(option.keywords ?? []), ...aliases] }
	})
}
