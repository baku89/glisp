import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

const source = (name: string) =>
  fileURLToPath(new URL(`dev_modules/${name}/src$1`, import.meta.url))

// @qnu/curve is used from source where it is checked out, and as it is published where it is not.
const curveFromSource = existsSync(fileURLToPath(new URL('dev_modules/curve/src', import.meta.url)))
  ? [{ find: /^@qnu\/curve(\/.*)?$/, replacement: source('curve') }]
  : []

// @qnu/typography is used from source where it is checked out, and as it is published where it is not.
const typographyFromSource = existsSync(fileURLToPath(new URL('dev_modules/typography/src', import.meta.url)))
  ? [{ find: /^@qnu\/typography(\/.*)?$/, replacement: source('typography') }]
  : []

export default defineConfig({
  resolve: {
    alias: [
      { find: /^pave(\/.*)?$/, replacement: source('pave') },
      { find: /^geome(\/.*)?$/, replacement: source('geome') },
      { find: /^bndr(\/.*)?$/, replacement: source('bndr') },
      { find: /^detent-dial$/, replacement: fileURLToPath(new URL('dev_modules/detent-dial/web/src/lib/index.ts', import.meta.url)) },
      ...typographyFromSource,
      ...curveFromSource,
    ],
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'site/*/src/**/*.test.ts'],
    pool: 'forks',
    poolOptions: { forks: { execArgv: ['--expose-gc'] } },
  },
})
