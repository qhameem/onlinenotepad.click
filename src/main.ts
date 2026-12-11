import './style.css'
import { Notes, autosaveOn } from './notes'
import { setupSidebar } from './sidebar'
import { setupToolbar } from './toolbar'

const editor = document.querySelector<HTMLTextAreaElement>('#note')!
const status = document.querySelector<HTMLElement>('#status')!
const count = document.querySelector<HTMLElement>('#count')!
const addNote = document.querySelector<HTMLButtonElement>('#new-note')!

const notes = new Notes(id => {
  if (notes.active?.id === id) renderStatus()
  toolbar.update(notes.active?.id !== notes.placeholder, notes.deleting)
  editor.readOnly = notes.deleting
})
const toolbar = setupToolbar(editor, showStatus, createNote)
const sidebar = setupSidebar(id => {
  notes.select(id)
  renderSelection()
  sidebar.close()
  editor.focus()
})

function showStatus(message: string) {
  if (status.textContent !== message) status.textContent = message
  status.toggleAttribute('data-autosave', message === autosaveOn)
}

function renderStatus() {
  if (notes.status) showStatus(notes.status)
}

function renderEditor() {
  const text = editor.value
  const words = text.match(/\S+/gu)?.length ?? 0
  const characters = Array.from(text).length
  count.textContent = words + (words === 1 ? ' word · ' : ' words · ') + characters + (characters === 1 ? ' character' : ' characters')
  toolbar.update(notes.active?.id !== notes.placeholder, notes.deleting)
}

function renderSelection() {
  const note = notes.active!
  editor.value = note.text
  sidebar.select(note.id)
  renderStatus()
  renderEditor()
}

function edit(text: string) {
  notes.edit(text)
  const note = notes.active!
  if (editor.value !== text) editor.value = text
  sidebar.update(note)
  sidebar.select(note.id)
  renderStatus()
  renderEditor()
}

editor.addEventListener('input', () => edit(editor.value))

function createNote(text?: string) {
  sidebar.resetSearch()
  notes.create(text)
  const note = notes.active!
  if (note.id !== notes.placeholder) sidebar.update(note)
  renderSelection()
  sidebar.close()
  editor.focus()
}

addNote.addEventListener('click', () => createNote())

toolbar.clear.addEventListener('click', () => {
  if (!window.confirm('Clear the text in this note?')) return
  toolbar.closeMenu()
  edit('')
  editor.focus()
})

toolbar.remove.addEventListener('click', async () => {
  if (!window.confirm('Permanently delete this note?')) return
  const result = await notes.removeActive()
  if (!result) return
  sidebar.remove(result.id)
  toolbar.closeMenu()
  if (result.selectionChanged) {
    sidebar.resetSearch()
    renderSelection()
    editor.focus()
  }
})

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') notes.flush()
})
window.addEventListener('pagehide', () => notes.flush())

async function start() {
  await notes.load()
  sidebar.resetSearch()
  const recent = notes.items.sort((a, b) => a.updatedAt - b.updatedAt)
  for (const note of recent) {
    if (note.id !== notes.placeholder) sidebar.update(note)
  }
  editor.disabled = false
  renderSelection()
  addNote.disabled = !notes.canCreate
}

void start()
