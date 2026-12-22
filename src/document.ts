import { t } from './i18n'
import type { Op } from 'quill'

const prefix = 'ONP-RICH-1:'
export const raster = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const styles = new Set(['bold', 'italic', 'underline', 'strike', 'list', 'header'])

export function validate(ops: Op[]) {
  if (!Array.isArray(ops) || ops.length > 100000) throw Error()
  for (const op of ops) {
    if (!op || Object.keys(op).some(k => k !== 'insert' && k !== 'attributes')) throw Error()
    if (typeof op.insert !== 'string' && (!op.insert || Object.keys(op.insert).length !== 1 ||
      typeof op.insert.image !== 'string' || !raster.test(op.insert.image))) throw Error()
    for (const [key, value] of Object.entries(op.attributes ?? {})) {
      if (!styles.has(key) || (key === 'list' ? !['ordered','bullet'].includes(String(value)) :
        key === 'header' ? value !== 2 : value !== true)) throw Error()
    }
  }
  return ops
}

export function unpack(text: string): Op[] | undefined {
  if (!text.startsWith(prefix)) return
  try { return validate(JSON.parse(text.slice(prefix.length))) } catch { return }
}

export function pack(ops: Op[]) {
  return prefix + JSON.stringify(validate(ops))
}

export function plain(text: string) {
  const ops = unpack(text)
  return ops ? ops.map(op => typeof op.insert === 'string' ? op.insert : '[' + t('Image') + ']').join('').replace(/\n$/, '') : text
}
