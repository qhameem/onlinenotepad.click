import { backupData } from './backup'
import type { Notes } from './notes'
import { downloadFile } from './toolbar'

export async function exportNotes(notes: Notes, selection?: Set<string>) {
  const saved = await notes.readyToLeave()
  const items = notes.items.filter(n => n.id !== notes.placeholder && (!selection || selection.has(n.id)))
  if (!saved && items.some(n => n.encrypted)) throw Error()
  const data = backupData(items, notes.folders)
  downloadFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'notes-backup.json')
}
