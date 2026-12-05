import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  RGBLuminanceSource,
  NotFoundException,
  ChecksumException,
  FormatException,
  QRCodeReader,
  MultiFormatOneDReader,
  DataMatrixReader,
  AztecCodeReader,
  PDF417Reader,
} from '@zxing/library'

const hints = new Map<DecodeHintType, unknown>([
  [
    DecodeHintType.POSSIBLE_FORMATS,
    [
      BarcodeFormat.QR_CODE,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.CODE_93,
      BarcodeFormat.ITF,
      BarcodeFormat.CODABAR,
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.PDF_417,
      BarcodeFormat.AZTEC,
    ],
  ],
  [DecodeHintType.TRY_HARDER, true],
])
const readers = [
  new QRCodeReader(),
  new MultiFormatOneDReader(hints),
  new DataMatrixReader(),
  new AztecCodeReader(),
  new PDF417Reader(),
]
function read(luminance: Uint8ClampedArray, width: number, height: number): string | null {
  const bitmap = new BinaryBitmap(
    new HybridBinarizer(new RGBLuminanceSource(luminance, width, height)),
  )
  for (const reader of readers) {
    try {
      const result = reader.decode(bitmap, hints)
      const raw = result.getText()
      return result.getBarcodeFormat() === BarcodeFormat.UPC_A && raw.length === 12
        ? `0${raw}`
        : raw
    } catch (e) {
      if (!(
        e instanceof NotFoundException ||
        e instanceof ChecksumException ||
        e instanceof FormatException
      ))
        throw e
    } finally {
      reader.reset()
    }
  }
  return null
}
export function decodePixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  const luminance = new Uint8ClampedArray(width * height)
  for (let i = 0; i < luminance.length; i++) {
    const gray = (rgba[i * 4] + 2 * rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 4
    const alpha = rgba[i * 4 + 3] / 255
    luminance[i] = gray * alpha + 255 * (1 - alpha)
  }
  const result = read(luminance, width, height)
  if (result) return result
  const rotated = new Uint8ClampedArray(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) rotated[x * height + height - y - 1] = luminance[y * width + x]
  return read(rotated, height, width)
}
export function decodeImage(
  source: CanvasImageSource,
  width: number,
  height: number,
): string | null {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1400 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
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
    const code = decodeImage(image, image.naturalWidth, image.naturalHeight)
    if (!code)
      throw new Error('Ingen läsbar kod hittades. Prova en skarpare bild med hela koden synlig.')
    return code
  } finally {
    URL.revokeObjectURL(url)
  }
}
