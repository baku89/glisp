<script setup lang="ts">
/**
 * What ends the row of something a style says, as a row of any parameter ends: whether it is locked,
 * whether it is hidden, and what it is worked out by, which is pressed to write that.
 */
import { Icon } from 'tweeq/Icon'
import { vTooltip } from 'tweeq/Tooltip'

defineProps<{
	pinned: boolean
	hidden: boolean
	/** The icon of the kind of expression it is, or null where it is only written as it is. */
	kind: string | null
}>()
const emit = defineEmits<{ pin: []; hide: []; expression: [] }>()
</script>

<template>
	<span class="label-end" />
	<button
		v-tooltip="pinned ? 'Unlock' : 'Lock'"
		class="end pin"
		:class="pinned ? 'locked' : 'reveals'"
		type="button"
		:aria-label="pinned ? 'Unlock' : 'Lock'"
		@click.stop="emit('pin')"
		@dblclick.stop
	>
		<Icon :icon="pinned ? 'mdi:lock' : 'mdi:lock-open-variant'" />
	</button>
	<button
		v-tooltip="hidden ? 'Show' : 'Hide'"
		class="end pin"
		:class="{ reveals: !hidden }"
		type="button"
		:aria-label="hidden ? 'Show' : 'Hide'"
		@click.stop="emit('hide')"
		@dblclick.stop
	>
		<Icon :icon="hidden ? 'mdi:eye-off-outline' : 'mdi:eye-outline'" />
	</button>
	<button
		v-tooltip="kind === null ? 'Write an Expression' : 'Edit Expression'"
		class="end kind"
		:class="{ reveals: kind === null, expression: kind !== null }"
		type="button"
		:aria-label="kind === null ? 'Write an Expression' : 'Edit Expression'"
		@click.stop="emit('expression')"
		@dblclick.stop
	>
		<Icon :icon="kind ?? 'mdi:link-variant'" />
	</button>
</template>

<style scoped>
/* What comes after it is together, at the end of the label column, whatever the label's length. */
.label-end {
	margin-right: auto;
}
/* As the rows of parameters have them, which these are beside. */
.end {
	--end-width: 15px;
	display: block;
	flex-shrink: 0;
	width: var(--end-width);
	height: var(--tq-icon-size);
	margin-top: calc((var(--tq-input-height) - var(--tq-icon-size)) / 2);
	padding: 0;
	border: 0;
	border-radius: var(--tq-radius-input);
	background: none;
	color: var(--tq-color-text-mute);
	cursor: pointer;
}
.end > * {
	display: block;
	width: 13px;
	height: 13px;
	margin: auto;
}
.end:hover {
	color: var(--tq-color-text);
}
/* Taking no room from the name, until it is what is reached for. */
.end.reveals {
	display: none;
}
:global(.TqParameterTreeItem .row:hover .end.reveals),
:global(.TqParameterTreeItem.selected > .label .end.reveals),
:global(.TqParameterTreeItem:focus-within > .label .end.reveals) {
	display: block;
}
/* A lock stays in its own column, whether what comes after it is showing or not. */
.end.locked:has(+ .end.reveals) {
	margin-right: var(--end-width);
}
:global(.TqParameterTreeItem .row:hover .end.locked:has(+ .end.reveals)),
:global(.TqParameterTreeItem.selected > .label .end.locked:has(+ .end.reveals)),
:global(.TqParameterTreeItem:focus-within > .label .end.locked:has(+ .end.reveals)) {
	margin-right: 0;
}
.pin.locked {
	color: var(--tq-color-warning);
}
.kind.expression {
	color: var(--tq-color-info);
}
</style>
