import './site'
import './tools.css'
import { downloadFile } from './toolbar'

const source = document.querySelector<HTMLTextAreaElement>('#source')!
const feedback = document.querySelector<HTMLElement>('#feedback')!
const hint = feedback.textContent
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const field = (id: string) => document.querySelector<HTMLInputElement | HTMLSelectElement>('#' + id)!
const file = document.querySelector<HTMLInputElement>('#source-file')!
const tool = document.body.dataset.tool
const render = tool === 'text-to-pdf' ? setupPdf() : setupCounter(tool === 'word-counter')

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
    feedback.textContent = 'Choose a TXT or Markdown file.'
    return
  }
  try {
    const text = await selected.text()
    if (source.value && !confirm('Replace your current text with this file?')) return
    source.value = text
    if (tool === 'text-to-pdf') field('filename').value = selected.name.replace(/\.[^.]+$/, '')
    update()
  } catch {
    feedback.textContent = 'Could not read this file.'
  }
}
button('clear-text').onclick = () => {
  if (!confirm('Clear all text?')) return
  source.value = ''
  update()
  source.focus()
}
button('copy-text').onclick = async () => {
  try {
    await navigator.clipboard.writeText(source.value)
    feedback.textContent = 'Text copied.'
  } catch {
    source.select()
    feedback.textContent = 'Copy the selected text using your device’s copy command.'
  }
}
update()

function setupCounter(words: boolean) {
  const target = document.querySelector<HTMLInputElement>('#target')!
  const progress = document.querySelector<HTMLProgressElement>('#progress')!
  const remaining = document.querySelector<HTMLElement>('#remaining')!
  const total = document.querySelector<HTMLElement>('#total')!
  const stats = document.querySelectorAll('dd')
  const segments = new Intl.Segmenter(undefined, { granularity: words ? 'word' : 'grapheme' })
  const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' })
  let count = 0

  function compare() {
    const limit = target.valueAsNumber
    progress.hidden = !target.validity.valid || !limit
    remaining.textContent = ''
    if (progress.hidden) return
    progress.max = limit
    progress.value = count
    const difference = limit - count
    remaining.textContent = difference > 0 ? difference + ' remaining'
      : difference === 0 ? (words ? 'Goal reached' : 'At limit')
      : -difference + (words ? ' above goal' : ' over limit')
  }

  target.oninput = compare
  return () => {
    const text = source.value
    count = 0
    let nonSpace = 0
    for (const item of segments.segment(text)) {
      if (words && !item.isWordLike) continue
      count++
      if (!words && /\S/u.test(item.segment)) nonSpace++
    }
    total.textContent = count.toLocaleString()
    total.nextSibling!.textContent = ' ' + (words ? 'word' : 'character') + (count === 1 ? '' : 's')
    let sentenceCount = 0
    if (words) {
      for (const { segment } of sentences.segment(text)) {
        if (/\S/u.test(segment)) sentenceCount++
      }
    }
    const values = words ? [
      sentenceCount,
      text.trim().split(/\n\s*\n/).filter(Boolean).length,
      Math.ceil(count / 200) + ' min',
      Math.ceil(count / 150) + ' min',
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
    const name = field('filename').value.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]/g, '-') || 'document'
    busy = true
    refresh()
    save.textContent = 'Creating PDF…'
    try {
      const { createNotePdf } = await import('./pdf')
      downloadFile(await createNotePdf(text, options), name + '.pdf')
    } catch {
      feedback.textContent = 'Could not create the PDF. Try a shorter document or reload after copying your text.'
    } finally {
      busy = false
      save.textContent = 'Download PDF'
      refresh()
    }
  }
  return refresh
}
