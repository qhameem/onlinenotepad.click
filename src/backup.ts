import { validEnvelope } from './protection'
import type { Note, Folder } from './storage'

export function parseBackup(json: string, existing: Folder[]) {
  const data: unknown = JSON.parse(json)
  if (!Array.isArray(data) || !data.length) throw Error()
  const folders: Folder[] = []
  const byName = new Map(existing.map(folder => [folder.name, folder.id]))
  const validDate = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000
  const notes = data.map(item => {
    if (!item || typeof item.id !== 'string' || typeof item.text !== 'string' ||
      (item.encrypted !== undefined && typeof item.encrypted !== 'boolean') ||
      (item.encrypted && !validEnvelope(item.text)) ||
      !validDate(item.updatedAt) || (item.createdAt !== undefined && !validDate(item.createdAt)) ||
      (item.pinned !== undefined && typeof item.pinned !== 'boolean') ||
      (item.folder !== undefined && (typeof item.folder !== 'string' || !item.folder.trim() || item.folder.length > 80))) throw Error()
    const name = item.folder?.trim()
    if (name && !byName.has(name)) {
      const id = crypto.randomUUID()
      byName.set(name, id)
      folders.push({ id, name })
    }
    return {
      id: crypto.randomUUID(), text: item.text, encrypted: item.encrypted === true || undefined, updatedAt: item.updatedAt, pinned: !!item.pinned,
      createdAt: item.createdAt ?? item.updatedAt, folder: byName.get(name), revision: crypto.randomUUID(),
    }
  })
  return { notes, folders }
}

export function backupData(notes: Note[], folders: Folder[]) {
  const names = new Map(folders.map(folder => [folder.id, folder.name]))
  return notes.map(({ id, text, encrypted, updatedAt, createdAt, pinned, folder }) =>
    ({ id, text, encrypted, updatedAt, createdAt, pinned: !!pinned, folder: folder && names.get(folder) }))
}
