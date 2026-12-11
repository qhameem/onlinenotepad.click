function downloadFile(file: Blob, filename: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function setupToolbar(editor: HTMLTextAreaElement, announce: (message: string) => void, openNote: (text: string) => void) {
  const downloads = document.querySelector<HTMLDetailsElement>('.downloads')!
  const downloadToggle = downloads.querySelector('summary')!
  const download = document.querySelector<HTMLButtonElement>('#download')!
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
  const appearance = document.querySelector('.appearance')!

  function placeTextSizeControls() {
    const focused = document.activeElement
    const destination = mobileLayout.matches ? morePanel : appearance
    destination.prepend(textSize)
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
      announce('PDF download failed. Try again.')
    } finally {
      exportingPdf = false
      downloadPdf.disabled = !editor.value
    }
  })
  for (const [menu, toggle] of [[moreTools, moreToggle], [downloads, downloadToggle]] as const) {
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

  const copyLabel = copy.querySelector('span')!
  open.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file || open.disabled) return
    if (!/\.(txt|md)$/i.test(file.name)) {
      announce('Choose a .txt or .md file.')
      return
    }

    openingFile = open.disabled = true
    let text: string
    try {
      text = await file.text()
    } catch {
      announce('Could not read this file.')
      return
    } finally {
      openingFile = false
      open.disabled = editor.disabled || editor.readOnly
    }

    if (open.disabled) {
      announce('Try opening the file again after deletion finishes.')
      return
    }
    openNote(text.replace(/\r\n?/g, '\n'))
  })

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(editor.value)
      copyLabel.textContent = 'Copied'
      window.setTimeout(() => { copyLabel.textContent = 'Copy all' }, 1200)
    } catch {
      editor.focus()
      editor.select()
      announce('Text selected. Use your copy shortcut.')
    }
  })
  window.addEventListener('beforeprint', () => {
    document.querySelector('#print-note')!.textContent = editor.value
  })
  print.addEventListener('click', () => window.print())

  const smaller = document.querySelector<HTMLButtonElement>('#smaller')!
  const larger = document.querySelector<HTMLButtonElement>('#larger')!
  let size = 19
  function resizeText(step: number) {
    size = Math.max(15, Math.min(31, size + step))
    editor.style.setProperty('--writing-adjustment', (size - 19) + 'px')
    smaller.disabled = size === 15
    larger.disabled = size === 31
  }
  smaller.addEventListener('click', () => resizeText(-2))
  larger.addEventListener('click', () => resizeText(2))
  const font = document.querySelector<HTMLSelectElement>('#font')!
  font.addEventListener('change', () => {
    editor.style.setProperty('--writing-font', font.value === 'serif' ? 'Georgia, serif' : font.value)
  })
  const theme = document.querySelector<HTMLButtonElement>('#theme')!
  theme.addEventListener('click', () => {
    const dark = document.documentElement.toggleAttribute('data-dark')
    theme.setAttribute('aria-pressed', String(dark))
  })

  return {
    share,
    clear,
    remove,
    closeMenu() { moreTools.open = false },
    update(canDelete: boolean, deleting: boolean) {
      const hasText = Boolean(editor.value)
      open.disabled = editor.disabled || deleting || openingFile
      for (const button of [download, copy, print, share]) button.disabled = !hasText
      downloadPdf.disabled = exportingPdf || !hasText
      clear.disabled = deleting || !hasText
      remove.disabled = !canDelete || deleting
    },
  }
}
