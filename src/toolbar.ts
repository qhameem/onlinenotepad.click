import { t } from './i18n'
export function downloadFile(file: Blob, filename: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function setupToolbar(editor: HTMLTextAreaElement, announce: (message: string) => void, openNote: (text: string) => void) {
  const cleanup = document.querySelector<HTMLButtonElement>('#cleanup')!
  const downloads = document.querySelector<HTMLDetailsElement>('.downloads')!
  const downloadToggle = downloads.querySelector('summary')!
  const download = document.querySelector<HTMLButtonElement>('#download')!
  const markdown = document.querySelector<HTMLButtonElement>('#download-md')!
  markdown.onclick = () => {
    closeDownloads()
    downloadFile(new Blob([editor.value], { type: 'text/markdown;charset=utf-8' }), 'note.md')
  }
  const downloadPdf = document.querySelector<HTMLButtonElement>('#download-pdf')!
  let exportingPdf = false
  const open = document.querySelector<HTMLButtonElement>('#open-file')!
  const fileInput = document.querySelector<HTMLInputElement>('#note-file')!
  let openingFile = false
  const copy = document.querySelector<HTMLButtonElement>('#copy')!
  const print = document.querySelector<HTMLButtonElement>('#print')!
  const share = document.querySelector<HTMLButtonElement>('#share')!
  const clear = document.querySelector<HTMLButtonElement>('#clear')!
  const remove = document.querySelector<HTMLButtonElement>('#delete-note')!
  const moreTools = document.querySelector<HTMLDetailsElement>('.more-tools')!
  const moreToggle = moreTools.querySelector('summary')!
  const mobileLayout = window.matchMedia('(max-width: 44rem)')
  const textSize = moreTools.querySelector<HTMLElement>('.text-size')!
  const morePanel = moreTools.querySelector('.more-panel')!
  const searchToggle = document.querySelector('#toggle-search')!

  function placeTextSizeControls() {
    const focused = document.activeElement
    if (mobileLayout.matches) morePanel.prepend(textSize)
    else searchToggle.after(textSize)
    if (focused instanceof HTMLElement && textSize.contains(focused)) {
      if (mobileLayout.matches && !moreTools.open) moreToggle.focus()
      else focused.focus()
    }
  }

  mobileLayout.addEventListener('change', placeTextSizeControls)
  placeTextSizeControls()
  function closeDownloads() {
    downloads.open = false
    downloadToggle.focus()
  }

  download.addEventListener('click', () => {
    closeDownloads()
    downloadFile(new Blob([editor.value], { type: 'text/plain;charset=utf-8' }), 'note.txt')
  })
  downloadPdf.addEventListener('click', async () => {
    const text = editor.value
    closeDownloads()
    exportingPdf = downloadPdf.disabled = true
    try {
      const { createNotePdf } = await import('./pdf')
      downloadFile(await createNotePdf(text), 'note.pdf')
    } catch {
      announce(t('PDF download failed. Try again.'))
    } finally {
      exportingPdf = false
      downloadPdf.disabled = !editor.value
    }
  })
  for (const [menu, toggle] of [[moreTools, moreToggle], [downloads, downloadToggle]] as const) {
    const panel = menu.querySelector<HTMLElement>('summary + div')!
    function positionPanel() {
      if (!menu.open) return

      menu.removeAttribute('data-open-up')
      const anchor = panel.offsetParent?.getBoundingClientRect()
      if (!anchor) return

      const viewport = window.visualViewport
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
      const gap = panel.getBoundingClientRect().top - anchor.bottom
      const below = viewportBottom - anchor.bottom - gap * 2
      const above = anchor.top - viewportTop - gap * 2
      const openUp = panel.scrollHeight > below && above > below
      menu.toggleAttribute('data-open-up', openUp)
      panel.style.setProperty('--menu-max-height', `${Math.max(0, openUp ? above : below)}px`)
    }

    menu.addEventListener('toggle', positionPanel)
    window.addEventListener('resize', positionPanel)
    window.visualViewport?.addEventListener('resize', positionPanel)

    document.addEventListener('click', (event) => {
      if (menu.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false
      }
    })

    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false
        toggle.focus()
      }
    })
  }

  open.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file || open.disabled) return
    if (!/\.(txt|md)$/i.test(file.name)) {
      announce(t('Choose a .txt or .md file.'))
      return
    }

    openingFile = open.disabled = true
    let text: string
    try {
      text = await file.text()
    } catch {
      announce(t('Could not read this file.'))
      return
    } finally {
      openingFile = false
      open.disabled = editor.disabled || editor.readOnly
    }

    if (open.disabled) {
      announce(t('Try opening the file again after deletion finishes.'))
      return
    }
    openNote(text.replace(/\r\n?/g, '\n'))
  })

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(editor.value)
      announce(t('Text copied.'))
    } catch {
      editor.focus()
      editor.select()
      announce(t('Text selected. Use your copy shortcut.'))
    }
  })
  window.addEventListener('beforeprint', () => {
    const rich = document.querySelector('#rich-editor:not([hidden]) .ql-editor')
    const output = document.querySelector('#print-note')!
    if (rich) output.replaceChildren(rich.cloneNode(true))
    else output.textContent = editor.value
  })
  window.addEventListener('afterprint', () => { document.querySelector('#print-note')!.textContent = '' })
  print.addEventListener('click', () => window.print())

  const smaller = document.querySelector<HTMLButtonElement>('#smaller')!
  const larger = document.querySelector<HTMLButtonElement>('#larger')!
  const defaultSize = 16
  const minimumSize = 10
  const maximumSize = 42
  const sizeKey = 'online-notepad:writing-size'
  let size = defaultSize
  try {
    const savedSize = Number(localStorage.getItem(sizeKey))
    if (Number.isInteger(savedSize) && savedSize >= minimumSize && savedSize <= maximumSize) {
      size = savedSize
    }
  } catch {
    // Storage may be unavailable in this browser.
  }

  function applyTextSize() {
    editor.parentElement!.style.setProperty('--writing-size', `${size}px`)
    smaller.disabled = size === minimumSize
    larger.disabled = size === maximumSize
  }

  function resizeText(step: number) {
    size = Math.max(minimumSize, Math.min(maximumSize, size + step))
    applyTextSize()
    try {
      localStorage.setItem(sizeKey, String(size))
    } catch {
      // The adjustment still works for the current page.
    }
  }
  applyTextSize()
  smaller.addEventListener('click', () => resizeText(-2))
  larger.addEventListener('click', () => resizeText(2))
  const font = document.querySelector<HTMLSelectElement>('#font')!
  font.addEventListener('change', () => {
    editor.parentElement!.style.setProperty('--writing-font', font.value === 'serif' ? 'Georgia, serif' : font.value)
  })
  return {
    clear,
    remove,
    closeMenu() { moreTools.open = false },
    update(canDelete: boolean, deleting: boolean) {
      const hasText = Boolean(editor.value)
      open.disabled = editor.disabled || deleting || openingFile
      for (const button of [download, markdown, copy, print, share]) button.disabled = !hasText
      downloadPdf.disabled = exportingPdf || !hasText
      cleanup.disabled = clear.disabled = deleting || !hasText
      remove.disabled = !canDelete || deleting
    },
  }
}
