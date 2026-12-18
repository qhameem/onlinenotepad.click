import { t } from './i18n'
const clutter = /^(?:skip to (?:main )?content|open menu|menu|advertisements?|sponsored content|accept (?:all )?cookies|reject (?:all )?cookies|manage (?:cookie )?preferences|cookie settings|sign (?:in|up)|log in|subscribe(?: now| to our newsletter)?|share (?:this (?:post|article)|on (?:facebook|twitter|linkedin))|follow us|related (?:posts|articles)|read more|back to top|privacy policy|terms of (?:use|service)|©.*all rights reserved)[.!]?$/i
const month = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)'
const day = '\\d{1,2}(?:st|nd|rd|th)?'
const patterns = {
  email: /[\w.%+-]{1,64}@[\w-]+(?:\.[\w-]+)+/gi,
  url: /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi,
  date: new RegExp(`\\b(?:\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|(?:${month}\\.? +${day}|${day} +${month}\\.?)(?:,? +\\d{4})?)\\b`, 'gi'),
  phone: /(?<![\w])(?:\+?\d{1,3}[ .-]?)?(?:\(\d{2,4}\)|\d{2,4})[ .-]?\d{2,4}[ .-]?\d{3,6}\b/g,
}

function extract(text: string, type: string) {
  const results = new Set<string>()
  for (const [kind, pattern] of Object.entries(patterns)) {
    if (type !== 'all' && type !== kind) continue
    for (const [match] of text.matchAll(pattern)) {
      if (kind === 'phone') {
        const digits = match.replace(/\D/g, '').length
        if (digits < 7 || digits > 15 || match.match(patterns.date)?.includes(match)) continue
      }
      let value = match
      if (kind === 'url') {
        value = value.replace(/[.,;:!?]+$/, '')
        if (!value.includes('(')) value = value.replace(/\)+$/, '')
      }
      results.add(value)
    }
  }
  return [...results].join('\n')
}

function clean(text: string, action: string, option: string) {
  switch (action) {
    case 'spaces':
      return text.replace(/[ \t\u00a0]+/g, ' ').replace(/^ | $/gm, '')
    case 'breaks':
      return text.split(/\n(?:[ \t]*\n)+/).map(p => p.replace(/[ \t]*\n[ \t]*/g, ' ')).join('\n\n')
    case 'duplicates': {
      const seen = new Set<string>()
      return text.split('\n').filter(line => {
        const key = line.trim()
        if (!key) return true
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }).join('\n')
    }
    case 'web':
      return text.split('\n').filter(line => !clutter.test(line.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    case 'caps':
      return text.replace(/(^|[.!?]\s+)([\s"'“‘(]*)(\p{Ll})/gmu, (_, start, quote, letter) => start + quote + letter.toUpperCase())
    case 'extract':
      return extract(text, option)
    case 'list': {
      const separator = option === 'lines' ? /\n/ : /[\n;,]/
      return text.split(separator).map(item => item.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, ''))
        .filter(Boolean).map(item => '• ' + item).join('\n')
    }
    default: throw new Error('Unknown cleanup action')
  }
}

export function setupCleanupPreview(root: HTMLElement, getInput: () => string) {
  const action = root.querySelector<HTMLSelectElement>('#cleanup-action')!
  const extractType = root.querySelector<HTMLSelectElement>('#extract-type')!
  const separator = root.querySelector<HTMLSelectElement>('#list-separator')!
  const preview = root.querySelector('pre')!
  const message = root.querySelector<HTMLElement>('[role=status]')!
  const apply = root.querySelector<HTMLButtonElement>('#apply-cleanup')!
  function refresh() {
    extractType.closest('label')!.hidden = action.value !== 'extract'
    separator.closest('label')!.hidden = action.value !== 'list'
    const input = getInput()
    const result = clean(input, action.value, action.value === 'list' ? separator.value : extractType.value)
    preview.textContent = result
    apply.disabled = !result.trim() || result === input
    message.textContent = !input ? action.selectedOptions[0].dataset.hint!
      : !result.trim() ? t('No text to keep. Try another option.')
      : result === input ? t('No changes needed.') : action.selectedOptions[0].dataset.hint!
    return result
  }
  return { refresh, apply, preview }
}

export function setupCleanup(editor: HTMLTextAreaElement, createNote: (text: string) => void, commit: () => void) {
  const trigger = document.querySelector<HTMLButtonElement>('#cleanup')!
  const dialog = document.querySelector<HTMLDialogElement>('#cleanup-dialog')!
  const save = dialog.querySelector<HTMLButtonElement>('#new-cleanup')!
  let start = 0
  let end = 0
  let original = ''
  let result = ''

  const { refresh, apply, preview } = setupCleanupPreview(dialog, () => original.slice(start, end))
  function updatePreview() {
    result = refresh()
    save.disabled = !result.trim()
  }

  trigger.onclick = () => {
    original = editor.value
    start = editor.selectionStart
    end = editor.selectionEnd
    const selected = start !== end
    if (!selected) {
      start = 0
      end = original.length
    }
    apply.textContent = selected ? t('Replace selection') : t('Replace note')
    updatePreview()
    dialog.showModal()
  }
  dialog.onchange = updatePreview
  dialog.onkeydown = e => e.stopPropagation()
  dialog.onclose = () => {
    preview.textContent = result = original = ''
  }
  dialog.querySelector('form')!.onsubmit = e => {
    e.preventDefault()
    dialog.close()
    if (e.submitter === save) {
      createNote(result)
    } else if (e.submitter === apply && !apply.disabled && editor.value === original && !editor.readOnly) {
      editor.focus()
      editor.setRangeText(result, start, end, 'select')
      commit()
    }
  }
  return trigger
}
