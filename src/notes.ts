import { derive, openProtected, seal, unseal, type Secret } from './protection'
import { parseBackup } from './backup'
import { t } from './i18n'
import {
  NoteConflictError, noteRevision, openStorage, readFolders, readNotes, readVersions, saveBatch,
  trashCutoff, updateBatch, writeNote, type Folder, type Note, type StoredNote,
} from './storage'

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
  // Encrypted notes keep plaintext only in the unlocked session.
  session?: { secret: Secret; text: string }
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
  get locked() { return !!this.active?.encrypted && !this.entries.get(this.active.id)?.session }
  get text() {
    const entry = this.entries.get(this.activeId!)!
    return entry.note.encrypted ? entry.session?.text ?? '' : entry.note.text
  }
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
    if (!this.entries.has(id) || id === this.activeId) return
    const previous = this.entries.get(this.activeId!)
    this.activeId = id
    if (previous?.session) {
      if (previous.timer !== undefined) this.save(previous)
      const lock = () => {
        if (this.activeId !== previous.note.id && !previous.writing && previous.status === autosaveOn) previous.session = undefined
      }
      if (previous.pendingSave) void previous.pendingSave.then(lock)
      else lock()
    }
  }

  create(text?: string, folder?: string) {
    if (this.deletionPending || (text === undefined && (!this.database))) return
    const entry = this.placeholderId
      ? this.entries.get(this.placeholderId)!
      : this.makeEntry(this.database ? autosaveOn : unavailable)
    this.placeholderId = undefined
    this.select(entry.note.id)
    entry.note.folder = folder
    if (text !== undefined) entry.note = { ...entry.note, text, updatedAt: Date.now() }
    this.save(entry)
  }

  edit(text: string, folder?: string) {
    const entry = this.activeId ? this.entries.get(this.activeId) : undefined
    if (!entry || this.deletionPending) return
    if (this.placeholderId) entry.note.folder = folder
    this.placeholderId = undefined
    if (entry.note.encrypted) {
      if (!entry.session) return
      entry.session.text = text
      entry.note = { ...entry.note, updatedAt: Date.now() }
    } else entry.note = { ...entry.note, text, updatedAt: Date.now() }
    if (!this.database) return
    clearTimeout(entry.timer)
    entry.timer = setTimeout(() => this.save(entry), 250)
  }

  flush() {
    for (const entry of this.entries.values()) {
      if (entry.timer !== undefined) this.save(entry)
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
    const entry = this.entries.get(id)!
    const versions = await readVersions(this.database!, id)
    if (!entry.note.encrypted) return versions
    const secret = entry.session!.secret
    return Promise.all(versions.map(async v => ({ ...v, text: await unseal(v.text, secret) })))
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

  async receive(text: string, session: { secret: Secret; text: string }) {
    const now = Date.now()
    const note = { encrypted: true, text, updatedAt: now, createdAt: now, id: crypto.randomUUID(), revision: crypto.randomUUID() }
    await saveBatch(this.database!, [], [note])
    this.include([note])
    this.entries.get(note.id)!.session = session
  }

  async unlock(password: string) {
    const entry = this.entries.get(this.activeId!)!
    const session = await openProtected(entry.note.text, password)
    if (entry.note.id !== this.activeId) throw Error()
    entry.session = session
  }

  async lock() {
    const entry = this.entries.get(this.activeId!)!
    if (!await this.readyToLeave()) throw Error()
    entry.session = undefined
  }

  async changeProtection(password?: string) {
    const entry = this.entries.get(this.activeId!)!
    const current = entry.note
    if (this.locked || !await this.readyToLeave() || current !== entry.note) throw Error()
    const creating = this.placeholderId === current.id
    const secret = password ? await derive(password) : entry.session!.secret
    const convert = (text: string) => password ? seal(text, secret) : unseal(text, secret)
    const versions = await readVersions(this.database!, current.id)
    const rewritten = []
    for (const version of versions) rewritten.push({ ...version, text: await convert(version.text) })
    const note = { ...current, text: await convert(current.text), encrypted: !!password, revision: crypto.randomUUID() }
    if (entry.note !== current || this.active !== current) throw Error()
    await writeNote(this.database!, note.id, entry.revision, note, rewritten)
    entry.note = note
    entry.revision = note.revision
    if (creating) this.placeholderId = undefined
    entry.session = creating ? { secret, text: '' } : undefined
  }

  async batch(ids: string[], action: 'move' | 'delete', folder?: string) {
    if (!ids.length || !await this.readyToLeave() || this.deleting) throw Error()
    this.deletionPending = true
    this.changed(this.activeId!)
    try {
      const changes = ids.map(id => {
        const entry = this.entries.get(id)!
        if (id === this.placeholderId) throw Error()
        const patch = action === 'delete' ? { deletedAt: Date.now() } : { folder }
        const note = { ...entry.note, ...patch, revision: crypto.randomUUID() }
        return { expected: entry.revision, note, entry }
      })
      await updateBatch(this.database!, changes)
      for (const { note, entry } of changes) {
        if (action === 'delete') {
          this.trash.set(note.id, note)
          this.entries.delete(note.id)
        } else {
          entry.note = note
          entry.revision = note.revision
        }
      }
      if (!this.active) this.selectMostRecent()
    } finally {
      this.deletionPending = false
      this.changed(this.activeId!)
    }
  }

  async remove(id: string) {
    const selectionChanged = this.activeId === id
    try {
      await this.batch([id], 'delete')
      return { id, selectionChanged }
    } catch {
      return undefined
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
    this.select(latest.id)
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

    const database = this.database
    const previous = entry.pendingSave
    const session = entry.session
    const draft = session?.text
    const persist = async () => {
      const text = session ? await seal(draft!, session.secret) : note.text
      if (previous) await previous
      await writeNote(database, note.id, expected, { ...note, text, revision })
      if (session) entry.note.text = text
    }
    entry.pendingSave = persist().then(
      () => {
        entry.revision = revision
        if (entry.note === note) entry.status = autosaveOn
      },
      (error: unknown) => {
        if (entry.note === note) {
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
