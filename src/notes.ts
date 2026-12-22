import { parseBackup } from './backup'
import { readFolders, readVersions, saveBatch, trashCutoff, type Folder, type StoredNote } from './storage'
import { t } from './i18n'
import { NoteConflictError, noteRevision, openStorage, readNotes, writeNote, type Note } from './storage'

export const autosaveOn = t('Autosave is on.')
const unavailable = t('Local storage unavailable. Download your note to keep it.')
const conflict = t('This note changed in another tab. Download your copy to keep it.')

interface NoteState {
  note: Note
  revision: string | null
  writing?: string
  pendingSave?: Promise<void>
  status: string
  timer?: ReturnType<typeof setTimeout>
  deleting?: boolean
}

export class Notes {
  private entries = new Map<string, NoteState>()
  folders: Folder[] = []
  private trash = new Map<string, StoredNote>()
  private database?: IDBDatabase
  private activeId?: string
  private placeholderId?: string
  private deletionPending = false

  constructor(private changed: (id: string) => void) {}

  get active() { return this.activeId ? this.entries.get(this.activeId)?.note : undefined }
  get status() { return this.activeId ? this.entries.get(this.activeId)?.status : undefined }
  get placeholder() { return this.placeholderId }
  get canCreate() { return Boolean(this.database) }
  get deleting() { return this.deletionPending }
  get items() { return Array.from(this.entries.values(), entry => entry.note) }

  async load() {
    try {
      const database = await openStorage()
      try {
        this.folders = await readFolders(database)
        for (const note of await readNotes(database)) {
          note.createdAt ??= note.updatedAt
          if (note.deletedAt) {
            this.trash.set(note.id, note)
            continue
          }
          this.entries.set(note.id, { note, revision: noteRevision(note), status: autosaveOn })
        }
        this.database = database
      } catch {
        database.close()
      }
    } catch {
      // The editor can still export notes when storage is unavailable.
    }
    this.selectMostRecent()
  }

  select(id: string) {
    if (this.entries.has(id)) this.activeId = id
  }

  create(text?: string, folder?: string) {
    if (this.deletionPending || (text === undefined && (!this.database))) return
    const entry = this.placeholderId
      ? this.entries.get(this.placeholderId)!
      : this.makeEntry(this.database ? autosaveOn : unavailable)
    this.placeholderId = undefined
    this.activeId = entry.note.id
    entry.note.folder = folder
    if (text !== undefined) entry.note = { ...entry.note, text, updatedAt: Date.now() }
    this.save(entry)
  }

  edit(text: string, folder?: string) {
    const entry = this.activeId ? this.entries.get(this.activeId) : undefined
    if (!entry || this.deletionPending) return
    if (this.placeholderId) entry.note.folder = folder
    this.placeholderId = undefined
    entry.note = { ...entry.note, text, updatedAt: Date.now() }
    if (!this.database) return
    clearTimeout(entry.timer)
    entry.timer = setTimeout(() => this.save(entry), 250)
  }

  flush() {
    for (const entry of this.entries.values()) {
      if (entry.timer !== undefined && !entry.deleting) this.save(entry)
    }
  }

  async readyToLeave() {
    this.flush()
    const entries = [...this.entries.values()]
    await Promise.all(entries.map(entry => entry.pendingSave))
    return !this.deleting && entries.every(entry =>
      entry.note.id === this.placeholder || (!entry.writing && entry.timer === undefined && entry.status === autosaveOn)
    )
  }

  togglePin(id: string) {
    const entry = this.entries.get(id)
    if (!entry || this.deletionPending) return
    entry.note = { ...entry.note, pinned: !entry.note.pinned }
    this.save(entry)
    return entry.note
  }

  get deleted() {
    return [...this.trash.values()].filter(n => n.deletedAt! > trashCutoff())
      .sort((a, b) => b.deletedAt! - a.deletedAt!)
  }

  async saveFolder(name: string, id: string = crypto.randomUUID()) {
    const folder = { id, name: name.trim() }
    if (!folder.name || folder.name.length > 80) throw Error()
    await saveBatch(this.database!, [folder])
    this.folders = [...this.folders.filter(f => f.id !== id), folder]
    return id
  }

  move(folder?: string) {
    const entry = this.entries.get(this.activeId!)!
    if (this.deleting || this.placeholder) return
    entry.note = { ...entry.note, folder }
    this.save(entry)
  }

  async versions(id: string) {
    if (!await this.readyToLeave()) throw Error()
    return readVersions(this.database!, id)
  }

  private include(notes: StoredNote[]) {
    if (this.placeholderId) this.entries.delete(this.placeholderId)
    this.placeholderId = undefined
    for (const note of notes) {
      this.entries.set(note.id, { note, revision: noteRevision(note), status: autosaveOn })
    }
    this.select(notes[0].id)
  }

  async importBackup(json: string) {
    const { folders, notes } = parseBackup(json, this.folders)
    await saveBatch(this.database!, folders, notes)
    this.folders.push(...folders)
    this.include(notes)
    return notes
  }

  async restore(id: string) {
    const old = this.trash.get(id)
    if (!old || old.deletedAt! <= trashCutoff()) throw Error()
    const note = { ...old, deletedAt: undefined, revision: crypto.randomUUID() }
    await writeNote(this.database!, id, noteRevision(old), note)
    this.trash.delete(id)
    this.include([note])
    return note
  }

  async remove(id: string) {
    if (!id || id === this.placeholderId || this.deletionPending) return
    const entry = this.entries.get(id)!
    this.deletionPending = true
    entry.deleting = true
    const pending = entry.timer !== undefined
    clearTimeout(entry.timer)
    entry.timer = undefined
    this.changed(id)

    try {
      if (!this.database) throw Error()
      const deleted = { ...entry.note, deletedAt: Date.now(), revision: crypto.randomUUID() }
      await writeNote(this.database, id, this.expectedRevision(entry), deleted)
      this.trash.set(id, deleted)
      this.entries.delete(id)
      const selectionChanged = this.activeId === id
      if (selectionChanged) this.selectMostRecent()
      return { id, selectionChanged }
    } catch (error) {
      entry.status = error instanceof NoteConflictError ? conflict : t('Could not delete this note.')
      if (pending && !(error instanceof NoteConflictError)) this.save(entry)
    } finally {
      entry.deleting = false
      this.deletionPending = false
      this.changed(id)
    }
  }

  private makeEntry(status: string) {
    const note = { id: crypto.randomUUID(), text: '', updatedAt: Date.now(), createdAt: Date.now() }
    const entry: NoteState = { note, revision: null, status }
    this.entries.set(note.id, entry)
    return entry
  }

  private selectMostRecent() {
    let latest: Note | undefined
    for (const { note } of this.entries.values()) {
      if (!latest || note.updatedAt > latest.updatedAt) latest = note
    }
    if (!latest) {
      latest = this.makeEntry(this.database ? autosaveOn : unavailable).note
      this.placeholderId = latest.id
    }
    this.activeId = latest.id
  }

  private expectedRevision(entry: NoteState) {
    // A queued transaction sees the revision from the preceding write.
    return entry.writing ?? entry.revision
  }

  private save(entry: NoteState) {
    if (!this.database) return
    clearTimeout(entry.timer)
    entry.timer = undefined
    const note = entry.note
    const revision = crypto.randomUUID()
    const expected = this.expectedRevision(entry)
    entry.writing = revision

    entry.pendingSave = writeNote(this.database, note.id, expected, { ...note, revision }).then(
      () => {
        entry.revision = revision
        if (entry.note === note && !entry.deleting) entry.status = autosaveOn
      },
      (error: unknown) => {
        if (entry.note === note && !entry.deleting) {
          entry.status = error instanceof NoteConflictError ? conflict : t('Save failed. Download your note to keep it.')
        }
      },
    ).finally(() => {
      if (entry.writing === revision) {
        entry.writing = undefined
        entry.pendingSave = undefined
      }
      this.changed(note.id)
    })
  }
}
