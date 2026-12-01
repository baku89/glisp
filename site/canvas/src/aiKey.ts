import { useAppConfigStore } from 'tweeq/stores/appConfig'
import type { Ref } from 'vue'

let key: Ref<string> | null = null

/**
 * The user's own key for the Claude API, kept in this browser as a setting of the application.
 *
 * It is the one setting wherever it is asked for: a setting is kept under a name that goes by
 * where the application is when it is first asked for, so one asked for again later, as from a
 * tab of the preferences, would be another, which what asks Claude would never see.
 */
export function useAiKey(): Ref<string> {
	return (key ??= useAppConfigStore().ref('glisp.canvas.ai.key', ''))
}
