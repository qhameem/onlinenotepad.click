import { t } from './i18n'
import { body, button, dialog, hint, panel, run } from './panel'
import { derive, openProtected, seal, validEnvelope } from './protection'
import type { Notes } from './notes'
import { sharedNoteKey } from './site'

function field(label: string, type = 'text', creating = false) {
  const input = document.createElement('input')
  input.type = type
  input.placeholder = label
  input.setAttribute('aria-label', label)
  input.autocomplete = type === 'password' ? creating ? 'new-password' : 'current-password' : 'off'
  body.append(input)
  return input
}

function password(label: string, creating: boolean, submit: (value: string) => Promise<void>) {
  panel(label)
  if (creating) hint(t('Use at least 12 characters. Forgotten passwords cannot be recovered.'))
  const first = field(t('Password'), 'password', creating)
  const second = creating ? field(t('Confirm password'), 'password', true) : null
  const error = document.createElement('p')
  error.role = 'alert'
  body.append(error)
  const action = button(label, async () => {
    if (second && (first.value.length < 12 || first.value !== second.value)) {
      error.textContent = t('Enter matching passwords of at least 12 characters.')
      return
    }
    action.disabled = true
    try {
      await submit(first.value)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'OperationError') {
        error.textContent = t('Incorrect password or damaged note.')
        first.select()
      } else throw e
    } finally {
      action.disabled = false
    }
  }, true)
  for (const input of [first, second]) {
    if (input) input.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        if (second && input === first) second.focus()
        else action.click()
      }
    }
  }
  first.focus()
}

async function shareLink(text: string, secret?: string) {
  const url = new URL(location.pathname, location.origin)
  url.hash = secret ? 'locked=' + await seal(text, await derive(secret)) :
    new URLSearchParams([[sharedNoteKey, text]]).toString()
  panel(t('Share as a link'))
  if (url.href.length > 32000) return hint(t('This note is too long to share as a link. Download a copy instead.'))
  hint(secret ? t('Send the password separately.') : t('Anyone with the link or QR code can read this copy.'))
  const link = field(t('Share as a link'))
  link.readOnly = true
  link.value = url.href
  link.onclick = () => link.select()
  const copy = button(t('Copy link'), async () => {
    try {
      await navigator.clipboard.writeText(url.href)
      copy.textContent = t('Copied')
    } catch {
      link.select()
      hint(t('Text selected. Use your copy shortcut.'))
    }
  }, true)
  if (url.href.length > 2300) return hint(t('Too long for a QR code. Copy the link instead.'))
  button(t('Show QR code'), async () => {
    const { default: qr } = await import('qrcode')
    const canvas = await qr.toCanvas(url.href, { width: 640, errorCorrectionLevel: 'M' })
    canvas.setAttribute('aria-label', t('Show QR code'))
    body.lastElementChild!.replaceWith(canvas)
    canvas.scrollIntoView({ block: 'nearest' })
  })
}

async function markdown(text: string) {
  const { default: MarkdownIt } = await import('markdown-it')
  const md = new MarkdownIt({ html: false })
  // Preview text locally without fetching embedded resources.
  md.renderer.rules.image = (tokens, index) => md.utils.escapeHtml(tokens[index].content)
  md.renderer.rules.link_open = () => '<span class="md-link">'
  md.renderer.rules.link_close = () => '</span>'
  panel(t('Markdown preview'))
  dialog.classList.add('wide')
  const article = document.createElement('article')
  article.className = 'markdown'
  article.innerHTML = md.render(text)
  body.append(article)
}

function findReplace(editor: HTMLTextAreaElement, apply: (text: string) => void) {
  panel(t('Find and replace'))
  const find = field(t('Find'))
  const replacement = field(t('Replace with'))
  const match = document.createElement('p')
  match.role = 'status'
  const preview = document.createElement('pre')
  body.append(match, preview)
  let index = 0
  let offsets: number[] = []
  function show() {
    const start = offsets[index]
    match.textContent = offsets.length ? (index + 1) + ' / ' + offsets.length : find.value ? t('No matches') : ''
    preview.hidden = !offsets.length
    preview.replaceChildren()
    if (offsets.length) {
      const mark = document.createElement('mark')
      mark.textContent = find.value
      const end = start + find.value.length
      preview.append(editor.value.slice(Math.max(0, start - 70), start), mark, editor.value.slice(end, end + 70))
    }
    for (const action of actions) action.disabled = !offsets.length
  }
  function scan(from = 0) {
    offsets = []
    const term = find.value
    const source = editor.value
    if (term) {
      for (let at = source.indexOf(term); at >= 0; at = source.indexOf(term, at + term.length)) offsets.push(at)
    }
    index = Math.max(0, offsets.findIndex(n => n >= from))
    show()
  }
  const actions = [
    button(t('Next match'), () => { index = (index + 1) % offsets.length; show() }),
    button(t('Replace'), () => {
      const start = offsets[index]
      apply(editor.value.slice(0, start) + replacement.value + editor.value.slice(start + find.value.length))
      scan(start + replacement.value.length)
    }),
    button(t('Replace all'), () => {
      apply(editor.value.replaceAll(find.value, () => replacement.value))
      scan()
    }, true),
  ]
  find.value = editor.value.slice(editor.selectionStart, editor.selectionEnd).split('\n')[0]
  find.oninput = () => scan()
  find.onkeydown = e => { if (e.key === 'Enter') actions[0].click() }
  scan()
  find.select()
  find.focus()
}

export function setupNoteTools(notes: Notes, editor: HTMLTextAreaElement, close: () => void,
  refresh: () => void, edit: (text: string) => void, create: (text: string) => void) {
  const control = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
  const protect = control('protect')
  const unlock = control('unlock')
  const find = control('find')
  const preview = control('markdown')
  const finish = () => { dialog.close(); refresh() }
  unlock.onclick = () => password(t('Unlock'), false, async value => {
    await notes.unlock(value)
    finish()
    editor.focus()
  })
  protect.onclick = () => {
    close()
    if (notes.locked) return unlock.click()
    if (!notes.active!.encrypted) {
      password(t('Protect note'), true, async value => {
        await notes.changeProtection(value)
        finish()
        if (!notes.locked) editor.focus()
      })
      return
    }
    panel(t('Protected note'))
    button(t('Lock now'), async () => { await notes.lock(); finish() }, true)
    button(t('Remove password'), async () => {
      if (!confirm(t('Remove protection from this note and its history?'))) return
      await notes.changeProtection()
      finish()
    })
  }
  control('share').onclick = () => {
    panel(t('Share as a link'))
    const text = notes.text
    if (!notes.active!.encrypted) button(t('Link or QR code'), () => shareLink(text))
    button(t('Password-protected link or QR code'), () =>
      password(t('Create protected link'), true, value => shareLink(text, value)))
    if (!notes.active!.encrypted) {
      const publish = async (ttl: number) => (await import('./cloud')).publish(text, ttl, create)
      button(t('Cloud sync and collaboration'), () => {
        panel(t('Cloud sync and collaboration'))
        hint(t('Create a separate synced copy. Your local note stays unchanged.'))
        hint(t('Cloud notes expire after 90 days without edits. Anyone with an edit link can make changes.'))
        button(t('Create cloud note'), () => publish(0), true)
      })
      button(t('Expiring link'), () => {
        panel(t('Expiring link'))
        hint(t('Host an encrypted snapshot. Anyone with the link can save a copy before it expires.'))
        button(t('1 hour'), () => publish(3600))
        button(t('1 day'), () => publish(86400))
        button(t('7 days'), () => publish(604800))
      })
    }
  }
  find.onclick = () => {
    close()
    findReplace(editor, text => {
      notes.flush()
      edit(text)
      notes.flush()
    })
  }
  preview.onclick = () => { close(); run(() => markdown(editor.value)) }
  return {
    receive(value: string) {
      if (!validEnvelope(value) || value.length > 32000) return alert(t('Incorrect password or damaged note.'))
      password(t('Unlock'), false, async password => {
        const session = await openProtected(value, password)
        await notes.receive(value, session)
        history.replaceState(history.state, '', location.pathname + location.search)
        finish()
      })
    },
    update() {
      unlock.hidden = !notes.locked
      editor.hidden = notes.locked
      protect.disabled = !notes.canCreate || notes.deleting
      protect.querySelector('span')!.textContent = notes.locked ? t('Unlock') :
        notes.active?.encrypted ? t('Protected note') : t('Protect note')
      find.disabled = preview.disabled = notes.deleting || !editor.value
      control('new-cleanup').hidden = !!notes.active?.encrypted
    },
  }
}
