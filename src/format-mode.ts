import { plain, unpack } from './document'
import { t } from './i18n'
import type { Notes } from './notes'
import { run } from './panel'

export function setupFormatMode(notes: Notes, editor: HTMLTextAreaElement, close: () => void,
  commit: (value: string) => void) {
  const toggle = document.querySelector<HTMLButtonElement>('#rich')!
  const host = document.createElement('div')
  host.id = 'rich-editor'
  editor.after(host)
  let generation = 0
  let active = false
  let instance: ReturnType<typeof import('./rich').richEditor> | undefined

  function update() {
    toggle.disabled = notes.locked || notes.deleting
    if (active) {
      editor.hidden = true
      for (const id of ['find','markdown','cleanup']) document.querySelector<HTMLButtonElement>('#' + id)!.disabled = true
      if (instance && instance.quill.isEnabled() === notes.deleting) instance.quill.enable(!notes.deleting)
    }
  }

  async function mount(enabled: boolean, focus: boolean) {
    const current = ++generation
    active = enabled
    instance = undefined
    host.replaceChildren()
    host.hidden = !enabled
    editor.hidden = enabled || notes.locked
    if (!enabled) return
    update()
    const { richEditor } = await import('./rich')
    if (current !== generation) return
    const rich = instance = richEditor(host, notes.text)
    rich.quill.on('text-change', () => {
      if (generation === current) commit(rich.value())
    })
    rich.tool(t('Plain text'), 'T×', () => {
      if (!confirm(t('Remove formatting and images?'))) return
      notes.flush()
      void mount(false, false)
      commit(rich.quill.getText().replace(/\n$/, ''))
      editor.focus()
    })
    if (focus) rich.quill.focus()
  }

  toggle.onclick = () => {
    close()
    if (active) instance?.quill.focus()
    else run(() => mount(true, true))
  }

  return {
    update,
    render() {
      const value = notes.text
      editor.value = plain(value)
      void mount(!!unpack(value), false).catch(() => {
        alert(t('Could not complete this action. Check the file, storage or other tabs.'))
      })
    },
    get active() { return active },
  }
}
