import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

type LabelData = {
  trackingNumber: string
  carrier: string
  service: string
  fromLines: Array<string>
  toLines: Array<string>
  weightOz: number
  test?: boolean
  returnLabel?: boolean
}

const ink = rgb(0.08, 0.1, 0.14)
const muted = rgb(0.42, 0.46, 0.53)
const accent = rgb(0.05, 0.45, 0.42)
const line = rgb(0.86, 0.88, 0.91)

function wrap(text: string, maxChars: number) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: Array<string> = []
  let current = ''
  for (const word of words) {
    if (word.length > maxChars) {
      if (current) lines.push(current)
      lines.push(word.slice(0, maxChars))
      current = word.slice(maxChars)
      continue
    }
    const next = current ? `${current} ${word}` : word
    if (next.length > maxChars) {
      if (current) lines.push(current)
      current = word
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines.slice(0, 8)
}

export async function makeLabelPdf(
  data: LabelData,
  format: 'pdf_4x6' | 'pdf_letter' = 'pdf_4x6',
): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page =
    format === 'pdf_letter'
      ? doc.addPage([612, 792])
      : doc.addPage([288, 432])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const mono = await doc.embedFont(StandardFonts.Courier)
  const { width, height } = page.getSize()

  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: rgb(1, 1, 1),
  })
  page.drawRectangle({
    x: 10,
    y: 10,
    width: width - 20,
    height: height - 20,
    borderColor: line,
    borderWidth: 1,
  })

  const left = 22
  let top = height - 28

  page.drawText('SHIPP', {
    x: left,
    y: top,
    size: format === 'pdf_letter' ? 18 : 14,
    font: bold,
    color: ink,
  })
  page.drawText('TEST LABEL', {
    x: left,
    y: top - 13,
    size: 7,
    font: bold,
    color: accent,
  })
  top -= 38

  const labelSize = format === 'pdf_letter' ? 10 : 8
  const lineHeight = labelSize + 3

  page.drawText('SHIP TO', {
    x: left,
    y: top,
    size: 7,
    font: bold,
    color: muted,
  })
  top -= 12
  for (const raw of data.toLines) {
    for (const text of wrap(raw, format === 'pdf_letter' ? 44 : 38)) {
      page.drawText(text, {
        x: left,
        y: top,
        size: labelSize,
        font,
        color: ink,
      })
      top -= lineHeight
    }
  }

  top -= 8
  page.drawLine({
    start: { x: left, y: top },
    end: { x: width - left, y: top },
    thickness: 0.7,
    color: line,
  })
  top -= 16

  page.drawText(data.carrier.toUpperCase(), {
    x: left,
    y: top,
    size: 11,
    font: bold,
    color: accent,
  })
  page.drawText(data.service, {
    x: left + 6,
    y: top - 12,
    size: 8,
    font,
    color: muted,
  })
  top -= 30

  if (data.returnLabel) {
    page.drawText('RETURN LABEL', {
      x: left,
      y: top,
      size: 9,
      font: bold,
      color: rgb(0.7, 0.25, 0.1),
    })
    top -= 14
  }

  page.drawText(`${data.weightOz.toFixed(1)} oz`, {
    x: left,
    y: top,
    size: 9,
    font: mono,
    color: ink,
  })
  top -= 20

  const barcodeHeight = format === 'pdf_letter' ? 70 : 46
  const barcodeWidth = width - left * 2
  drawBarcode(page, data.trackingNumber, left, top - barcodeHeight, barcodeWidth, barcodeHeight)
  top -= barcodeHeight + 12

  page.drawText(data.trackingNumber, {
    x: left,
    y: top,
    size: format === 'pdf_letter' ? 13 : 10,
    font: mono,
    color: ink,
  })
  top -= 14
  page.drawText('TRACKING NUMBER', {
    x: left,
    y: top,
    size: 6,
    font,
    color: muted,
  })

  const fromBlock = data.fromLines.join(', ')
  page.drawText('FROM', {
    x: left,
    y: 42,
    size: 6,
    font: bold,
    color: muted,
  })
  page.drawText(wrap(fromBlock, format === 'pdf_letter' ? 90 : 70)[0] ?? '', {
    x: left,
    y: 33,
    size: 6.5,
    font,
    color: muted,
  })

  if (data.test) {
    page.drawText('TEST — NOT A REAL LABEL', {
      x: width - left - 92,
      y: 14,
      size: 6,
      font: bold,
      color: rgb(0.75, 0.2, 0.2),
    })
  }

  return doc.save()
}

function drawBarcode(
  page: ReturnType<PDFDocument['addPage']>,
  value: string,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const digits = value.replace(/\D/g, '').padEnd(22, '0').slice(0, 22)
  const bars = digits.split('').flatMap((digit) => {
    const n = Number(digit)
    return [1 + (n % 3), 1 + ((n * 2) % 3)]
  })
  const unit = width / bars.reduce((sum, item) => sum + item, 0)
  let cursor = x
  let dark = true
  for (const bar of bars) {
    const barWidth = bar * unit
    if (dark) {
      page.drawRectangle({
        x: cursor,
        y,
        width: Math.max(barWidth, 0.6),
        height,
        color: ink,
      })
    }
    cursor += barWidth
    dark = !dark
  }
}

export async function makeScanFormPdf(
  rows: Array<{ trackingNumber: string; carrier: string; name: string; city: string; state: string }>,
  date: string,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const mono = await doc.embedFont(StandardFonts.Courier)

  page.drawText('USPS SCAN FORM', {
    x: 40,
    y: 740,
    size: 20,
    font: bold,
    color: ink,
  })
  page.drawText(`Manifest date: ${date}`, {
    x: 40,
    y: 718,
    size: 10,
    font,
    color: muted,
  })
  page.drawText('TEST — NOT A REAL MANIFEST', {
    x: 40,
    y: 700,
    size: 8,
    font: bold,
    color: rgb(0.75, 0.2, 0.2),
  })

  let y = 660
  page.drawText('TRACKING', { x: 40, y, size: 8, font: bold, color: muted })
  page.drawText('RECIPIENT', { x: 240, y, size: 8, font: bold, color: muted })
  page.drawText('DESTINATION', { x: 430, y, size: 8, font: bold, color: muted })
  y -= 6
  page.drawLine({ start: { x: 40, y }, end: { x: 572, y }, thickness: 0.8, color: line })
  y -= 16

  for (const row of rows) {
    page.drawText(row.trackingNumber, { x: 40, y, size: 8, font: mono, color: ink })
    page.drawText(row.name.slice(0, 30), { x: 240, y, size: 8, font, color: ink })
    page.drawText(`${row.city}, ${row.state}`, { x: 430, y, size: 8, font, color: ink })
    y -= 18
    if (y < 60) break
  }

  page.drawText(`Total: ${rows.length} shipment(s)`, {
    x: 40,
    y: 40,
    size: 9,
    font: bold,
    color: ink,
  })

  return doc.save()
}

export async function mergePdfs(files: Array<Uint8Array>): Promise<Uint8Array> {
  const merged = await PDFDocument.create()
  for (const file of files) {
    const source = await PDFDocument.load(file)
    const pages = await merged.copyPages(source, source.getPageIndices())
    for (const page of pages) merged.addPage(page)
  }
  return merged.save()
}
