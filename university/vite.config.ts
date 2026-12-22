import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// See src/node-stubs.ts for why the lessons can do without these two modules.
const stubs = fileURLToPath(new URL('./src/node-stubs.ts', import.meta.url))

export default defineConfig({ resolve: { alias: { fs: stubs, crypto: stubs } } })
