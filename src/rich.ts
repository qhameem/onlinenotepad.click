import Quill, { Delta } from 'quill'
import ImageBlot from 'quill/formats/image'
import 'quill/dist/quill.core.css'
import { pack, raster, unpack } from './document'
import { t } from './i18n'

class LocalImage extends ImageBlot {
  static sanitize(url: string) { return raster.test(url) ? url : 'about:blank' }
}
Quill.register(LocalImage, true)

async function thumbnail(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) throw Error()
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const data = canvas.toDataURL('image/webp', .82)
  if (data.length > 900000) throw Error()
  return data
}

export function richEditor(host: HTMLElement, text = '') {
  host.classList.add('formatted')
  const bar = document.createElement('div')
  bar.className = 'format-bar'
  const area = document.createElement('div')
  host.replaceChildren(bar, area)
  const quill = new Quill(area, {
    formats: ['bold', 'italic', 'underline', 'strike', 'list', 'header', 'image'],
    modules: { toolbar: false, history: { userOnly: true }, uploader: { mimetypes: [] } },
  })
  quill.root.setAttribute('role', 'textbox')
  quill.root.setAttribute('aria-label', t('Rich text'))
  quill.root.spellcheck = false
  const ops = unpack(text)
  if (ops) quill.setContents(new Delta(ops))
  else quill.setText(text)
  quill.history.clear()
  function tool(label: string, glyph: string, action: () => void) {
    const el = document.createElement('button')
    el.type = 'button'
    el.textContent = glyph
    el.title = label
    el.setAttribute('aria-label', label)
    el.onmousedown = e => e.preventDefault()
    el.onclick = action
    bar.append(el)
    return el
  }
  const formats: [string, string, string, string | number | boolean][] = [
    ['bold', t('Bold'), 'B', true], ['italic', t('Italic'), 'I', true],
    ['underline', t('Underline'), 'U', true], ['header', t('Heading'), 'H', 2],
    ['list', t('Bullet list'), '• ≡', 'bullet'], ['list', t('Numbered list'), '1.', 'ordered'],
  ]
  for (const [key, label, glyph, value] of formats) {
    const active = () => quill.getFormat()[key] === value
    const el = tool(label, glyph, () => {
      quill.focus()
      quill.format(key, active() ? false : value, 'user')
      el.setAttribute('aria-pressed', String(active()))
    })
    quill.on('editor-change', () => {
      if (quill.hasFocus()) el.setAttribute('aria-pressed', String(active()))
    })
  }
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = 'image/png,image/jpeg,image/webp'
  const addImage = async (input: File) => {
    try {
      const data = await thumbnail(input)
      if (!area.isConnected) return
      const at = quill.getSelection(true).index
      quill.insertEmbed(at, 'image', data, 'user')
      quill.setSelection(at + 1, 0, 'silent')
    } catch { alert(t('Choose a smaller PNG, JPEG or WebP image.')) }
  }
  file.onchange = () => {
    const input = file.files?.[0]
    file.value = ''
    if (input) void addImage(input)
  }
  tool(t('Attach image'), '+ ' + t('Image'), () => file.click())
  for (const event of ['paste', 'drop']) {
    quill.root.addEventListener(event, e => {
      if (!quill.isEnabled()) return
      const data = (e as ClipboardEvent).clipboardData ?? (e as DragEvent).dataTransfer
      const image = data?.files[0]
      if (!data) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (image) return void addImage(image)
      const { index, length } = quill.getSelection(true)
      const value = data.getData('text/plain')
      if (value) {
        quill.updateContents(new Delta().retain(index).delete(length).insert(value), 'user')
        quill.setSelection(index + value.length, 0, 'silent')
      }
    }, true)
  }
  return { quill, tool, value: () => pack(quill.getContents().ops) }
}
