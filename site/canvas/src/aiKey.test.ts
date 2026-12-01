import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const read = (file: string): string => readFileSync(join(here, file), 'utf8')

/**
 * The key Claude is asked with is whoever is using the application's own, typed into it and kept
 * in their browser. Nothing that is built or deployed can have one in it: not written out, and not
 * read from where a build is run, which would put it in what everyone is served.
 */
describe('the key for the Claude API', () => {
	it('is given to what asks Claude, and read from nowhere a build is run', () => {
		for (const file of ['ai.ts', 'AiPreferences.vue']) {
			const source = read(file)
			expect(source, file).not.toMatch(/import\.meta\.env|process\.env|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN/)
		}
		// The client is made with the key it was handed, and never with none, which would look for one around it.
		expect(read('ai.ts')).toMatch(/new Anthropic\(\{ apiKey, dangerouslyAllowBrowser: true \}\)/)
	})

	it('is written out nowhere in the source', () => {
		const sources = readdirSync(here).filter(file => /\.(ts|vue)$/.test(file))
		for (const file of sources) expect(read(file), file).not.toMatch(/sk-ant-[A-Za-z0-9_-]{8,}/)
	})

	it('is kept only as a setting of the application, in the browser it was typed into', () => {
		expect(read('aiKey.ts')).toMatch(/useAppConfigStore\(\)\.ref\('glisp\.canvas\.ai\.key', ''\)/)
		// Where it is typed and where Claude is asked have the one setting, and not one each by the same name.
		expect(read('App.vue')).toMatch(/const aiKey = useAiKey\(\)/)
		expect(read('AiPreferences.vue')).toMatch(/const apiKey = useAiKey\(\)/)
		// With no key there is no asking, rather than asking with some other.
		expect(read('App.vue')).toMatch(/if \(aiKey\.value === ''\) \{/)
	})
})
