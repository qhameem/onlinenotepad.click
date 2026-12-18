interface PdfOptions {
  paper?: string
  margin?: number
  fontSize?: number
  font?: string
}
const scale = 3

function* wrapText(text: string, context: CanvasRenderingContext2D, width: number) {
  const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const fits = (value: string) => context.measureText(value).width <= width

  for (const paragraph of text.replace(/\t/g, '    ').split(/\r\n?|\n/)) {
    let line = ''
    for (const [token] of paragraph.matchAll(/\s+|\S+/g)) {
      if (fits(line + token)) {
        line += token
        continue
      }
      if (line) yield line
      line = ''
      if (fits(token)) {
        line = token
        continue
      }
      for (const { segment } of graphemes.segment(token)) {
        if (line && !fits(line + segment)) {
          yield line
          line = ''
        }
        line += segment
      }
    }
    yield line
  }
}

export async function createNotePdf(text: string, options: PdfOptions = {}) {
  const { paper = 'A4', margin = 48, fontSize = 12, font = 'sans-serif' } = options
  const [pageWidth, pageHeight] = paper === 'Letter' ? [612, 792] : [595, 842]
  const lineHeight = fontSize * 1.5
  const linesPerPage = Math.floor((pageHeight - 2 * margin) / lineHeight)
  // Canvas uses browser font fallback and shaping for multilingual notes.
  const canvas = document.createElement('canvas')
  canvas.width = pageWidth * scale
  canvas.height = pageHeight * scale
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Canvas unavailable')
  context.scale(scale, scale)
  context.font = `${fontSize}px ${font}`
  context.textAlign = 'left'

  const encoder = new TextEncoder()
  const parts: BlobPart[] = []
  const offsets = [0, 0, 0]
  const pages: string[] = []
  let length = 0

  function append(value: string | Blob) {
    const part = typeof value === 'string' ? encoder.encode(value) : value
    parts.push(part)
    length += part instanceof Blob ? part.size : part.byteLength
  }

  function writeObject(id: number, body: string, stream?: Blob) {
    offsets[id] = length
    append(`${id} 0 obj\n${body}\n`)
    if (stream) {
      append('stream\n')
      append(stream)
      append('\nendstream\n')
    }
    append('endobj\n')
  }

  function clearPage(context: CanvasRenderingContext2D) {
    context.fillStyle = '#fff'
    context.fillRect(0, 0, pageWidth, pageHeight)
    context.fillStyle = '#000'
  }

  async function writePage() {
    const image = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob?.type === 'image/jpeg') resolve(blob)
        else reject(new Error('Could not encode PDF page'))
      }, 'image/jpeg', 0.9)
    })

    const pageId = offsets.length
    const imageId = pageId + 1
    const contentId = pageId + 2
    pages.push(`${pageId} 0 R`)
    writeObject(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /PageImage ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`)
    writeObject(imageId, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>`, image)
    const content = new Blob([`q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /PageImage Do Q`])
    writeObject(contentId, `<< /Length ${content.size} >>`, content)
  }

  append('%PDF-1.4\n%âãÏÓ\n')
  writeObject(1, '<< /Type /Catalog /Pages 2 0 R >>')
  clearPage(context)
  let row = 0
  for (const line of wrapText(text, context, pageWidth - 2 * margin)) {
    if (row === linesPerPage) {
      await writePage()
      clearPage(context)
      row = 0
    }
    context.fillText(line, margin, margin + (++row * lineHeight) - 3)
  }
  await writePage()
  writeObject(2, `<< /Type /Pages /Kids [${pages.join(' ')}] /Count ${pages.length} >>`)

  const crossReference = length
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (const offset of offsets.slice(1)) {
    append(`${String(offset).padStart(10, '0')} 00000 n \n`)
  }
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${crossReference}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
