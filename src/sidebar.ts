import type { Note } from './storage'

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export function setupSidebar(select: (id: string) => void) {
  const sidebar = document.querySelector<HTMLElement>('#notes-sidebar')!
  const toggle = document.querySelector<HTMLButtonElement>('#toggle-notes')!
  const list = document.querySelector<HTMLUListElement>('#note-list')!
  const empty = document.querySelector<HTMLParagraphElement>('#list-empty')!
  const search = document.querySelector<HTMLInputElement>('#search')!
  const searchField = document.querySelector<HTMLLabelElement>('#search-field')!
  const searchToggle = document.querySelector<HTMLButtonElement>('#toggle-search')!
  const mobile = window.matchMedia('(max-width: 44rem)')
  const rows = new Map<string, ReturnType<typeof makeRow>>()
  let active: string | undefined

  function setOpen(open: boolean) {
    toggle.setAttribute('aria-expanded', String(open))
    sidebar.classList.toggle('is-open', open)
  }

  function makeRow(id: string) {
    const row = document.createElement('li')
    const button = document.createElement('button')
    const title = document.createElement('span')
    const date = document.createElement('span')
    title.className = 'note-title'
    date.className = 'note-date'
    button.type = 'button'
    button.addEventListener('click', () => select(id))
    button.append(title, date)
    row.append(button)
    return { row, button, title, date, searchable: '' }
  }

  function updateVisibility() {
    empty.hidden = Boolean(list.querySelector('li:not([hidden])'))
    empty.textContent = search.value.trim() ? 'No matching notes.' : 'Your first note appears here as you write.'
  }

  function resetSearch() {
    search.value = ''
    for (const row of rows.values()) row.row.hidden = false
    updateVisibility()
  }

  function setSearchOpen(open: boolean) {
    searchField.hidden = !open
    searchToggle.setAttribute('aria-expanded', String(open))
    if (open) search.focus()
    else {
      resetSearch()
      searchToggle.focus()
    }
  }

  function matches(row: ReturnType<typeof makeRow>) {
    const query = search.value.trim().toLowerCase()
    return !query || row.searchable.includes(query) || row.title.textContent!.toLowerCase().includes(query)
  }

  search.addEventListener('input', () => {
    if (mobile.matches) setOpen(true)
    for (const row of rows.values()) row.row.hidden = !matches(row)
    updateVisibility()
  })
  searchToggle.addEventListener('click', () => setSearchOpen(searchField.hidden))
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      setSearchOpen(false)
    }
  })
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'))
  sidebar.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false)
      toggle.focus()
    }
  })

  return {
    close: () => setOpen(false),
    resetSearch,
    update(note: Note) {
      const row = rows.get(note.id) ?? makeRow(note.id)
      rows.set(note.id, row)
      const firstLine = note.text.trimStart().split('\n', 1)[0]
      row.title.textContent = firstLine.trim().slice(0, 100) || 'Untitled note'
      row.date.textContent = dateFormat.format(note.updatedAt)
      row.searchable = note.text.toLowerCase()
      row.row.hidden = !matches(row)
      if (row.row !== list.firstElementChild) list.prepend(row.row)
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
