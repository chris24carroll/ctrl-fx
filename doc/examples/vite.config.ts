import { defineConfig } from 'vite'
import { resolve } from 'path'

const src = resolve(__dirname, '../../src')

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
})
