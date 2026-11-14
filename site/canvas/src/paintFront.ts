/**
 * Which of a fill and a line is in front, wherever the two are shown: the one last reached
 * for, in any of them, or turned to by a key. It is one for the whole app, as it is what
 * the hand is on, and not something of what is selected or of a tool.
 */

import { ref } from 'vue'

export type PaintFront = 'fill' | 'stroke'

export const paintFront = ref<PaintFront>('fill')

/** The other one comes to the front. */
export function switchPaintFront(): void {
	paintFront.value = paintFront.value === 'fill' ? 'stroke' : 'fill'
}
