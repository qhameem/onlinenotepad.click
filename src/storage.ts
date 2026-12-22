export interface Note {
  id: string
  text: string
  updatedAt: number
  pinned?: boolean
  createdAt?: number
  folder?: string
  deletedAt?: number
  encrypted?: boolean
}

export interface StoredNote extends Note {
  revision?: string
}

export class NoteConflictError extends Error {}

const storeName = 'notes'

export function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('onlinenotepad', 3)
    request.onupgradeneeded = () => {
      const database = request.result
      database.createObjectStore('versions')
      database.createObjectStore('folders', { keyPath: 'id' }).createIndex('name', 'name', { unique: true })
      if (database.objectStoreNames.contains(storeName)) return
      const notes = database.createObjectStore(storeName, { keyPath: 'id' })

      if (database.objectStoreNames.contains('drafts')) {
        const legacy = request.transaction!.objectStore('drafts').get('current')
        legacy.onsuccess = () => {
          if (typeof legacy.result === 'string') {
            notes.add({ id: 'legacy-draft', text: legacy.result, updatedAt: Date.now() })
          }
        }
      }
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(new Error('Storage upgrade is blocked by another tab.'))
    }
  })
}

export function readNotes(database: IDBDatabase): Promise<StoredNote[]> {
  return new Promise((resolve, reject) => {
    const tx = database.transaction([storeName, 'versions'], 'readwrite')
    const store = tx.objectStore(storeName)
    const request = store.getAll()
    let notes: StoredNote[]
    request.onsuccess = () => {
      notes = request.result.filter((note: Note) => {
        if (!note.deletedAt || note.deletedAt > trashCutoff()) return true
        store.delete(note.id)
        tx.objectStore('versions').delete(note.id)
        return false
      })
    }
    tx.oncomplete = () => resolve(notes)
    tx.onabort = () => reject(tx.error)
    request.onerror = () => reject(request.error)
  })
}

type Revision = string | null

export function noteRevision(note: StoredNote | undefined): Revision {
  return note ? note.revision ?? '' : null
}

export function writeNote(
  database: IDBDatabase,
  id: string,
  expected: Revision,
  replacement: StoredNote,
  rewrittenHistory?: Version[],
): Promise<void> {
  return new Promise((resolve, reject) => {
    const stores = [storeName, 'versions']
    if (id === 'legacy-draft' && rewrittenHistory && database.objectStoreNames.contains('drafts')) stores.push('drafts')
    const transaction = database.transaction(stores, 'readwrite')
    const store = transaction.objectStore(storeName)
    let conflict = false

    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(conflict ? new NoteConflictError() : transaction.error)
    const request = store.get(id)
    request.onsuccess = () => {
      if (noteRevision(request.result) !== expected) {
        conflict = true
        transaction.abort()
        return
      }
      store.put(replacement)
      if (rewrittenHistory) {
        transaction.objectStore('versions').put(rewrittenHistory, id)
        if (id === 'legacy-draft' && transaction.objectStoreNames.contains('drafts')) {
          transaction.objectStore('drafts').delete('current')
        }
        return
      }
      const old: StoredNote | undefined = request.result
      if (!old?.text || old.text === replacement.text) return
      const versions = transaction.objectStore('versions')
      const read = versions.get(id)
      read.onsuccess = () => {
        const history: Version[] = read.result ?? []
        history.unshift({ text: old.text, updatedAt: old.updatedAt })
        // Keep recent edits and thin older snapshots to one per minute.
        const kept = history.filter((v, i) => i < 5 ||
          Math.floor(v.updatedAt / 60000) !== Math.floor(history[i - 1].updatedAt / 60000))
        versions.put(kept.slice(0, 30), id)
      }
    }
  })
}

export type Version = Pick<Note, 'text' | 'updatedAt'>
export interface Folder { id: string; name: string }
export const trashCutoff = () => Date.now() - 30 * 86400000

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function readFolders(db: IDBDatabase): Promise<Folder[]> {
  return result(db.transaction('folders').objectStore('folders').getAll())
}

export async function readVersions(db: IDBDatabase, id: string): Promise<Version[]> {
  return await result(db.transaction('versions').objectStore('versions').get(id)) ?? []
}

export function saveBatch(db: IDBDatabase, folders: Folder[], notes: StoredNote[] = []) {
  const tx = db.transaction(['folders', storeName], 'readwrite')
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    for (const folder of folders) tx.objectStore('folders').put(folder)
    for (const note of notes) tx.objectStore(storeName).add(note)
  })
}

// A stale selection in another tab must abort the entire batch.
export function updateBatch(db: IDBDatabase, changes: { expected: Revision; note: StoredNote }[]) {
  const tx = db.transaction(storeName, 'readwrite')
  const store = tx.objectStore(storeName)
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new NoteConflictError())
    for (const { expected, note } of changes) {
      const read = store.get(note.id)
      read.onsuccess = () => {
        if (noteRevision(read.result) !== expected) tx.abort()
        else store.put(note)
      }
    }
  })
}
