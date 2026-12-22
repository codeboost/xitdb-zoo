// Bundle local fonts, the mark, and the single Vite entry point for offline reading.
import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

// The hosted site loads the code viewer on demand. A local file cannot load
// sibling modules, so bundle the same entry with its dynamic imports inlined.
const { output } = await build({
  logLevel: 'error',
  build: { write: false, rollupOptions: { output: { inlineDynamicImports: true } } },
})
const script = output.find((file) => file.type === 'chunk' && file.isEntry).code

const read = (file) => readFileSync('dist/' + file, 'utf8')
const embed = (file, type) =>
  'data:' + type + ';base64,' + readFileSync('dist/' + file).toString('base64')
const page = read('index.html')
  .replace(
    /<script [^>]*src="\/([^"]+)"><\/script>/,
    () => '<script type="module">' + script.replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace(
    /<link rel="stylesheet" [^>]*href="\/([^"]+)">/,
    (_, src) =>
      '<style>' +
      read(src).replace(
        /url\(\/([^)]+\.(woff2?))\)/g,
        (_, file, format) => 'url(' + embed(file, 'font/' + format) + ')',
      ) +
      '</style>',
  )
  .replaceAll('/mark.svg', embed('mark.svg', 'image/svg+xml'))
writeFileSync('dist/university.html', page)
