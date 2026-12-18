import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [{
    name: 'site-layout',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { filename }) {
        const brandTag = basename(filename) === 'index.html' ? 'h1' : 'div'
        return html.replace(/<!-- site-(header|analytics-settings|guide|tool-editor|tool-links|footer|icons) -->/g, (_, name) => {
          const partial = new URL(`./src/partials/${name}.html`, import.meta.url)
          return readFileSync(partial, 'utf8').trimEnd().replaceAll('BRAND_TAG', brandTag)
        })
      },
    },
  }],
  build: {
    rollupOptions: {
      input: ['index.html', 'terms.html', 'privacy.html', 'word-counter.html', 'character-counter.html', 'text-to-pdf.html'],
    },
  },
})
