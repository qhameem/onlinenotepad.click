import { plain } from './document'
import { t, quantity, locale } from './i18n'
import type { Note } from './storage'

const dateFormat = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' })
type Action = (id: string) => void

export function setupSidebar(select: Action, pin: Action, remove: Action) {
  const sidebar = document.querySelector<HTMLElement>('#notes-sidebar')!
  const toggle = document.querySelector<HTMLButtonElement>('#toggle-notes')!
  const list = document.querySelector<HTMLElement>('#note-list')!
  const empty = document.querySelector<HTMLParagraphElement>('#list-empty')!
  const search = document.querySelector<HTMLInputElement>('#search')!
  const searchToggle = document.querySelector<HTMLButtonElement>('#toggle-search')!
  const mobile = window.matchMedia('(max-width: 44rem)')
  const rows = new Map<string, ReturnType<typeof makeRow>>()
  const folder = document.querySelector<HTMLSelectElement>('#folder-filter')!
  let sort = 'modified'
  function compare(a: string, b: string) {
    return sort === 'title' ? collator.compare(a, b) : Number(b) - Number(a)
  }
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  let active: string | undefined

  function group(name: string) {
    const section = document.createElement('section')
    const heading = document.createElement('h3')
    heading.textContent = name
    const items = document.createElement('ul')
    section.append(heading, items)
    list.append(section)
    return items
  }

  const pinned = group(t('Pinned'))
  const week = group(t('This week'))
  const earlier = group(t('Earlier'))

  function setOpen(open: boolean) {
    toggle.setAttribute('aria-expanded', String(open))
    sidebar.classList.toggle('is-open', open)
  }

  function makeRow(id: string) {
    const row = document.createElement('li')
    row.innerHTML = `
      <button class="open-note">
        <span class="note-title"></span>
        <span class="note-preview"></span>
        <span class="note-date"></span>
      </button>
      <button class="pin"><svg aria-hidden="true"><use href="#icon-pin"/></svg></button>
      <button class="trash"><svg aria-hidden="true"><use href="#icon-trash"/></svg></button>`
    const [button, pinButton, trash] = row.querySelectorAll('button')
    const [title, preview, date] = row.querySelectorAll('span')
    trash.title = t('Delete note')
    trash.setAttribute('aria-label', trash.title)
    button.onclick = () => select(id)
    pinButton.onclick = () => {
      pin(id)
      pinButton.focus({ preventScroll: true })
      row.scrollIntoView({ block: 'nearest' })
    }
    trash.onclick = () => remove(id)
    return { row, button, pinButton, title, preview, date, searchable: '', folder: '' }
  }

  function updateVisibility() {
    for (const items of [pinned, week, earlier]) {
      items.parentElement!.hidden = !items.querySelector('li:not([hidden])')
    }
    empty.hidden = !!list.querySelector('li:not([hidden])')
    empty.textContent = search.value.trim() ? t('No matching notes.') : t('Your first note appears here as you write.')
  }

  function filter() {
    const query = search.value.trim().toLowerCase()
    for (const item of rows.values()) item.row.hidden = (!!folder.value && folder.value !== item.folder) || !item.searchable.includes(query)
    updateVisibility()
  }

  function resetSearch() {
    search.value = ''
    filter()
  }

  folder.onchange = filter
  search.addEventListener('input', filter)
  searchToggle.onclick = () => {
    if (mobile.matches) setOpen(true)
    search.focus()
  }
  toggle.onclick = () => setOpen(!sidebar.classList.contains('is-open'))
  sidebar.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return
    if (search.value) {
      event.preventDefault()
      resetSearch()
    } else if (mobile.matches) {
      setOpen(false)
      toggle.focus()
    }
  })

  return {
    close: () => setOpen(false),
    resetSearch,
    visible: () => Array.from(list.querySelectorAll<HTMLElement>('li:not([hidden])'), row => row.dataset.id!),
    order(value: string, notes: Note[]) {
      for (const item of rows.values()) item.row.remove()
      sort = value
      week.parentElement!.querySelector('h3')!.hidden = sort !== 'modified'
      for (const note of notes) this.update(note, true)
      for (const group of [pinned, week, earlier]) {
        const rows = Array.from(group.querySelectorAll('li'))
        group.replaceChildren(...rows.sort((a, b) => compare(a.dataset.key!, b.dataset.key!)))
      }
      updateVisibility()
    },
    update(note: Note, batch = false) {
      const item = rows.get(note.id) ?? makeRow(note.id)
      rows.set(note.id, item)
      const text = note.encrypted ? t('Protected note') : plain(note.text).trim()
      const first = text.split(/\r?\n/, 1)[0]
      item.title.textContent = first.slice(0, 100) || t('New note')
      const preview = text ? text.slice(first.length).trimStart().slice(0, 150) : t('Empty')
      item.preview.textContent = preview
      item.preview.hidden = !preview
      const words = text.match(/\S+/gu)?.length ?? 0
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const date = note.updatedAt >= today.getTime() ? t('Today') : dateFormat.format(note.updatedAt)
      item.date.textContent = note.encrypted ? new Date(note.updatedAt).toLocaleString(locale) : date + ' · ' + quantity(words, 'word')
      item.searchable = text.toLowerCase() || t('New note').toLowerCase()
      item.folder = note.folder ?? ''
      item.row.hidden = (!!folder.value && folder.value !== item.folder) || !item.searchable.includes(search.value.trim().toLowerCase())
      item.pinButton.title = note.pinned ? t('Unpin note') : t('Pin note')
      item.pinButton.setAttribute('aria-label', item.pinButton.title)
      const monday = today.setDate(today.getDate() - (today.getDay() + 6) % 7)
      const target = note.pinned ? pinned : sort !== 'modified' || note.updatedAt >= monday ? week : earlier
      const row = item.row
      row.dataset.id = note.id
      const key = sort === 'title' ? item.title.textContent : String(sort === 'created' ? note.createdAt : note.updatedAt)
      if (batch) {
        row.dataset.sort = sort
        row.dataset.key = key
        target.append(row)
        return
      }
      if (row.parentElement !== target || row.dataset.key !== key || row.dataset.sort !== sort) {
        row.dataset.sort = sort
        row.dataset.key = key
        let next = target.firstElementChild as HTMLElement | null
        while (next && (next === row || compare(key, next.dataset.key!) > 0)) {
          next = next.nextElementSibling as HTMLElement | null
        }
        target.insertBefore(row, next)
      }
      updateVisibility()
    },
    remove(id: string) {
      rows.get(id)?.row.remove()
      rows.delete(id)
      updateVisibility()
    },
    select(id: string) {
      if (active) rows.get(active)?.button.removeAttribute('aria-current')
      rows.get(id)?.button.setAttribute('aria-current', 'true')
      active = id
    },
  }
}
