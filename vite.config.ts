import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { agentsMarkdown } from './home/agents-markdown.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
// See university/src/node-stubs.ts for why the pages can do without these two modules.
const stubs = here('./university/src/node-stubs.ts')

// Serves /agents.md and /llms.txt, and puts the same text into the page at /agents/.
function agents(): Plugin {
  const files = ['agents.md', 'llms.txt']
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return {
    name: 'agents-markdown',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!files.includes(request.url!.slice(1))) return next()
        response.setHeader('Content-Type', 'text/markdown; charset=utf-8')
        response.end(agentsMarkdown())
      })
    },
    // A function as the replacement, because the code has $ signs in it.
    transformIndexHtml: (html) => html.replace('<!--markdown-->', () => escape(agentsMarkdown())),
    generateBundle() {
      for (const fileName of files)
        this.emitFile({ type: 'asset', fileName, source: agentsMarkdown() })
    },
  }
}

// The latest compatibility report. On a server, the matrix can add to the copy in dist/.
function compatibilityReport(): Plugin {
  const read = () => readFileSync(here('./matrix/report.db'))
  return {
    name: 'compatibility-report',
    configureServer(server) {
      server.middlewares.use('/compatibility.db', (_request, response) => {
        response.setHeader('Content-Type', 'application/octet-stream')
        response.end(read())
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'compatibility.db', source: read() })
    },
  }
}

export default defineConfig({
  // The folder of the domain that the site is in, with a slash at both ends.
  base: process.env.SITE_BASE ?? '/',
  publicDir: 'university/public',
  plugins: [agents(), compatibilityReport()],
  resolve: { alias: { fs: stubs, crypto: stubs } },
  build: {
    rollupOptions: {
      input: [
        './index.html',
        './compatibility/index.html',
        './agents/index.html',
        './university/index.html',
      ].map(here),
    },
  },
})
