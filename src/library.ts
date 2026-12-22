import { plain } from './document'
import { body, button, dialog, hint, panel, run } from './panel'
import { exportNotes } from './export'
import { t, locale } from './i18n'
import type { Notes } from './notes'
import type { Note } from './storage'
import type { setupSidebar } from './sidebar'

const filter = document.querySelector<HTMLSelectElement>('#folder-filter')!
const manage = document.querySelector<HTMLButtonElement>('#manage-notes')!
const move = document.querySelector<HTMLButtonElement>('#move-note')!
const history = document.querySelector<HTMLButtonElement>('#versions')!
const sorts = { modified: t('Last modified'), created: t('Date created'), title: t('Title') }

export function setupLibrary(notes: Notes, sidebar: ReturnType<typeof setupSidebar>, render: () => void,
  edit: (value: string) => void, closeMenu: () => void, create: (text: string) => void) {
  let sort = 'modified'
  let lastDeleted = ''
  function folders(value: string) {
    filter.replaceChildren(new Option(t('All notes'), ''))
    notes.folders.sort((a, b) => a.name.localeCompare(b.name, locale))
    for (const f of notes.folders) filter.add(new Option(f.name, f.id))
    filter.value = value
    sidebar.resetSearch()
  }

  function reveal(items: Note[]) {
    folders('')
    if (items.length > 1) sidebar.order(sort, notes.items)
    else sidebar.update(items[0])
    render()
    dialog.close()
    sidebar.close()
    document.getElementById('note')!.focus()
  }

  async function restore(id: string) {
    reveal([await notes.restore(id)])
    if (id === lastDeleted) lastDeleted = ''
  }

  function preview(label: string, text: string, action: () => unknown, back: () => unknown) {
    panel(label)
    const pre = document.createElement('pre')
    pre.textContent = text
    body.append(pre)
    button(t('Restore'), action, true)
    button(t('Back'), back)
  }

  function trash() {
    panel(t('Recycle bin'))
    hint(t('Deleted notes can be restored for 30 days.'))
    const deleted = notes.deleted
    if (!deleted.length) hint(t('Empty'))
    for (const note of deleted) {
      const label = new Date(note.deletedAt!).toLocaleDateString(locale) + ' · ' + (note.encrypted ? t('Protected note') : plain(note.text).trim().slice(0, 55) || t('New note'))
      button(label, () => preview(label, note.encrypted ? t('Protected note') : plain(note.text), () => restore(note.id), trash))
    }
  }

  async function versions() {
    closeMenu()
    const id = notes.active!.id
    panel(t('Version history'))
    const snapshots = await notes.versions(id)
    if (!dialog.open) return
    if (!snapshots.length) hint(t('Empty'))
    for (const v of snapshots) {
      const label = new Date(v.updatedAt).toLocaleString(locale)
      button(label + ' · ' + plain(v.text).trim().slice(0, 40), () => preview(label, plain(v.text), async () => {
        if (notes.active?.id !== id) throw Error()
        edit(v.text)
        if (!await notes.readyToLeave()) throw Error()
        reveal([notes.active!])
      }, versions))
    }
  }

  async function nameFolder(id?: string) {
    const name = prompt(id ? t('Rename folder') : t('New folder'), notes.folders.find(f => f.id === id)?.name ?? '')
    if (!name?.trim()) return
    if (name.trim().length > 80 || notes.folders.some(f => f.name === name.trim() && f.id !== id)) {
      alert(t('Use a unique name up to 80 characters.'))
      return
    }
    return notes.saveFolder(name, id)
  }

  function moveTo(folder?: string) {
    notes.move(folder)
    folders(folder ?? '')
    sidebar.update(notes.active!)
    dialog.close()
  }

  move.onclick = () => {
    closeMenu()
    panel(t('Move to folder'))
    button(t('No folder'), () => moveTo())
    for (const f of notes.folders) button(f.name, () => moveTo(f.id))
    button(t('New folder'), async () => {
      const id = await nameFolder()
      if (id) moveTo(id)
    }, true)
  }
  history.onclick = () => run(versions)

  function shortcuts() {
    panel(t('Keyboard shortcuts'))
    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
    for (const [label, keys] of [
      [t('New note'), 'Enter'], [t('Save'), 'S'], [t('Search notes'), 'K'],
      [t('Switch notes'), 'Alt ↑ / ↓'], [t('Undo deletion'), 'Alt Z'],
    ]) {
      const row = document.createElement('div')
      row.className = 'library-line'
      const key = document.createElement('kbd')
      key.textContent = mod + ' ' + keys
      row.append(label, key)
      body.append(row)
    }
  }

  const file = document.createElement('input')
  file.type = 'file'
  file.accept = '.json,application/json'
  file.onchange = () => run(async () => {
    const selected = file.files?.[0]
    file.value = ''
    if (!selected || !confirm(t('Import as new copies? Existing notes will stay unchanged.'))) return
    reveal(await notes.importBackup(await selected.text()))
  })

  function bulk() {
    panel(t('Select notes'))
    const visible = sidebar.visible()
    if (!visible.length) return hint(t('Empty'))
    const byId = new Map(notes.items.map(note => [note.id, note]))
    const selected = new Set<string>()
    const list = document.createElement('div')
    list.className = 'bulk-list'
    const all = document.createElement('input')
    all.type = 'checkbox'
    const label = document.createElement('label')
    label.append(all, t('Select all'))
    body.append(label, list)
    const rows = visible.map(id => {
      const note = byId.get(id)!
      const row = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.onchange = () => {
        if (input.checked) selected.add(id)
        else selected.delete(id)
        update()
      }
      const title = note.encrypted ? t('Protected note') : plain(note.text).trim().split('\n', 1)[0].slice(0, 75) || t('New note')
      row.append(input, title + ' · ' + new Date(note.updatedAt).toLocaleString(locale))
      list.append(row)
      return input
    })
    all.onchange = () => {
      rows.forEach((input, i) => {
        input.checked = all.checked
        if (all.checked) selected.add(visible[i])
        else selected.delete(visible[i])
      })
      update()
    }
    async function apply(action: 'move' | 'delete', folder?: string) {
      const ids = [...selected]
      await notes.batch(ids, action, folder)
      if (action === 'delete') for (const id of ids) sidebar.remove(id)
      folders('')
      sidebar.order(sort, notes.items.filter(note => note.id !== notes.placeholder))
      render()
      dialog.close()
    }
    const actions = [
      button(t('Move to folder'), () => {
        panel(t('Move to folder'))
        button(t('No folder'), () => apply('move'))
        for (const f of notes.folders) button(f.name, () => apply('move', f.id))
        button(t('New folder'), async () => {
          const id = await nameFolder()
          if (id) await apply('move', id)
        })
      }),
      button(t('Export selected'), () => exportNotes(notes, selected)),
      button(t('Delete selected'), () => {
        if (confirm(t('Move selected notes to the recycle bin?') + ' (' + selected.size + ')')) return apply('delete')
      }),
    ]
    function update() {
      all.checked = selected.size === visible.length
      all.indeterminate = selected.size > 0 && !all.checked
      for (const action of actions) action.disabled = !selected.size
    }
    update()
  }

  manage.onclick = () => {
    panel(t('Manage notes'))
    const label = document.createElement('label')
    label.className = 'library-line'
    const order = document.createElement('select')
    for (const [key, name] of Object.entries(sorts)) order.add(new Option(name, key))
    order.value = sort
    order.onchange = () => {
      sort = order.value
      sidebar.order(sort, notes.items.filter(n => n.id !== notes.placeholder))
      try { localStorage.setItem('note-sort', sort) } catch { /* Session only. */ }
    }
    label.append(t('Sort by'), order)
    body.append(label)
    button(t('New folder'), async () => {
      const id = await nameFolder()
      if (id) { folders(id); dialog.close() }
    })
    if (filter.value) button(t('Rename folder'), async () => {
      const id = await nameFolder(filter.value)
      if (id) { folders(id); dialog.close() }
    })
    button(t('Select notes'), bulk)
    button(t('Cloud notes and links'), async () => (await import('./cloud')).cloudList(create))
    button(t('Recycle bin') + ' (' + notes.deleted.length + ')', trash)
    button(t('Restore backup'), () => file.click())
    button(t('Keyboard shortcuts'), shortcuts)
  }


  return {
    get folder() { return filter.value || undefined },
    init() {
      folders('')
      try { sort = localStorage.getItem('note-sort') ?? sort } catch { /* Default sort. */ }
      if (!Object.hasOwn(sorts, sort)) sort = 'modified'
      sidebar.order(sort, notes.items.filter(n => n.id !== notes.placeholder))
    },
    update() {
      manage.disabled = !notes.canCreate || notes.deleting
      move.disabled = manage.disabled || !!notes.placeholder
      history.disabled = move.disabled || notes.locked
    },
    deleted(id: string) { lastDeleted = id },
    undo() { if (lastDeleted) run(() => restore(lastDeleted)) },
  }
}
