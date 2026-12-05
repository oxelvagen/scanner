import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Ship and precache the reader with the app: no CDN or image uploads.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })

// Linear readers scan horizontal/vertical lines. Extra angles also cover short,
// tilted product labels, for which no single horizontal line crosses every bar.
function rotateFrame(data: Uint8ClampedArray, width: number, height: number, angle: number) {
  const radians = (angle * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const outWidth = Math.ceil(Math.abs(width * cos) + Math.abs(height * sin))
  const outHeight = Math.ceil(Math.abs(width * sin) + Math.abs(height * cos))
  const output = new Uint8ClampedArray(outWidth * outHeight * 4).fill(255)
  for (let y = 0; y < outHeight; y++) {
    for (let x = 0; x < outWidth; x++) {
      const dx = x - outWidth / 2
      const dy = y - outHeight / 2
      const sx = Math.round(dx * cos + dy * sin + width / 2)
      const sy = Math.round(-dx * sin + dy * cos + height / 2)
      if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue
      const from = (sy * width + sx) * 4
      const to = (y * outWidth + x) * 4
      output[to] = data[from]
      output[to + 1] = data[from + 1]
      output[to + 2] = data[from + 2]
    }
  }
  return { data: output, width: outWidth, height: outHeight, colorSpace: 'srgb' as const }
}

export async function decodePixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<string | null> {
  // Composite transparent uploaded images onto white, just like paper labels.
  const data = new Uint8ClampedArray(rgba.length)
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255
    for (let c = 0; c < 3; c++) data[i + c] = rgba[i + c] * alpha + 255 * (1 - alpha)
    data[i + 3] = 255
  }
  for (const angle of [0, -30, 30]) {
    const frame =
      angle === 0
        ? { data, width, height, colorSpace: 'srgb' as const }
        : rotateFrame(data, width, height, angle)
    const results = await readBarcodes(frame, {
      formats: [
        'EAN13',
        'EAN8',
        'UPCA',
        'UPCE',
        'Code128',
        'Code39',
        'Code93',
        'ITF',
        'Codabar',
        'QRCode',
        'DataMatrix',
        'PDF417',
        'Aztec',
        'DataBar',
      ],
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      maxNumberOfSymbols: 1,
      textMode: 'Plain',
    })
    const result = results.find((item) => item.isValid && item.text.length > 0)
    if (result)
      return result.format === 'UPCA' && result.text.length === 12 ? `0${result.text}` : result.text
  }
  return null
}

export async function decodeImage(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<string | null> {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1920 / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Webbläsaren kan inte läsa kamerabilden.')
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return decodePixels(
    ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    canvas.width,
    canvas.height,
  )
}

export async function decodeFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const code = await decodeImage(image, image.naturalWidth, image.naturalHeight)
    if (!code)
      throw new Error('Ingen läsbar kod hittades. Prova en skarpare bild med hela koden synlig.')
    return code
  } finally {
    URL.revokeObjectURL(url)
  }
}
