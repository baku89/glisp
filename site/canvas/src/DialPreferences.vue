<script setup lang="ts">
import { InputButton } from 'tweeq/InputButton'
import { Parameter, ParameterGrid } from 'tweeq/ParameterGrid'
import { computed, ref } from 'vue'

import { connectDial, dialState, dialSupported, disconnectDial } from './useDial'

const said: Record<string, string> = {
	off: 'Not connected',
	paused: 'Disconnected',
	waiting: 'Waiting for the knob',
	connecting: 'Connecting…',
	connected: 'Connected',
	released: 'Let go of',
}
const status = computed(() => (dialSupported ? (said[dialState.value] ?? dialState.value) : 'This browser has no Web Serial'))
const connected = computed(() => dialState.value === 'connected')

/** Why the last try to connect failed, if it did. */
const problem = ref('')

async function toggle() {
	problem.value = ''
	try {
		await (connected.value ? disconnectDial() : connectDial())
	} catch (error) {
		// Closing the browser's list of ports is no failure.
		if (!(error instanceof DOMException && error.name === 'NotFoundError')) problem.value = error instanceof Error ? error.message : String(error)
	}
}
</script>

<template>
	<ParameterGrid>
		<Parameter label="Detent Dial" icon="mdi:knob">
			<div class="row">
				<span class="status" :class="{ connected }">{{ status }}</span>
				<InputButton v-if="dialSupported" :label="connected ? 'Disconnect' : 'Connect…'" @click="toggle" />
			</div>
		</Parameter>
	</ParameterGrid>
	<p v-if="problem" class="note problem">{{ problem }}</p>
</template>

<style scoped>
.row {
	display: flex;
	align-items: center;
	gap: 8px;
}
.status {
	flex: 1;
	color: var(--tq-color-text-mute);
}
.status.connected {
	color: var(--tq-color-text);
}
.note {
	margin: 12px 0 0;
	color: var(--tq-color-text-mute);
	line-height: 1.5;
}
.problem {
	color: var(--tq-color-error, var(--tq-color-text));
}
</style>
