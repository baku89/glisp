<script setup lang="ts">
import { Parameter, ParameterGrid } from 'tweeq/ParameterGrid'

import { useAiKey } from './aiKey'

/** The key that Claude is asked with: the very setting that asking Claude reads, and no copy of it. */
const apiKey = useAiKey()
</script>

<template>
	<ParameterGrid>
		<Parameter label="Claude API Key" icon="mdi:key-outline">
			<!-- Not shown as it is typed, and never filled in by the browser from somewhere else. -->
			<input
				class="key"
				type="password"
				autocomplete="off"
				spellcheck="false"
				placeholder="sk-ant-…"
				:value="apiKey"
				@input="apiKey = ($event.target as HTMLInputElement).value.trim()"
			/>
		</Parameter>
	</ParameterGrid>
	<p class="note">
		With a key, <em>Ask AI…</em> has Claude read and edit the sketch that is open. The key is kept in this browser, and goes from
		here straight to the Claude API with each request: what it costs is billed to that key.
	</p>
</template>

<style scoped>
.key {
	box-sizing: border-box;
	width: 100%;
	height: var(--tq-input-height);
	padding: 0 0.5em;
	border: none;
	border-radius: var(--tq-radius-input);
	background: var(--tq-color-input);
	color: var(--tq-color-text);
	font: inherit;
	font-family: var(--tq-font-code);
}
.key:focus {
	outline: 1px solid var(--tq-color-accent);
}
.note {
	margin: 12px 0 0;
	color: var(--tq-color-text-mute);
	line-height: 1.5;
}
</style>
