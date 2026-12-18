import { t, quantity, unitLabel, locale } from './i18n'
import './site'
import { setupCleanupPreview } from './cleanup'
import { convertCase, countWords, duration, sortLines } from './text-tools'
import './tools.css'
import { downloadFile } from './toolbar'

const source = document.querySelector<HTMLTextAreaElement>('#source')!
const feedback = document.querySelector<HTMLElement>('#feedback')!
const hint = feedback.textContent
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const field = (id: string) => document.querySelector<HTMLInputElement | HTMLSelectElement>('#' + id)!
const file = document.querySelector<HTMLInputElement>('#source-file')!
const tool = document.body.dataset.tool
const setups: Record<string, () => () => void> = {
  'text-to-pdf': setupPdf,
  'text-cleaner': setupCleaner,
  'word-counter': () => setupCounter(true),
  'character-counter': () => setupCounter(false),
  'reading-time-calculator': setupTiming,
  'case-converter': setupTransform,
  alphabetizer: setupTransform,
}
const render = setups[tool!]()

function update() {
  feedback.textContent = hint
  button('clear-text').disabled = button('copy-text').disabled = !source.value
  render()
}

source.addEventListener('input', update)
button('open-text').onclick = () => file.click()
file.onchange = async () => {
  const selected = file.files?.[0]
  file.value = ''
  if (!selected) return
  if (!/\.(txt|md)$/i.test(selected.name)) {
    feedback.textContent = t('Choose a .txt or .md file.')
    return
  }
  try {
    const text = await selected.text()
    if (source.value && !confirm(t('Replace your current text with this file?'))) return
    source.value = text
    if (tool === 'text-to-pdf') field('filename').value = selected.name.replace(/\.[^.]+$/, '')
    update()
  } catch {
    feedback.textContent = t('Could not read this file.')
  }
}
button('clear-text').onclick = () => {
  if (!confirm(t('Clear all text?'))) return
  source.value = ''
  update()
  source.focus()
}
button('copy-text').onclick = async () => {
  try {
    await navigator.clipboard.writeText(source.value)
    feedback.textContent = t('Text copied.')
  } catch {
    source.select()
    feedback.textContent = t('Text selected. Use your copy shortcut.')
  }
}
update()

function setupCounter(words: boolean) {
  const target = document.querySelector<HTMLInputElement>('#target')!
  const progress = document.querySelector<HTMLProgressElement>('#progress')!
  const remaining = document.querySelector<HTMLElement>('#remaining')!
  const total = document.querySelector<HTMLElement>('#total')!
  const stats = document.querySelectorAll('dd')
  const segments = new Intl.Segmenter(locale, { granularity: 'grapheme' })
  const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' })
  let count = 0

  function compare() {
    const limit = target.valueAsNumber
    progress.hidden = !target.validity.valid || !limit
    remaining.textContent = ''
    if (progress.hidden) return
    progress.max = limit
    progress.value = count
    const difference = limit - count
    remaining.textContent = difference > 0 ? difference + ' ' + t('remaining')
      : difference === 0 ? (words ? t('Goal reached') : t('At limit'))
      : -difference + ' ' + (words ? t('above goal') : t('over limit'))
  }

  target.oninput = compare
  return () => {
    const text = source.value
    count = words ? countWords(text) : 0
    let nonSpace = 0
    if (!words) {
      for (const item of segments.segment(text)) {
        count++
        if (/\S/u.test(item.segment)) nonSpace++
      }
    }
    showCount(total, count, words ? 'word' : 'character')
    let sentenceCount = 0
    if (words) {
      for (const { segment } of sentences.segment(text)) {
        if (/\S/u.test(segment)) sentenceCount++
      }
    }
    const values = words ? [
      sentenceCount,
      text.trim().split(/\n\s*\n/).filter(Boolean).length,
      Math.ceil(count / 200) + ' ' + t('min'),
      Math.ceil(count / 150) + ' ' + t('min'),
    ] : [
      nonSpace, text.match(/\n/g)?.length ?? 0, new Blob([text]).size, text.length,
    ]
    stats.forEach((node, index) => node.textContent = values[index].toLocaleString())
    compare()
  }
}

function setupPdf() {
  const save = button('export')
  let busy = false
  const refresh = () => {
    save.disabled = busy || !source.value.trim()
    source.style.fontFamily = field('font').value
    source.style.fontSize = field('size').value + 'pt'
  }
  field('font').onchange = field('size').onchange = refresh
  save.onclick = async () => {
    const text = source.value
    const options = {
      paper: field('paper').value, margin: Number(field('margin').value),
      font: field('font').value, fontSize: Number(field('size').value),
    }
    const name = field('filename').value.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]/g, '-') || t('document')
    busy = true
    refresh()
    save.textContent = t('Creating PDF…')
    try {
      const { createNotePdf } = await import('./pdf')
      downloadFile(await createNotePdf(text, options), name + '.pdf')
    } catch {
      feedback.textContent = t('Could not create the PDF. Try a shorter document or reload after copying your text.')
    } finally {
      busy = false
      save.textContent = t('Download PDF')
      refresh()
    }
  }
  return refresh
}

function showCount(total: HTMLElement, count: number, unit: 'word' | 'character') {
  total.textContent = count.toLocaleString(locale)
  total.nextSibling!.textContent = ' ' + unitLabel(count, unit)
}

function setupTransform() {
  const restore = button('restore')
  const actions = document.querySelectorAll<HTMLButtonElement>('[data-case], #sort')
  let original = ''
  function display(text: string, message: string) {
    source.value = text
    restore.disabled = text === original
    feedback.textContent = message
  }
  restore.onclick = () => display(original, t('Original text restored.'))
  actions.forEach(action => {
    action.onclick = () => {
      const mode = action.dataset.case
      if (mode) {
        display(convertCase(original, mode), t('Converted from the original text. Choose Copy to use it.'))
      } else {
        const checked = (id: string) => document.querySelector<HTMLInputElement>('#' + id)!.checked
        const lines = sortLines(original, field('order').value, checked('sensitive'), checked('unique'))
        display(lines.join('\n'), lines.length + ' ' + (lines.length === 1 ? t('item in the list.') : t('items in the list.')))
      }
    }
  })
  return () => {
    original = source.value
    restore.disabled = true
    actions.forEach(action => action.disabled = !original.trim())
  }
}

function setupTiming() {
  const input = (id: string) => document.querySelector<HTMLInputElement>('#' + id)!
  const output = (id: string, value: string) => document.getElementById(id)!.textContent = value
  const total = document.getElementById('total')!
  let count = 0
  function calculate() {
    const [read, speak, pauses, minutes] = ['reading', 'speaking', 'pauses', 'minutes'].map(id => {
      const control = input(id)
      return control.validity.valid ? control.valueAsNumber : NaN
    })
    const speech = count * 60 / speak
    const format = (seconds: number) => Number.isFinite(seconds) ? duration(seconds) : '—'
    output('read-time', format(count * 60 / read))
    output('speech-time', format(speech))
    output('presentation-time', format(speech + pauses))
    const available = Math.max(0, minutes * 60 - pauses)
    const budget = Math.floor(available * speak / 60 + 1e-9)
    output('budget', Number.isFinite(budget)
      ? quantity(budget, 'word') + ' ' + t('after pauses')
      : t('Enter a valid speaking speed, pause length and time.'))
  }
  document.querySelector('.tool-panel')!.addEventListener('input', calculate)
  return () => {
    count = countWords(source.value)
    showCount(total, count, 'word')
    calculate()
  }
}

function setupCleaner() {
  const panel = document.querySelector<HTMLElement>('.cleaner-panel')!
  const { refresh, apply } = setupCleanupPreview(panel, () => source.value)
  const restore = button('restore')
  let original = ''

  function display(text: string) {
    source.value = text
    restore.disabled = text === original
    feedback.textContent = restore.disabled ? t('Original text restored.') : t('Changes applied. Copy the text or choose another action.')
    refresh()
  }

  panel.onchange = refresh
  apply.onclick = () => display(refresh())
  restore.onclick = () => display(original)
  return () => {
    original = source.value
    restore.disabled = true
    refresh()
  }
}
