import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parse, parseFragment, serialize } from 'parse5'

const origin = 'https://onlinenotepad.click'
const read = file => readFileSync(file, 'utf8')
function write(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, data)
}
const languages = { en: { language: 'English', flag: 'us' } }
for (const file of readdirSync('locales').filter(file => file.endsWith('.json'))) {
  const code = file.slice(0, -5)
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(code) || code === 'en') throw Error(file)
  languages[code] = JSON.parse(read('locales/' + file))
}
const pageGuide = '/blog/how-many-pages-is-1000-words/'
const speechGuide = '/blog/how-many-words-in-a-5-minute-speech/'
const paragraphGuide = '/blog/how-many-words-in-a-paragraph/'
const wordsPerPageGuide = '/blog/how-many-words-in-a-page/'
const wordCountGuide = '/blog/how-to-check-word-count-without-microsoft-word/'
const characterGuide = '/blog/how-many-characters-in-100-words/'
const writingGuides = [pageGuide, speechGuide, paragraphGuide, wordsPerPageGuide, wordCountGuide, characterGuide]
const relatedGuides = {
  '/': writingGuides,
  '/word-counter': writingGuides,
  '/character-counter': [characterGuide],
  [characterGuide]: [paragraphGuide, wordsPerPageGuide, pageGuide, wordCountGuide],
  '/reading-time-calculator/': [speechGuide],
  '/blog/how-to-edit-txt-files-online/': [pageGuide, wordCountGuide],
  [wordCountGuide]: [pageGuide, speechGuide, paragraphGuide, wordsPerPageGuide, '/blog/how-to-edit-txt-files-online/'],
  [pageGuide]: [speechGuide, paragraphGuide, wordsPerPageGuide],
  [wordsPerPageGuide]: [pageGuide, paragraphGuide, speechGuide],
  [paragraphGuide]: [pageGuide, speechGuide],
  [speechGuide]: [pageGuide],
}
const codes = Object.keys(languages)
const urlFor = (code, path) => code === 'en' ? path : '/' + code + path.replace(/\/?$/, '/')
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const attr = (node, key) => node.attrs?.find(a => a.name === key)?.value
const fragment = html => parseFragment(html).childNodes
function* walk(node) {
  yield node
  for (const child of node.childNodes ?? []) yield* walk(child)
}
const shared = new Set(['Ctrl Enter', 'A−', 'A+', 'Aa', 'A4', '10 pt', '12 pt', '14 pt', '16 pt', '18 pt'])
const translatable = new Set(['placeholder', 'title', 'aria-label', 'alt', 'data-tooltip', 'data-hint'])

function localize(html, path, code, routes) {
  const doc = parse(html)
  const nodes = [...walk(doc)]
  const tag = name => nodes.find(n => n.tagName === name)
  const head = tag('head')
  const url = origin + urlFor(code, path)
  const { messages, content, pages } = languages[code]
  const strings = { ...messages, ...content }
  function t(key) {
    if (code === 'en' || shared.has(key)) return key
    if (!Object.hasOwn(strings, key) || !strings[key].trim()) throw Error(code + path + ' missing ' + key)
    return strings[key]
  }
  if (code !== 'en') {
    const page = pages[path]
    if (!page?.sections?.length) throw Error('Missing page ' + code + path)
    const tool = attr(tag('body'), 'data-tool')
    const guide = nodes.find(n => attr(n, 'class') === 'note-guide') ?? tag('article') ?? tag('main')
    const heading = tool ? t(tag('h1').childNodes[0].value) : page.heading
    const title = page.title ?? heading + ' | Online Notepad'
    const description = page.description ?? t(nodes.find(n => attr(n, 'class') === 'tool-heading').childNodes.find(n => n.tagName === 'p').childNodes[0].value)
    const link = (href, key) => {
      const target = new URL(href, origin)
      const route = target.origin === origin ? urlFor(code, target.pathname) + target.hash : href
      return '<a href="' + escape(route) + '">' + escape(t(key)) + '</a>'
    }
    const guideTools = [link('/word-counter', 'Word Counter'), link('/reading-time-calculator/', 'Reading Time Calculator'), link('/', 'Online Notepad'), link('/character-counter', 'Character Counter')]
    const links = {
      '/': [link('/privacy', 'Privacy Policy')],
      '/privacy': [link('/#analytics-settings', 'Analytics preferences'), link('https://policies.google.com/privacy', 'Google Privacy Policy')],
      '/word-counter': [link('/reading-time-calculator/', 'Reading Time Calculator')],
      '/reading-time-calculator/': [link('/word-counter', 'Word Counter')],
      [speechGuide]: [link('/word-counter', 'Word Counter'), link('/reading-time-calculator/', 'Reading Time Calculator'), link('/', 'Online Notepad')],
      [pageGuide]: guideTools,
      [paragraphGuide]: guideTools,
      [wordsPerPageGuide]: guideTools,
      [wordCountGuide]: guideTools,
      [characterGuide]: [link('/character-counter', 'Character Counter'), link('/word-counter', 'Word Counter'), link('/', 'Online Notepad'), link('/text-cleaner/', 'Text Cleaner')],
      '/blog/how-to-edit-txt-files-online/': [link('/', 'Online Notepad'), link('/word-counter', 'Word Counter'), link('/character-counter', 'Character Counter'), link('/text-to-pdf', 'Text to PDF')],
      '/distraction-free-writing/': [link('/#focus', 'Focus mode'), link('/', 'Online Notepad')],
    }
    const intro = page.heading ? '<h1>' + escape(heading) + '</h1>' +
      (guide === tag('main') ? '<p class="legal-date">' + escape(t('Last updated December 22, 2026')) + '</p>' : '') +
      '<p>' + escape(description) + '</p>' : ''
    const sections = page.sections.map(([name, ...body]) =>
      '<section><h2>' + escape(name) + '</h2>' + body.map(p => '<p>' + escape(p) + '</p>').join('') + '</section>')
    if (page.faq) {
      const items = page.faq.items.map(([question, answer]) =>
        '<details><summary>' + escape(question) + '</summary><p>' + escape(answer) + '</p></details>')
      sections.push('<section><h2>' + escape(page.faq.title) + '</h2>' + items.join('') + '</section>')
    }
    const guides = relatedGuides[path] ?? []
    if (guides.length) {
      const items = guides.map(route => '<li><a href="' + urlFor(code, route) + '">' + escape(pages[route].heading) + '</a></li>')
      sections.push('<section><h2>' + escape(pages[guides[0]].category) + '</h2><ul>' + items.join('') + '</ul></section>')
    }
    if (links[path]) sections.push('<p>' + links[path].join(' · ') + '</p>')
    guide.childNodes = []
    tag('title').childNodes[0].value = title
    const metadata = {
      description, 'og:title': title, 'og:description': description, 'og:url': url,
      'og:image:alt': t('Online Notepad'), 'twitter:image:alt': t('Online Notepad'),
      'apple-mobile-web-app-title': t('Online Notepad'),
    }
    for (const node of walk(doc)) {
      if (node.nodeName === '#text' && !['script', 'title', 'style'].includes(node.parentNode.tagName)) {
        const text = node.value.trim()
        if (/[a-z]/i.test(text)) node.value = node.value.replace(text, () => t(text.replace(/\s+/g, ' ')))
      }
      for (const a of node.attrs ?? []) {
        if (translatable.has(a.name)) a.value = t(a.value)
        if (node.tagName === 'html' && a.name === 'lang') a.value = code
        if (a.name === 'href') {
          if (attr(node, 'rel') === 'canonical') a.value = url
          if (attr(node, 'rel') === 'manifest') a.value = '/' + code + '/site.webmanifest'
          if (node.tagName === 'a' && a.value.startsWith('/')) {
            const target = new URL(a.value, origin)
            a.value = urlFor(code, target.pathname) + target.search + target.hash
          }
        }
        if (a.name === 'content') {
          const key = attr(node, 'name') ?? attr(node, 'property')
          a.value = metadata[key] ?? a.value
        }
      }
      if (attr(node, 'type') === 'application/ld+json') {
        const data = JSON.parse(node.childNodes[0].value)
        if (data['@type'] === 'BreadcrumbList') {
          data.itemListElement[0].item = origin + urlFor(code, '/')
          Object.assign(data.itemListElement.at(-1), { name: heading, item: url })
        } else {
          data.inLanguage = code
        }
        if (data.description) data.description = description
        if (data.articleSection) data.articleSection = page.category
        if (data.url) data.url = url
        if (data.mainEntityOfPage) data.mainEntityOfPage = url
        if (data.headline) data.headline = heading
        if (data.alternateName) data.alternateName = t('Online Notepad')
        if (tool) data.name = heading
        node.childNodes[0].value = JSON.stringify(data).replaceAll('<', '\\u003c')
      }
    }
    guide.childNodes = fragment(intro + sections.join('\n'))
    if (!nodes.some(n => attr(n, 'name') === 'description')) head.childNodes.push(...fragment('<meta name="description" content="' + escape(description) + '">'))
    head.childNodes.push(...fragment('<script type="application/json" id="messages">' + JSON.stringify(messages).replaceAll('<', '\\u003c') + '</script>'))
  }
  for (const lang of [...codes, 'x-default']) {
    const href = origin + urlFor(lang === 'x-default' ? 'en' : lang, path)
    head.childNodes.push(...fragment('<link rel="alternate" hreflang="' + lang + '" href="' + href + '">'))
  }
  const flag = lang => `<img src="/flags/${languages[lang].flag}.svg" width="24" height="18" alt="">`
  const languageLinks = showFlags => codes.map(lang => {
    const current = lang === code ? ' aria-current="page"' : ''
    const label = escape(languages[lang].language)
    return `<a lang="${lang}" hreflang="${lang}" href="${urlFor(lang, path)}"${current}>${showFlags ? flag(lang) : ''}${label}</a>`
  }).join('')
  const header = tag('header')
  const label = escape(t('Languages') + ' — ' + languages[code].language)
  header.childNodes.splice(header.childNodes.indexOf(tag('button')), 0, ...fragment(
    `<details class="languages"><summary aria-label="${label}" title="${label}">${flag(code)}</summary><nav>${languageLinks(true)}</nav></details>`))
  const footerLanguages = nodes.find(n => attr(n, 'class') === 'footer-languages')
  footerLanguages.childNodes = fragment(languageLinks(false))
  const result = serialize(doc)
  verify(result, code, path, routes)
  return result
}

function verify(html, code, path, routes) {
  const nodes = [...walk(parse(html))]
  const expected = origin + urlFor(code, path)
  const check = (condition, label) => {
    if (!condition) throw Error(expected + ' invalid ' + label)
  }
  check(attr(nodes.find(n => n.tagName === 'html'), 'lang') === code, 'lang')
  check(nodes.some(n => attr(n, 'name') === 'description' && attr(n, 'content')?.trim()), 'description')
  check(nodes.filter(n => n.tagName === 'h1').length === 1, 'h1')
  const canonicals = nodes.filter(n => attr(n, 'rel') === 'canonical')
  check(canonicals.length === 1 && attr(canonicals[0], 'href') === expected, 'canonical')
  const footer = nodes.find(n => attr(n, 'class') === 'footer-languages')
  const links = footer.childNodes.filter(n => n.tagName === 'a')
  check(links.length === codes.length, 'footer language count')
  for (const lang of codes) {
    const link = links.find(n => attr(n, 'hreflang') === lang)
    check(link && attr(link, 'href') === urlFor(lang, path), 'footer link ' + lang)
    check((attr(link, 'aria-current') === 'page') === (lang === code), 'current language')
  }
  const alternates = nodes.filter(n => attr(n, 'rel') === 'alternate')
  for (const lang of [...codes, 'x-default']) {
    const target = origin + urlFor(lang === 'x-default' ? 'en' : lang, path)
    const matches = alternates.filter(n => attr(n, 'hreflang') === lang)
    check(matches.length === 1 && attr(matches[0], 'href') === target, 'alternate ' + lang)
  }
  for (const node of nodes) {
    if (node.tagName !== 'a') continue
    const href = new URL(attr(node, 'href'), expected)
    if (href.origin !== origin) continue
    const lang = attr(node, 'hreflang') ?? code
    check(routes.get(href.pathname)?.code === lang, href.href)
  }
}

function pathFor(file) {
  return '/' + file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')
}

const runtimeKeys = new Set(['word', 'words', 'character', 'characters'])
for (const file of readdirSync('src').filter(name => name.endsWith('.ts'))) {
  for (const [, key] of read('src/' + file).matchAll(/\bt\('([^']+)'\)/g)) runtimeKeys.add(key)
}
export function multilingualSite(files) {
  const routes = new Map()
  const assets = new Map()
  for (const file of files) {
    const path = pathFor(file)
    for (const code of codes) {
      const route = urlFor(code, path)
      if (routes.has(route)) throw Error('Duplicate route ' + route)
      routes.set(route, { file, path, code })
    }
  }
  assets.set('/flags/license.txt', read('node_modules/flag-icons/LICENSE'))
  for (const [code, { messages, content, flag }] of Object.entries(languages)) {
    if (!/^[a-z]{2}$/.test(flag)) throw Error('Invalid flag for ' + code)
    assets.set('/flags/' + flag + '.svg', read('node_modules/flag-icons/flags/4x3/' + flag + '.svg'))
    if (code === 'en') continue
    for (const key of runtimeKeys) if (!messages[key]?.trim()) throw Error(code + ' missing ' + key)
    const manifest = JSON.parse(read('public/site.webmanifest'))
    assets.set('/' + code + '/site.webmanifest', JSON.stringify({
      ...manifest, lang: code, name: content['Online Notepad'], short_name: content.Notes, start_url: '/' + code + '/',
    }))
  }
  assets.set('/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...routes.keys()].map(route => '  <url><loc>' + origin + route + '</loc></url>').join('\n') + '\n</urlset>\n')

  return {
    name: 'multilingual-site',
    enforce: 'post',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const route = req.url.split('?')[0]
        if (assets.has(route)) {
          const types = { xml: 'application/xml', svg: 'image/svg+xml', txt: 'text/plain', webmanifest: 'application/manifest+json' }
          res.setHeader('Content-Type', types[route.split('.').pop()])
          return res.end(assets.get(route))
        }
        if (!routes.has(route)) return next()
        try {
          const { file, path, code } = routes.get(route)
          const html = await server.transformIndexHtml('/' + file, read(file))
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(localize(html, path, code, routes))
        } catch (error) {
          next(error)
        }
      })
    },
    writeBundle({ dir }) {
      const templates = new Map(files.map(file => [file, read(dir + '/' + file)]))
      for (const [route, { file, path, code }] of routes) {
        const output = code === 'en' ? '/' + file : route + 'index.html'
        write(dir + output, localize(templates.get(file), path, code, routes))
      }
      for (const [route, value] of assets) write(dir + route, value)
      const shell = [
        ...codes.flatMap(code => [urlFor(code, '/'), urlFor(code, '/') + 'site.webmanifest']),
        ...readdirSync(dir + '/assets').map(file => '/assets/' + file),
        ...[...assets.keys()].filter(path => path.endsWith('.svg')),
        '/logo.webp', '/logo-dark.webp', '/web-app-icon-192x192.png', '/web-app-icon-512x512.png',
        '/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/apple-touch-icon.png',
      ]
      const worker = read('scripts/service-worker.js').replace('__SHELL__', JSON.stringify(shell))
      const hash = createHash('sha256').update(worker)
      for (const path of shell) hash.update(readFileSync(dir + path + (path.endsWith('/') ? 'index.html' : '')))
      write(dir + '/sw.js', worker.replace('__VERSION__', hash.digest('hex').slice(0, 16)))
      console.log('Generated ' + routes.size + ' pages in ' + codes.length + ' languages')
    },
  }
}
