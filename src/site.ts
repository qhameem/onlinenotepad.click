import './style.css'
import { setupAnalytics } from './analytics'

export const sharedNoteKey = 'note'

const theme = document.querySelector<HTMLButtonElement>('#theme')!
const themeKey = 'onlinenotepad.theme'
let dark = false
try {
  dark = sessionStorage.getItem(themeKey) === 'dark'
} catch {
  // The theme still works when browser storage is unavailable.
}

function applyTheme() {
  document.documentElement.toggleAttribute('data-dark', dark)
  theme.setAttribute('aria-pressed', String(dark))
}

applyTheme()
theme.addEventListener('click', () => {
  dark = !dark
  applyTheme()
  try {
    sessionStorage.setItem(themeKey, dark ? 'dark' : 'light')
  } catch {
    // Keep the selection on this page.
  }
})

setupAnalytics(sharedNoteKey)

const languages = document.querySelector<HTMLDetailsElement>('.languages')
if (languages) {
  document.addEventListener('click', event => {
    if (!languages.contains(event.target as Node)) languages.open = false
  })
  languages.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      languages.open = false
      languages.querySelector('summary')?.focus()
    }
  })
}
