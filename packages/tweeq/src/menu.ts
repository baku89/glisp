import type { AST } from '@glisp/lang'
import type { MenuItem } from 'tweeq/Menu'

import type { Linker } from './selection'
import { actionsOf, parseSource, REWRITE_ICONS, rewritesOf, type Slot, type SlotAction, type SlotCommand } from './structure'

/** How a value's field goes into editing: `editValue` if it has a number to edit. */
export function editMenuItems(
	editValue: (() => void) | null,
	editExpression: () => void,
	/** Keys the app has for something else, which then do not do this. */
	hostKey?: (event: KeyboardEvent) => boolean
): MenuItem[] {
	const valueKey = hostKey?.(new KeyboardEvent('keydown', { key: 'v' })) ? {} : { bindIcon: ['V'] }
	return [
		...(editValue === null
			? []
			: [
					{
						label: 'Edit Value',
						icon: 'mdi:pound',
						...valueKey,
						perform: editValue,
					},
				]),
		{
			label: 'Edit Expression',
			icon: 'mdi:code-parentheses',
			bindIcon: ['='],
			perform: editExpression,
		},
		{ separator: true },
	]
}

/**
 * A slot's actions as a menu, in groups. `apply` gets the new parent. With `commands`, which
 * is what the app around has for it, those stand in for what `SLOT_COMMANDS` would offer.
 */
export function slotMenuItems(
	slot: Slot,
	apply: (parent: AST, action: SlotAction) => void,
	commands?: readonly MenuItem[],
	/** Does what is one of `SLOT_COMMANDS` to all that is selected along with the slot, if it is one of several. */
	together?: (command: SlotCommand) => boolean
): MenuItem[] {
	const items: MenuItem[] = []
	let group: SlotAction['group'] | null = null
	const actions = actionsOf(slot).filter(({ id }) => commands === undefined || id === undefined)
	// The other ways it can be written go after what changes it in place, worked out only when asked for.
	const rewrites: SlotAction[] = rewritesOf(slot.ast, slot.env).map(rewrite => ({
		label: `As ${rewrite.label}`,
		icon: REWRITE_ICONS[rewrite.way],
		group: 'rewrite',
		apply: () => slot.replace(rewrite.ast),
	}))
	const own = [...actions.filter(({ group }) => group === 'edit'), ...rewrites, ...actions.filter(({ group }) => group !== 'edit')]
	for (const action of own) {
		if (group !== null && group !== action.group) items.push({ separator: true })
		group = action.group
		items.push({
			label: action.label,
			icon: action.icon,
			...(action.keys === undefined ? {} : { bindIcon: [...action.keys] }),
			perform: () => {
				if (action.id !== undefined && together?.(action.id)) return
				if ('apply' in action) apply(action.apply(), action)
				else void navigator.clipboard.writeText(action.copy())
			},
		})
	}
	if (commands === undefined || commands.length === 0) return items
	return [...items, ...(items.length > 0 ? [{ separator: true as const }] : []), ...commands]
}

/**
 * Pasting here, and copying a reference to here. A reference is on the clipboard like
 * anything else, and pastes as one because of what it is, and not by being asked to.
 */
export function referenceMenuItems(
	linker: Linker,
	path: string,
	paste: (code: AST) => void,
	/** Whether it offers to be pulled onto what it is to be, where nothing else offers that. */
	withLink = true
): MenuItem[] {
	// What is done from here is done to all that is selected along with it, as one thing to undo.
	// Which those are is known now, as the menu is opened: choosing from it is a press elsewhere,
	// after which they are no longer selected.
	const paths = linker.together?.(path) ?? [path]
	const each = (act: (path: string) => void): void => {
		if (linker.batch) linker.batch(() => paths.forEach(act))
		else paths.forEach(act)
	}
	const pasteFromClipboard = async (): Promise<void> => {
		const text = await navigator.clipboard.readText()
		const copied = linker.pasted(text)
		if (copied !== null) return each(at => linker.link(at, copied))
		const code = parseSource(text)
		each(at => {
			if (linker.pasteInto(at, text)) return
			// What is only code goes where this menu is of, which is all it knows how to write to.
			if (at === path && code !== null) paste(code)
		})
	}
	const pull = linker.pull
	return [
		...(withLink && pull
			? [
					{
						label: 'Link',
						icon: 'mdi:link-variant',
						// Only its end is pulled, onto what this is to be.
						perform: () => {},
						drag: { icon: 'ph:spiral', start: (event: PointerEvent) => pull(path, event) },
					},
				]
			: []),
		{
			label: 'Paste',
			icon: 'mdi:clipboard-text-outline',
			bindIcon: ['⌘', 'V'],
			perform: () => void pasteFromClipboard(),
		},
		...(linker.canCopy(path)
			? [
					{
						label: 'Copy Reference',
						icon: 'mdi:link-variant',
						bindIcon: ['⌘', '⌥', 'C'],
						perform: () => void linker.copy(path),
					},
				]
			: []),
		...(linker.canExtract(path)
			? [
					{
						label: 'Extract Parameter',
						icon: 'mdi:variable',
						perform: () => each(at => linker.canExtract(at) && linker.extract(at)),
					},
				]
			: []),
		...(linker.canPromote(path)
			? [
					{
						label: 'Promote to Parameter',
						icon: 'mdi:arrow-up-bold-box-outline',
						perform: () => linker.promote(path),
					},
				]
			: []),
		...(linker.canAddParameter(path)
			? [
					{
						label: 'Add Parameter',
						icon: 'mdi:plus',
						perform: () => linker.addParameter(path),
					},
				]
			: []),
		...(linker.canRemoveParameter(path)
			? [
					{
						label: 'Delete Parameter',
						icon: 'mdi:trash-can-outline',
						perform: () => linker.removeParameter(path),
					},
				]
			: []),
	]
}

/** What can be done with an argument that is not given yet: only to give it one. */
export function missingMenuItems(linker: Linker, at: string, parameter: string): MenuItem[] {
	return [
		{
			label: 'Paste',
			icon: 'mdi:clipboard-text-outline',
			bindIcon: ['⌘', 'V'],
			perform: () =>
				void navigator.clipboard
					.readText()
					.then(text => linker.pasteMissing(at, parameter, text)),
		},
	]
}

/** `items`, with `more` among the copies, ahead of what deletes it, if anything does. */
export function withCopyItems(items: readonly MenuItem[], more: readonly MenuItem[]): MenuItem[] {
	const end = items.findIndex(item => 'label' in item && item.label === 'Delete')
	const at = end < 0 ? items.length : Math.max(0, end - 1)
	return [...items.slice(0, at), ...more, ...items.slice(at)]
}
