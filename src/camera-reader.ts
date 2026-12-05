import { decodeImage } from './barcode'

type Detection = { rawValue: string; format: string }
type Detector = { detect(source: HTMLVideoElement): Promise<Detection[]> }
type DetectorConstructor = {
  new (options: { formats: string[] }): Detector
  getSupportedFormats(): Promise<string[]>
}
const formats = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'qr_code',
  'data_matrix',
  'pdf417',
  'aztec',
]

// A fresh reader per camera session keeps a failing platform implementation from
// disabling detection in subsequent sessions. Unsupported APIs use the local reader.
export function createCameraReader() {
  let native: Detector | null = null
  let initialized = false
  let fallbackFailed = false
  return async (video: HTMLVideoElement): Promise<string | null> => {
    if (!initialized) {
      initialized = true
      const Constructor = (
        globalThis as typeof globalThis & { BarcodeDetector?: DetectorConstructor }
      ).BarcodeDetector
      if (Constructor) {
        try {
          const supported = await withDeadline(Constructor.getSupportedFormats(), 1500)
          const selected = formats.filter((format) => supported.includes(format))
          if (selected.length) native = new Constructor({ formats: selected })
        } catch {
          /* The bundled offline reader remains available. */
        }
      }
    }
    if (native) {
      try {
        const results = await withDeadline(native.detect(video), 1500)
        const result = results.find((item) => item.rawValue.length > 0)
        if (result)
          return result.format === 'upc_a' && result.rawValue.length === 12
            ? `0${result.rawValue}`
            : result.rawValue
      } catch {
        native = null
      }
    }
    if (fallbackFailed && native) return null
    try {
      return await withDeadline(decodeImage(video, video.videoWidth, video.videoHeight), 8000)
    } catch (error) {
      if (!native) throw error
      // A broken WASM download must not stop a functioning native detector.
      fallbackFailed = true
      return null
    }
  }
}

export function withDeadline<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Kodläsningen svarar inte. Starta om skanningen.')),
        milliseconds,
      )
    }),
  ]).finally(() => clearTimeout(timer))
}
