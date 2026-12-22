import { setupFormatMode } from './format-mode'
import { plain } from './document'
import { setupLibrary } from './library'
import { exportNotes } from './export'
import { run } from './panel'
import { setupNoteTools } from './note-tools'
import { t, quantity } from './i18n'
import { setupCleanup } from './cleanup'
import { Notes, autosaveOn } from './notes'
import { setupSidebar } from './sidebar'
import { sharedNoteKey } from './site'
import { setupToolbar } from './toolbar'

const editor = document.querySelector<HTMLTextAreaElement>('#note')!
const status = document.querySelector<HTMLElement>('#status')!
const count = document.querySelector<HTMLElement>('#count')!
const backup = document.querySelector<HTMLButtonElement>('#backup')!
const addNote = document.querySelector<HTMLButtonElement>('#new-note')!
const enterFocus = document.querySelector<HTMLButtonElement>('#enter-focus')!
const exitFocus = document.querySelector<HTMLButtonElement>('#exit-focus')!

if (/^(Mac|iPhone|iPad|iPod)/.test(navigator.platform)) {
  addNote.querySelector('kbd')!.textContent = 'Cmd Enter'
}

const notes = new Notes(id => {
  if (notes.active?.id === id) renderStatus()
  toolbar.update(notes.active?.id !== notes.placeholder, notes.deleting)
  editor.readOnly = notes.deleting || notes.locked
  addNote.disabled = !notes.canCreate || notes.deleting
  library.update()
  tools.update()
  format.update()
  backup.disabled = notes.deleting || !!notes.placeholder
})
const toolbar = setupToolbar(editor, showStatus, createNote)
setupCleanup(editor, createNote, () => {
  edit(editor.value)
  notes.flush()
})
const sidebar = setupSidebar(id => {
  notes.select(id)
  renderSelection()
  sidebar.close()
  editor.focus()
}, id => {
  const note = notes.togglePin(id)
  if (note) sidebar.update(note)
}, deleteNote)

const library = setupLibrary(notes, sidebar, renderSelection, edit, toolbar.closeMenu, createNote)

const format = setupFormatMode(notes, editor, toolbar.closeMenu, text => edit(text, true))

const tools = setupNoteTools(notes, editor, toolbar.closeMenu, () => {
  sidebar.resetSearch()
  sidebar.update(notes.active!)
  renderSelection()
}, edit, createNote)

backup.addEventListener('click', () => run(() => exportNotes(notes)))

function showStatus(message: string) {
  if (status.textContent !== message) status.textContent = message
  status.toggleAttribute('data-autosave', message === autosaveOn)
}

function renderStatus() {
  if (notes.status) showStatus(notes.status)
}

function renderEditor() {
  library.update()
  tools.update()
  backup.disabled = notes.deleting || !!notes.placeholder
  const text = editor.value
  const words = text.match(/\S+/gu)?.length ?? 0
  const characters = Array.from(text).length
  count.textContent = quantity(words, 'word') + ' · ' + quantity(characters, 'character')
  toolbar.update(notes.active?.id !== notes.placeholder, notes.deleting)
  format.update()
}

function renderSelection() {
  const note = notes.active!
  editor.spellcheck = !note.encrypted
  format.render()
  editor.readOnly = notes.deleting || notes.locked
  sidebar.select(note.id)
  renderStatus()
  renderEditor()
}

function edit(text: string, richInput = false) {
  notes.edit(text, library.folder)
  const note = notes.active!
  if (richInput) editor.value = plain(text)
  else if (format.active || editor.value !== text) format.render()
  sidebar.update(note)
  sidebar.select(note.id)
  renderStatus()
  renderEditor()
}

editor.addEventListener('input', () => edit(editor.value))

function createNote(text?: string) {
  sidebar.resetSearch()
  notes.create(text, library.folder)
  const note = notes.active!
  if (note.id !== notes.placeholder) sidebar.update(note)
  renderSelection()
  sidebar.close()
  editor.focus()
}

addNote.addEventListener('click', () => createNote())

function setFocusMode(enabled: boolean) {
  document.documentElement.toggleAttribute('data-focus-mode', enabled)
  exitFocus.hidden = !enabled
  if (enabled) {
    renderStatus()
    editor.focus()
  } else {
    notes.flush()
    enterFocus.focus()
  }
}

enterFocus.addEventListener('click', () => setFocusMode(true))
exitFocus.addEventListener('click', () => setFocusMode(false))
document.addEventListener('keydown', event => {
  if (event.isComposing || event.defaultPrevented || editor.disabled || notes.deleting || document.querySelector('dialog[open]')) return
  const key = event.key.toLowerCase()
  if (event.ctrlKey || event.metaKey) {
    if (!event.shiftKey && event.altKey && event.code === 'KeyZ') {
      event.preventDefault()
      if (!event.repeat) library.undo()
    } else if (!event.altKey && !event.shiftKey && key === 's') {
      event.preventDefault()
      notes.flush()
      void notes.readyToLeave().then(saved => saved ? showStatus(t('Saved')) : renderStatus())
    } else if (!event.altKey && !event.shiftKey && key === 'k') {
      event.preventDefault()
      if (!exitFocus.hidden) setFocusMode(false)
      document.getElementById('toggle-search')!.click()
    } else if (event.altKey && !event.shiftKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault()
      const ids = sidebar.visible()
      if (!ids.length) return
      const current = ids.indexOf(notes.active!.id)
      const step = event.key === 'ArrowUp' ? -1 : 1
      notes.select(ids[current < 0 ? 0 : (current + step + ids.length) % ids.length])
      renderSelection()
      sidebar.close()
      editor.focus()
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !addNote.disabled) {
    event.preventDefault()
    if (!event.repeat) createNote()
  }
  if (event.key === 'Escape' && !event.isComposing && !exitFocus.hidden) {
    setFocusMode(false)
  }
})

toolbar.clear.addEventListener('click', () => {
  if (!window.confirm(t('Clear the text in this note?'))) return
  toolbar.closeMenu()
  notes.flush()
  edit('')
  editor.focus()
})

toolbar.remove.addEventListener('click', () => deleteNote(notes.active!.id))

async function deleteNote(id: string) {
  if (!window.confirm(t('Move this note to the recycle bin for 30 days?'))) return
  const result = await notes.remove(id)
  if (!result) {
    showStatus(t('Could not delete this note. Check for changes in other tabs.'))
    return
  }
  library.deleted(result.id)
  sidebar.remove(result.id)
  toolbar.closeMenu()
  if (result.selectionChanged) {
    sidebar.resetSearch()
    const visible = sidebar.visible()
    if (visible.length && !visible.includes(notes.active!.id)) notes.select(visible[0])
    renderSelection()
    editor.focus()
  }
}

document.addEventListener('click', async event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
  if (!link || link.target || link.origin !== location.origin || link.pathname === location.pathname) return
  event.preventDefault()
  if (await notes.readyToLeave() || window.confirm(t('Some notes may be unsaved. Leave this page anyway?'))) {
    location.assign(link.href)
  }
})

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') notes.flush()
})
window.addEventListener('pagehide', () => notes.flush())

async function start() {
  await notes.load()
  sidebar.resetSearch()
  library.init()
  editor.disabled = false
  enterFocus.disabled = false
  renderSelection()
  addNote.disabled = !notes.canCreate

  const openSharedNote = () => {
    if (/^#(live|view)=/.test(location.hash)) {
      const hash = location.hash
      if (!document.querySelector('dialog[open]')) run(async () => (await import('./cloud')).openCloud(hash, createNote))
      return
    }
    if (location.hash.startsWith('#locked=')) {
      if (!document.querySelector('dialog[open]')) tools.receive(location.hash.slice(8))
      return
    }
    if (!window.location.hash.startsWith(`#${sharedNoteKey}=`)) return
    const text = new URLSearchParams(window.location.hash.slice(1)).get(sharedNoteKey)
    if (!text) return
    if (notes.deleting || document.querySelector('dialog[open]')) {
      showStatus(t('Reload the link after deletion finishes to open the shared note.'))
      return
    }
    notes.flush()
    createNote(text.replace(/\r\n?/g, '\n'))
    if (notes.canCreate) {
      history.replaceState(history.state, '', window.location.pathname + window.location.search)
    }
  }
  window.addEventListener('hashchange', openSharedNote)
  openSharedNote()
  if (window.location.hash === '#focus') {
    setFocusMode(true)
    history.replaceState(history.state, '', window.location.pathname + window.location.search)
  }
}

void start()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    // Local editing is independent of offline installation.
  })
}
