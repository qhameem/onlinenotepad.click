import { t } from './i18n'

export const dialog = document.querySelector<HTMLDialogElement>('#library')!
const title = document.querySelector<HTMLElement>('#library-title')!
export const body = document.querySelector<HTMLElement>('#library-body')!
let busy = false

export function run(action: () => unknown) {
  if (busy) return
  busy = true
  Promise.resolve().then(action).catch(() => alert(t('Could not complete this action. Check the file, storage or other tabs.')))
    .finally(() => { busy = false })
}

export function panel(label: string) {
  dialog.classList.remove('wide')
  title.textContent = label
  body.replaceChildren()
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  document.getElementById('library-close')!.focus()
}

export function button(label: string, action: () => unknown, primary = false) {
  const el = document.createElement('button')
  el.textContent = label
  if (primary) el.className = 'primary'
  el.onclick = () => run(action)
  body.append(el)
  return el
}

export function hint(text: string) {
  const el = document.createElement('p')
  el.textContent = text
  body.append(el)
}

document.getElementById('library-close')!.onclick = () => { if (!busy) dialog.close() }
dialog.oncancel = e => { if (busy) e.preventDefault() }
dialog.onclose = () => { if (!dialog.open) body.replaceChildren() }
