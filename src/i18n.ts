export const locale = document.documentElement.lang
const translations: Record<string, string> = JSON.parse(document.getElementById('messages')?.textContent || '{}')

export function t(message: string) {
  return translations[message] ?? message
}

type Unit = 'word' | 'character'

export function unitLabel(count: number, unit: Unit) {
  return t(count === 1 ? unit : unit + 's')
}

export function quantity(count: number, unit: Unit) {
  return count.toLocaleString(locale) + ' ' + unitLabel(count, unit)
}
