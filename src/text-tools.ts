import { t, locale } from './i18n'
const words = new Intl.Segmenter(locale, { granularity: 'word' })
const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' })

export function countWords(text: string) {
  let count = 0
  for (const word of words.segment(text)) if (word.isWordLike) count++
  return count
}

export function convertCase(text: string, mode: string) {
  switch (mode) {
    case 'upper': return text.toUpperCase()
    case 'lower': return text.toLowerCase()
    case 'inverse':
      return text.replace(/\p{Cased}/gu, c => c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())
    case 'alternating': {
      let position = 0
      return text.replace(/\p{Cased}/gu, c => position++ % 2 ? c.toUpperCase() : c.toLowerCase())
    }
    case 'title':
    case 'sentence': {
      const segments = mode === 'title' ? words : sentences
      let result = ''
      for (const { segment } of segments.segment(text)) {
        result += segment.toLowerCase().replace(/\p{Cased}/u, c => c.toUpperCase())
      }
      return result
    }
    default: throw new Error('Unknown conversion')
  }
}

export function sortLines(text: string, order: string, sensitive: boolean, unique: boolean) {
  const seen = new Set<string>()
  const lines = text.split('\n').map(line => line.trim()).filter(line => {
    if (!line || !unique) return Boolean(line)
    const key = (sensitive ? line : line.toLowerCase()).normalize()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (order === 'reverse') return lines.reverse()
  if (order === 'keep') return lines
  const numeric = order === 'asc' || order === 'desc'
  const direction = order === 'desc' || order === 'za' ? -1 : 1
  const collator = new Intl.Collator(locale, {
    sensitivity: sensitive ? 'variant' : 'accent',
    caseFirst: 'upper',
    numeric,
  })
  return lines.sort((a, b) => {
    if (numeric) {
      const x = Number(a)
      const y = Number(b)
      if (Number.isFinite(x) && Number.isFinite(y)) return direction * (x - y)
      if (Number.isFinite(x) !== Number.isFinite(y)) return Number.isFinite(x) ? -1 : 1
    }
    return direction * collator.compare(a, b)
  })
}

export function duration(seconds: number) {
  const rounded = Math.ceil(seconds)
  return Math.floor(rounded / 60) + ' ' + t('min') + ' ' + rounded % 60 + ' ' + t('sec')
}
