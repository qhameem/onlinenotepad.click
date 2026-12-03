import './style.css'
import { openStorage, readDraft, saveDraft } from './storage'

const note = document.querySelector<HTMLTextAreaElement>('#note')!
const status = document.querySelector<HTMLParagraphElement>('#status')!
const download = document.querySelector<HTMLButtonElement>('#download')!
let database: IDBDatabase | undefined
let revision = 0

async function loadDraft() {
  try {
    const connection = await openStorage()
    note.value = await readDraft(connection)
    database = connection
    status.textContent = 'Drafts are saved in this browser.'
  } catch {
    status.textContent = 'Local storage unavailable. Download your note to keep it.'
  } finally {
    note.disabled = false
  }
}

void loadDraft()

note.addEventListener('input', async () => {
  if (!database) return
  const currentRevision = ++revision
  if (status.textContent !== 'Saving…') status.textContent = 'Saving…'

  try {
    await saveDraft(database, note.value)
    if (currentRevision === revision) status.textContent = 'Saved in this browser.'
  } catch {
    if (currentRevision === revision) {
      status.textContent = 'Save failed. Download your note to keep it.'
    }
  }
})

download.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([note.value], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'note.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
})
