import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

// `import.meta.dirname`, not `__dirname`: this package is `"type": "module"`,
// so the config is an ES module and `__dirname` does not exist in it. The CLI
// hid that by bundling the config to CommonJS first; anything loading it
// natively -- the Vitest VS Code extension, and Vite's own `configLoader:
// 'native'` -- throws a ReferenceError instead.
const src = resolve(import.meta.dirname, 'src')

export default defineConfig({
  resolve: {
    alias: {
      'ctrl-fx/db': resolve(src, 'effects/db/index.ts'),
      'ctrl-fx/dom': resolve(src, 'dom/index.ts'),
      'ctrl-fx/effects': resolve(src, 'effects/index.ts'),
      'ctrl-fx/extras': resolve(src, 'extras/index.ts'),
      'ctrl-fx/testing': resolve(src, 'testing.ts'),
      'ctrl-fx/webcomponent': resolve(src, 'webcomponent.ts'),
      'ctrl-fx': resolve(src, 'index.ts'),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'doc/examples/**/*.test.ts'],
  },
})
