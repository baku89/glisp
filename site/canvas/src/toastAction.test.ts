import { describe, expect, it } from 'vitest'

import { TOAST_KIND_NAMES, toastOf } from './toastAction'

describe('a toast that is asked for', () => {
	it('says its message, as Markdown, and is information with no icon asked for', () => {
		expect(toastOf('Saved **twice**')).toEqual({ message: 'Saved **twice**', markdown: true, icon: 'mdi:information-outline', tone: 'info' })
		expect(toastOf('Saved', undefined)).toMatchObject({ tone: 'info' })
	})

	it('is taken as its icon says: information, a warning, or something gone wrong', () => {
		expect(TOAST_KIND_NAMES).toEqual(['info', 'warning', 'alert'])
		expect(toastOf('Fine', 'info')).toMatchObject({ icon: 'mdi:information-outline', tone: 'info' })
		expect(toastOf('Careful', 'warning')).toMatchObject({ icon: 'mdi:alert-outline', tone: 'warning' })
		expect(toastOf('Broken', 'alert')).toMatchObject({ icon: 'mdi:alert-circle-outline', tone: 'error' })
	})

	it('is information for anything that is none of the three', () => {
		expect(toastOf('Done', 'mdi:star')).toMatchObject({ icon: 'mdi:information-outline', tone: 'info' })
		expect(toastOf('Done', 'toString')).toMatchObject({ tone: 'info' })
	})

	it('is none with nothing to say', () => {
		expect(toastOf('')).toBeNull()
		expect(toastOf('   ')).toBeNull()
		expect(toastOf(null)).toBeNull()
		expect(toastOf(42)).toMatchObject({ message: '42' })
	})
})
