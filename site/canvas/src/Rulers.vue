<script setup lang="ts">
/**
 * The rulers along the top and the left edge of the window: a mark and a number every so far, and
 * a thin line where the pointer is, to be there all the time without being in the way. They are drawn on a canvas of
 * their own, which the panels float over as they do over the rest of it.
 */
import { useResizeObserver } from '@vueuse/core'
import { onMounted, useTemplateRef, watch } from 'vue'

import { RULER_THICKNESS, type RulerPlace, ticksOf } from './rulers'

const props = defineProps<{
	/** From the program's coordinates to the screen's, as a zoom and how far it is moved. */
	view: readonly number[]
	place: RulerPlace
	/** Where the pointer is on the canvas, if it is. */
	pointer: readonly [number, number] | null
}>()

const $canvas = useTemplateRef<HTMLCanvasElement>('$canvas')
let size: [number, number] = [0, 0]

/** How long a mark is, in from the edge. */
const MARK_LENGTH = 4
const FONT_SIZE = 9
/** How far the numbers of one ruler keep from the other, so as not to run into each other's. */
const CORNER = 20

const cssColor = (name: string): string =>
	getComputedStyle(window.document.body).getPropertyValue(name).trim()

let frame: number | null = null
function redraw(): void {
	if (frame !== null) return
	frame = requestAnimationFrame(() => {
		frame = null
		draw()
	})
}

function draw(): void {
	const canvas = $canvas.value
	const context = canvas?.getContext('2d')
	if (!canvas || !context) return
	const ratio = window.devicePixelRatio
	const [width, height] = size
	const [pixelsWide, pixelsHigh] = [Math.round(width * ratio), Math.round(height * ratio)]
	if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
		canvas.width = pixelsWide
		canvas.height = pixelsHigh
	}
	context.setTransform(ratio, 0, 0, ratio, 0, 0)
	context.clearRect(0, 0, width, height)

	const [zoom, , , , moveX, moveY] = props.view as [number, number, number, number, number, number]
	const { left, top } = props.place
	if (width <= left + CORNER || height <= top + CORNER) return
	const mute = cssColor('--tq-color-text-mute')
	const font = getComputedStyle(window.document.documentElement).getPropertyValue('--tq-font-numeric') || 'sans-serif'
	/** On a whole pixel, for a line one pixel wide to be sharp. */
	const crisp = (n: number): number => (Math.round(n * ratio) + 0.5) / ratio

	const across = ticksOf((left + CORNER - moveX) / zoom, (width - moveX) / zoom, zoom)
	const down = ticksOf((top + CORNER - moveY) / zoom, (height - moveY) / zoom, zoom)
	context.globalAlpha = 0.6
	context.strokeStyle = mute
	context.fillStyle = mute
	context.lineWidth = 1 / ratio
	context.font = `${FONT_SIZE}px ${font}`
	context.textBaseline = 'top'
	context.textAlign = 'left'
	context.beginPath()
	for (const { at, label } of across) {
		const x = crisp(moveX + at * zoom)
		context.moveTo(x, top)
		context.lineTo(x, top + MARK_LENGTH)
		context.fillText(label, x + 3, top + 2)
	}
	for (const { at, label } of down) {
		const y = crisp(moveY + at * zoom)
		context.moveTo(left, y)
		context.lineTo(left + MARK_LENGTH, y)
		context.save()
		context.translate(left + 2, y - 3)
		context.rotate(-Math.PI / 2)
		context.fillText(label, 0, 0)
		context.restore()
	}
	context.stroke()

	const pointer = props.pointer
	if (pointer !== null) {
		context.globalAlpha = 1
		context.strokeStyle = cssColor('--tq-color-accent')
		context.beginPath()
		if (pointer[0] > left + CORNER) {
			context.moveTo(crisp(pointer[0]), top)
			context.lineTo(crisp(pointer[0]), top + RULER_THICKNESS)
		}
		if (pointer[1] > top + CORNER) {
			context.moveTo(left, crisp(pointer[1]))
			context.lineTo(left + RULER_THICKNESS, crisp(pointer[1]))
		}
		context.stroke()
	}
	context.globalAlpha = 1
}

useResizeObserver($canvas, ([entry]) => {
	if (!entry) return
	size = [entry.contentRect.width, entry.contentRect.height]
	redraw()
})
watch(() => [props.view, props.place.left, props.place.top, props.pointer], redraw)
onMounted(redraw)
</script>

<template>
	<canvas ref="$canvas" class="Rulers" />
</template>

<style scoped>
.Rulers {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
}
</style>
