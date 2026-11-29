import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'effects/index': 'src/effects/index.ts',
    testing: 'src/testing.ts',
    'dom/index': 'src/dom/index.ts',
    'extras/index': 'src/extras/index.ts',
    webcomponent: 'src/webcomponent.ts',
    'effects/db/index': 'src/effects/db/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  splitting: true,
})
