export interface Note {
  id: string
  text: string
  updatedAt: number
  pinned?: boolean
}

export interface StoredNote extends Note {
  revision?: string
}

export class NoteConflictError extends Error {}

const storeName = 'notes'

export function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('onlinenotepad', 2)
    request.onupgradeneeded = () => {
      const database = request.result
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
    const request = database.transaction(storeName).objectStore(storeName).getAll()
    request.onsuccess = () => resolve(request.result)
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
  replacement?: StoredNote,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite')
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
      if (replacement) store.put(replacement)
      else store.delete(id)
    }
  })
}
