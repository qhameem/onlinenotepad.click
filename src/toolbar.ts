export function setupToolbar(editor: HTMLTextAreaElement, announce: (message: string) => void) {
  const download = document.querySelector<HTMLButtonElement>('#download')!
  const copy = document.querySelector<HTMLButtonElement>('#copy')!
  const print = document.querySelector<HTMLButtonElement>('#print')!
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
  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([editor.value], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'note.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  document.addEventListener('click', (event) => {
    if (moreTools.open && event.target instanceof Node && !moreTools.contains(event.target)) {
      moreTools.open = false
    }
  })

  moreTools.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && moreTools.open) {
      moreTools.open = false
      moreToggle.focus()
    }
  })

  const copyLabel = copy.querySelector('span')!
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
    clear,
    remove,
    closeMenu() { moreTools.open = false },
    update(canDelete: boolean, deleting: boolean) {
      const hasText = Boolean(editor.value)
      for (const button of [download, copy, print]) button.disabled = !hasText
      clear.disabled = deleting || !hasText
      remove.disabled = !canDelete || deleting
    },
  }
}
