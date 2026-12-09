/**
 * The Detent Dial of this page: connected to over Web Serial by its own library, by itself where
 * it was let in before, and turning the number selected last (`dial.ts`).
 */

import { AutoConnect, type AutoConnectState, DetentDial, params, type PortId, WebSerialTransport } from 'detent-dial'
import { debounceTime, Subject, type Subscription } from 'rxjs'
import { useMultiSelectStore } from 'tweeq/stores/multiSelect'
import { computed, ref, watch } from 'vue'

import { type DialTarget, feelFor, feelForBoolean, feelForOptions, turning } from './dial'

const PORT_KEY = 'glisp-canvas:detent-dial-port'

/** Whether there is a knob, as AutoConnect says: `off` where the browser has no Web Serial. */
export const dialState = ref<AutoConnectState>('off')

export const dialSupported = WebSerialTransport.supported

const dial = new DetentDial()

const preferred = (): PortId | null => {
	try {
		return JSON.parse(localStorage.getItem(PORT_KEY) ?? 'null') as PortId | null
	} catch {
		return null
	}
}

/** Where nothing is selected, the knob turns freely: a knob that misses that is still connected. */
async function ready(transport: WebSerialTransport): Promise<void> {
	await dial.connect(transport)
	if (transport.portInfo) localStorage.setItem(PORT_KEY, JSON.stringify(transport.portInfo))
	await dial.setProfile(params.endless().profile).catch(() => {})
}

const auto = dialSupported
	? new AutoConnect<SerialPort>({
			serial: navigator.serial,
			open: port => ready(new WebSerialTransport({ port })),
			close: () => dial.disconnect(),
			preferred,
			onState: state => (dialState.value = state),
		})
	: null

dial.on('disconnect', ({ reason }) => {
	if (reason === 'lost') auto?.lost()
})

/** Ask for a knob: the browser shows its ports, so it has to be from a click. */
export async function connectDial(): Promise<void> {
	// Trying by itself meanwhile, it would open the same port once it is let in, and reset the knob.
	auto?.pause()
	try {
		await ready(new WebSerialTransport())
	} catch (error) {
		auto?.setEnabled(true)
		throw error
	}
	auto?.adopt()
}

export async function disconnectDial(): Promise<void> {
	auto?.pause()
	await dial.disconnect()
}

/** An input as the store has it. */
type Input = ReturnType<typeof useMultiSelectStore>['selectedInputs'][number]

/** What the knob can turn: a number that says what it may be, on or off, or one of several options. */
const turnable = (input: Input | undefined): Input | null =>
	(input?.type === 'number' && input.range) || input?.type === 'boolean' || (input?.options?.length ?? 0) > 0
		? input!
		: null

/** How it feels on the knob, if it can be turned. */
function feelOfInput(input: Input, value: unknown): DialTarget['feel'] | null {
	if (input.options !== undefined && input.options.length > 0) return feelForOptions(input.options)
	if (input.range !== undefined && typeof value === 'number') return feelFor({ ...input.range })
	if (input.type === 'boolean' && typeof value === 'boolean') return feelForBoolean()
	return null
}

/** Whether an input's `data` is of one of the places picked out, as the inspector has it. */
const isOf = (paths: readonly string[]) => (data: unknown) => {
	const place = data as { path?: string; element?: number | null } | null
	if (!place?.path) return false
	return paths.includes(place.path) || (place.element != null && paths.includes(`${place.path}/${place.element}`))
}

/**
 * Has the knob turn the number, the switch or the option touched last, from now on: called once, where the
 * stores are. That is the input selected last, or the one picked out by a handle on the canvas,
 * where a handle is of one number alone. A knob that was let in before is connected to by itself.
 */
export function useDial(picked: () => readonly string[] = () => []): Subscription {
	const store = useMultiSelectStore()
	// A row selected as a whole, by its label, is the number in it, where there is one alone.
	const alone = (paths: readonly string[]): Input | null => {
		const found = store.inputsWhere(isOf(paths)).filter(input => !input.whole)
		return found.length === 1 ? turnable(found[0]) : null
	}
	const selected = computed(() => {
		const input = store.selectedInputs.at(-1)
		const path = (input?.data as { path?: string } | null | undefined)?.path
		return input?.whole && path !== undefined ? alone([path]) : turnable(input)
	})
	// A handle of a place has two numbers, which one knob cannot turn as one.
	const pickedOut = computed(() => {
		const paths = picked()
		return paths.length === 1 ? alone(paths) : null
	})

	// Whichever of the two came last: a click on the canvas lets go of what is selected in the
	// same moment as it picks out a handle, and the handle is what it was for.
	const from = ref<'selected' | 'picked' | null>(null)
	watch(
		() => selected.value?.id,
		id => {
			if (id !== undefined) from.value = 'selected'
			else if (from.value === 'selected') from.value = null
		},
		{ immediate: true }
	)
	watch(
		() => pickedOut.value?.id,
		id => {
			if (id !== undefined) from.value = 'picked'
			else if (from.value === 'picked') from.value = null
		},
		{ immediate: true }
	)
	const target = computed(() =>
		from.value === 'selected' ? selected.value : from.value === 'picked' ? pickedOut.value : null
	)

	// What the knob writes is not news to it: only a number selected, or changed from elsewhere, is.
	// While it is being turned, what the number comes to is the knob's, even where it is not quite
	// what was written, as a color's channel is not once it has been through the color: catching up
	// with that would set the knob back under the hand. Once the turning is one change, it is news again.
	let turned: symbol | null = null
	const targets = new Subject<DialTarget | null>()
	watch(
		() => [target.value, target.value?.getValue(), target.value?.options] as const,
		([input, value]) => {
			const feel = input ? feelOfInput(input, value) : null
			if (!input || feel === null) return targets.next(null)
			if (turned === input.id) return
			turned = null
			targets.next({
				feel,
				value,
				write(next) {
					turned = input.id
					input.setValue(next)
				},
				confirm() {
					input.confirm()
					if (turned === input.id) turned = null
				},
			})
		},
		{ immediate: true }
	)

	auto?.start()
	// A number dragged or typed into goes on changing for a while: it is caught up with once it rests.
	return turning(dial, targets.pipe(debounceTime(100))).subscribe()
}
