import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

import { multilingualSite } from './scripts/localize.mjs'

const pages = [
  'index.html', 'terms.html', 'privacy.html', 'word-counter.html', 'character-counter.html', 'text-to-pdf.html',
  'distraction-free-writing/index.html', 'text-cleaner/index.html', 'case-converter/index.html', 'alphabetizer/index.html', 'reading-time-calculator/index.html',
  ...readdirSync('blog', { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => `blog/${entry.name}/index.html`),
]

export default defineConfig({
  plugins: [{
    name: 'site-layout',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { filename }) {
        const brandTag = filename === resolve('index.html') ? 'h1' : 'div'
        return html.replace(/<!-- site-(header|analytics-settings|guide|cleanup-preview|tool-heading|tool-editor|tool-links|footer|icons)(?:: ([^|]+) \| (.+?))? -->/g, (_, name, title, description) => {
          const partial = new URL(`./src/partials/${name}.html`, import.meta.url)
          const template = readFileSync(partial, 'utf8').trimEnd()
          if (name === 'tool-heading') {
            return template.replace('{{title}}', () => title).replace('{{description}}', () => description)
          }
          return template.replaceAll('BRAND_TAG', brandTag)
        })
      },
    },
  }, multilingualSite(pages)],
  build: {
    rollupOptions: {
      input: pages,
    },
  },
})
