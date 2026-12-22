import * as Y from 'yjs'
import { QuillBinding } from 'y-quill'
import { body, button, dialog, hint, panel } from './panel'
import { decode, derive, encode, seal, unseal, type Secret } from './protection'
import { plain, unpack, validate } from './document'
import { richEditor } from './rich'
import { t, locale } from './i18n'

type Link = { key: string; pass: string; live: boolean }
type Saved = Link & { name: string; expires: number; owner?: string }
type Response = { key: string; owner: string; payload?: string; expires: number; revision: number; live: number }
type Save = (text: string) => void
const prefix = 'onp.cloud.'
const unavailable = t('This link has expired or is unavailable.')
const failed = t('Could not sync. Keep this window open to retry.')
const oversize = t('Too large to sync. Remove images or save a local copy.')
const expires = (seconds: number) => new Date(seconds * 1000).toLocaleString(locale)
const linkFor = (item: Link) => location.origin + location.pathname + '#' + (item.live ? 'live' : 'view') + '=' + item.key + '.' + item.pass

class ApiError extends Error {
  constructor(public status: number) { super(String(status)) }
}
async function api(action: string, params: Record<string, unknown>): Promise<Response> {
  const data = JSON.stringify({ action, ...params })
  if (data.length > 4194304) throw new ApiError(413)
  const response = await fetch('/notes.php', {
    method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json' }, body: data, signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw new ApiError(response.status)
  return response.json()
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return unavailable
    if (error.status === 413) return oversize
  }
  return failed
}

function remember(link: Link, name: string, expires: number, owner?: string) {
  try {
    const existing = JSON.parse(localStorage.getItem(prefix + link.key) || '{}')
    const saved: Saved = { ...link, expires, name: name.trim().split('\n')[0].slice(0, 55) || t('New note'), owner: owner ?? existing.owner }
    localStorage.setItem(prefix + link.key, JSON.stringify(saved))
  } catch { /* The edit link still works without a local bookmark. */ }
}

function showLink(link: Link) {
  const input = document.createElement('input')
  input.readOnly = true
  input.value = linkFor(link)
  input.setAttribute('aria-label', t('Share as a link'))
  input.onclick = () => input.select()
  body.append(input)
  const copy = button(t('Copy link'), async () => {
    try {
      await navigator.clipboard.writeText(input.value)
      copy.textContent = t('Copied')
    } catch { input.select() }
  })
  return { input, copy }
}

function newDocument(value: string) {
  const doc = new Y.Doc()
  doc.getText('content').applyDelta(unpack(value) ?? [{ insert: value + '\n' }], { sanitize: false })
  return doc
}

function payload(doc: Y.Doc, secret: Secret) {
  return seal(encode(Y.encodeStateAsUpdate(doc)), secret)
}

async function apply(doc: Y.Doc, encrypted: string, secret: Secret) {
  const bytes = decode(await unseal(encrypted, secret))
  const check = new Y.Doc()
  Y.applyUpdate(check, bytes)
  validate(check.getText('content').toDelta())
  check.destroy()
  Y.applyUpdate(doc, bytes, 'remote')
}

export async function publish(text: string, ttl: number, save: Save) {
  const pass = encode(crypto.getRandomValues(new Uint8Array(32)))
  const secret = await derive(pass)
  const live = ttl === 0
  const doc = newDocument(text)
  try {
    const encrypted = live ? await payload(doc, secret) : await seal(text, secret)
    const response = await api('create', { ttl, payload: encrypted })
    const link = { key: response.key, pass, live }
    remember(link, plain(text), response.expires, response.owner)
    if (live) return workspace(doc, link, secret, response.revision, save, true)
    doc.destroy()
    panel(t('Expiring link'))
    hint(t('Anyone with this link can save a copy. Access ends on') + ' ' + expires(response.expires))
    showLink(link)
  } catch (error) {
    doc.destroy()
    alert(errorText(error))
  }
}

export async function openCloud(hash: string, save: Save) {
  const parts = /^#(view|live)=([a-f0-9]{64})\.([\w-]{43})$/.exec(hash)
  if (!parts) return alert(unavailable)
  const link = { key: parts[2], pass: parts[3], live: parts[1] === 'live' }
  try {
    const response = await api('read', { key: link.key })
    if (!response.payload || !!response.live !== link.live) throw new ApiError(404)
    const secret = await derive(link.pass, response.payload.split('.')[1])
    if (link.live) {
      const doc = new Y.Doc()
      await apply(doc, response.payload, secret)
      workspace(doc, link, secret, response.revision, save, false)
      remember(link, doc.getText('content').toString(), response.expires)
    } else {
      const text = await unseal(response.payload, secret)
      panel(t('Expiring link'))
      dialog.classList.add('wide')
      hint(t('Access ends on') + ' ' + expires(response.expires))
      const host = document.createElement('div')
      body.append(host)
      const editor = richEditor(host, text)
      host.querySelector('.format-bar')!.remove()
      editor.quill.disable()
      button(t('Save a local copy'), () => { dialog.close(); save(text) }, true)
    }
    if (location.hash === hash) history.replaceState(history.state, '', location.pathname + location.search)
  } catch (error) { alert(error instanceof ApiError ? errorText(error) : unavailable) }
}

export function cloudList(save: Save) {
  panel(t('Cloud notes and links'))
  hint(t('Cloud notes expire after 90 days without edits. Anyone with an edit link can make changes.'))
  const items: Saved[] = Object.keys(localStorage).filter(key => key.startsWith(prefix))
    .map(key => JSON.parse(localStorage.getItem(key)!))
  if (!items.length) hint(t('Empty'))
  for (const item of items) {
    const row = document.createElement('div')
    row.className = 'library-line cloud-item'
    const open = button(item.name, () => openCloud(new URL(linkFor(item)).hash, save))
    const options = button('…', () => {
      panel(item.name)
      hint((item.live ? t('Cloud note') : t('Expiring link')) + ' · ' + expires(item.expires))
      showLink(item)
      if (item.owner) button(t('Delete from server'), async () => {
        if (!confirm(t('End access for everyone?'))) return
        try { await api('delete', { key: item.key, owner: item.owner }) }
        catch (error) { if (!(error instanceof ApiError && error.status === 404)) throw error }
        localStorage.removeItem(prefix + item.key)
        cloudList(save)
      })
      button(t('Forget on this device'), () => {
        localStorage.removeItem(prefix + item.key)
        cloudList(save)
      })
      button(t('Back'), () => cloudList(save))
    })
    options.setAttribute('aria-label', t('Manage notes') + ' · ' + item.name)
    row.append(open, options)
    body.append(row)
  }
}

function workspace(doc: Y.Doc, link: Link, secret: Secret, revision: number, save: Save, invite: boolean) {
  panel(t('Cloud note'))
  dialog.classList.add('wide')
  const host = document.createElement('div')
  const status = document.createElement('p')
  status.role = 'status'
  const actions = document.createElement('div')
  actions.className = 'cloud-actions'
  body.append(host, status, actions)
  const { quill, value } = richEditor(host)
  const binding = new QuillBinding(doc.getText('content'), quill)
  quill.history.clear()
  const inviteButton = button(t('Share edit link'), () => invitation(!invite))
  const local = button(t('Save a local copy'), () => {
    const text = value()
    dialog.close()
    save(text)
  })
  actions.append(inviteButton, local)
  const warning = document.createElement('p')
  warning.textContent = t('Anyone with this link can edit this cloud note.')
  body.append(warning)
  const { input, copy } = showLink(link)
  function invitation(open: boolean) {
    invite = open
    warning.hidden = input.hidden = copy.hidden = !open
    if (open) input.select()
  }
  invitation(invite)
  let dirty = false
  let dirtyTimer = false
  let stopped = false
  let polling = false
  let timer: ReturnType<typeof setTimeout>
  let changes = 0
  status.textContent = t('Synced')
  function schedule(delay: number) {
    clearTimeout(timer)
    if (!stopped) timer = setTimeout(sync, delay)
  }
  doc.on('update', (_update: Uint8Array, origin: unknown) => {
    if (origin === 'remote') return
    dirty = true
    changes++
    status.textContent = t('Syncing…')
    if (!polling && !dirtyTimer) { dirtyTimer = true; schedule(250) }
  })
  async function sync() {
    if (polling || stopped) return
    dirtyTimer = false
    polling = true
    let delay = document.hidden ? 10000 : 950
    try {
      if (dirty) {
        const before = changes
        const response = await api('write', { key: link.key, revision, payload: await payload(doc, secret) })
        if (stopped) return
        revision = response.revision
        dirty = before !== changes
        remember(link, quill.getText(), response.expires)
      } else await pull()
      if (dirty) delay = 150
      status.textContent = dirty ? t('Syncing…') : t('Synced')
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try { await pull(); delay = 100 }
        catch (failure) { status.textContent = errorText(failure); delay = 5000 }
      } else {
        status.textContent = errorText(error)
        delay = 5000
      }
    } finally {
      polling = false
      schedule(delay)
    }
  }
  async function pull() {
    const response = await api('read', { key: link.key, revision })
    if (stopped || !response.payload) return
    await apply(doc, response.payload, secret)
    if (stopped) return
    revision = response.revision
    remember(link, quill.getText(), response.expires)
  }
  const unload = (event: BeforeUnloadEvent) => {
    if (dirty) { event.preventDefault(); event.returnValue = true }
  }
  const cancel = (event: Event) => {
    if (dirty && !confirm(t('Close without syncing pending changes?'))) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }
  const close = document.getElementById('library-close')!
  close.addEventListener('click', cancel, true)
  dialog.addEventListener('cancel', cancel, true)
  window.addEventListener('beforeunload', unload)
  dialog.addEventListener('close', () => {
    stopped = true
    clearTimeout(timer)
    close.removeEventListener('click', cancel, true)
    dialog.removeEventListener('cancel', cancel, true)
    window.removeEventListener('beforeunload', unload)
    binding.destroy()
    doc.destroy()
  }, { once: true })
  schedule(950)
}
