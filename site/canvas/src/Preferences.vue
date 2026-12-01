<script setup lang="ts">
import { InputRadio } from 'tweeq/InputRadio'
import { Parameter } from 'tweeq/ParameterGrid'
import { ThemePreferences } from 'tweeq/ThemePreferences'
import type { Ref } from 'vue'

/** Light or dark: as the system is, or one of them whatever it is. */
export type Appearance = 'system' | 'light' | 'dark'

/** What the application looks like, to be changed and kept: light or dark, and what its colors are made from. */
defineProps<{ appearance: Ref<Appearance> }>()
</script>

<template>
	<!-- Light or dark is the system's unless it is said here: not with a scheme, which is one or the other. -->
	<ThemePreferences>
		<template #colorMode>
			<Parameter label="Appearance" icon="mdi:theme-light-dark">
				<InputRadio
					v-model="appearance.value"
					:options="['system', 'light', 'dark']"
					:labels="['System', 'Light', 'Dark']"
					:icons="['mdi:monitor', 'mdi:white-balance-sunny', 'mdi:weather-night']"
				/>
			</Parameter>
		</template>
	</ThemePreferences>
</template>
