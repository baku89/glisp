<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { Icon } from 'tweeq/Icon'
import { onScopeDispose, shallowRef } from 'vue'

import { onWorkStatus, resumeWork, stopWork, workStatus } from './heavy'

/** Says that heavy work is being done, which ESC stops, or that it was stopped, to have it go on. */
const status = shallowRef(workStatus())
onScopeDispose(onWorkStatus(() => (status.value = workStatus())))

// Before anything else that ESC means, while there is work for it to stop.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		if (event.key !== 'Escape' || status.value !== 'working') return
		event.preventDefault()
		event.stopImmediatePropagation()
		stopWork()
	},
	{ capture: true }
)
</script>

<template>
	<div v-if="status !== 'idle'" class="WorkStatus" :class="status" role="status">
		<template v-if="status === 'working'">
			<Icon class="turning" icon="mdi:loading" />
			<span>Working it out</span>
			<button type="button" title="Stop (ESC)" @click="stopWork()">ESC to stop</button>
		</template>
		<template v-else>
			<Icon icon="mdi:pause" />
			<span>Stopped</span>
			<button type="button" title="Work it out after all" @click="resumeWork()">Go on</button>
		</template>
	</div>
</template>

<style scoped>
.WorkStatus {
	position: absolute;
	bottom: 64px;
	left: 50%;
	z-index: 2;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 2px 4px 2px 10px;
	translate: -50% 0;
	color: #fff;
	white-space: nowrap;
	background: var(--tq-color-accent);
	border-radius: 999px;
	box-shadow: 0 2px 8px rgb(0 0 0 / 0.2);
}
.WorkStatus.stopped {
	background: #6b6b6b;
}
button {
	padding: 2px 8px;
	color: inherit;
	font: inherit;
	background: rgb(255 255 255 / 0.2);
	border: none;
	border-radius: 999px;
	cursor: pointer;
}
button:hover {
	background: rgb(255 255 255 / 0.35);
}
.turning {
	animation: turning 1s linear infinite;
}
@keyframes turning {
	to {
		rotate: 360deg;
	}
}
</style>
