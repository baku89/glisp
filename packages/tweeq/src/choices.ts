import { shallowReactive } from 'vue'

/**
 * Lists of what can be written, which a host offers by name. A type that says
 * `choicesFrom: "fonts"` has its strings picked from the list a host put here as `fonts`, when
 * the list is not known to the language, as the fonts of a machine are not. What is written
 * need not be on the list.
 */
export const choices = shallowReactive(new Map<string, readonly string[]>())

/**
 * What a host does when a list by this name is about to be picked from, such as bringing the
 * rest of it. It is called as the field is taken, which is something whoever is using it did,
 * so a host can ask them for what a browser only gives then.
 */
export const choiceRequests = new Map<string, () => void>()
