<script setup lang="ts">
import type { Curve } from '@qnu/curve'
import { InputCurve } from 'tweeq/InputCurve'
import { InputGradient } from 'tweeq/InputGradient'
import { TweeqProvider } from 'tweeq/TweeqProvider'
import { initTweeq } from 'tweeq/useTweeq'
import { computed, ref, shallowRef } from 'vue'

initTweeq('app.glisp.curve-demo', { accentColor: '#1473e6' })

const curve = shallowRef<Curve<number>>({
	keys: [
		{ t: 0, v: 0, out: { speed: 0, influence: 0.5 } },
		{ t: 1, v: 1, in: { speed: 0, influence: 0.5 }, out: 'smooth' },
		{ t: 2, v: 0.4, in: 'smooth', out: 'smooth' },
		{ t: 3, v: 0.8, in: 'smooth' },
	],
})
const selection = ref<number[]>([])

const ramp = shallowRef<Curve<string>>({
	keys: [
		{ t: 0, v: '#ff3b30' },
		{ t: 0.5, v: '#ffcc00' },
		{ t: 1, v: '#007aff' },
	],
})
const stops = ref<number[]>([])
const rampState = computed(() =>
	JSON.stringify({
		selection: stops.value,
		keys: ramp.value.keys.map(k => ({ ...k, bias: (k.ease as { bias?: number } | undefined)?.bias })),
	})
)
const log = ref<string[]>([])
</script>

<template>
	<TweeqProvider>
		<div style="width: 420px; padding: 40px">
			<InputCurve v-model="curve" v-model:selection="selection" @confirm="log.push('confirm')" />
			<div style="height: 24px" />
			<InputGradient v-model="ramp" v-model:selection="stops" @confirm="log.push('confirm')" />
			<pre id="ramp" style="font-size: 11px">{{ rampState }}</pre>
			<pre id="state" style="font-size: 11px">{{ JSON.stringify({ selection, confirms: log.length, keys: curve.keys }, null, 1) }}</pre>
		</div>
	</TweeqProvider>
</template>
