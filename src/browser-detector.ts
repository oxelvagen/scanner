// Exact Vite alias for barcode-detector/ponyfill, used by the camera component.
// Import through /pure to keep this adapter from resolving back to itself.
import { BarcodeDetector as WasmDetector } from 'barcode-detector/pure'
import type { BarcodeDetectorOptions, DetectedBarcode } from 'barcode-detector/pure'
import { visibleCameraRegion } from './camera-region'
export { prepareZXingModule, setZXingModuleOverrides } from 'barcode-detector/pure'

type Source = Parameters<WasmDetector['detect']>[0]
type NativeDetector = { detect(source: Source): Promise<DetectedBarcode[]> }
type NativeConstructor = {
  new (options: { formats: string[] }): NativeDetector
  getSupportedFormats(): Promise<string[]>
}
const metrics = {
  attempts: 0,
  completed: 0,
  nativeAttempts: 0,
  wasmAttempts: 0,
  nativeAvailable: false,
  nativeErrors: 0,
  wasmErrors: 0,
  captureWidth: 0,
  captureHeight: 0,
  lastDurationMs: 0,
}
export function detectorDiagnostics() {
  return { ...metrics }
}
export function resetDetectorDiagnostics() {
  for (const key of Object.keys(metrics) as (keyof typeof metrics)[]) {
    if (key !== 'nativeAvailable') Object.assign(metrics, { [key]: 0 })
  }
}
function deadline<T>(task: Promise<T>, delay: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Detector timeout')), delay)
    }),
  ]).finally(() => clearTimeout(timer))
}
export class BarcodeDetector {
  private native: NativeDetector | null = null
  private nativeReady: Promise<void>
  private fallback: WasmDetector
  private fallbackFailed = false
  private nativeEmptyFrames = 0
  private canvas: HTMLCanvasElement | null = null
  constructor(options: BarcodeDetectorOptions = {}) {
    this.fallback = new WasmDetector(options)
    this.nativeReady = this.prepareNative(options)
  }
  static getSupportedFormats() {
    return WasmDetector.getSupportedFormats()
  }
  private async prepareNative(options: BarcodeDetectorOptions) {
    const Native = (globalThis as typeof globalThis & { BarcodeDetector?: NativeConstructor })
      .BarcodeDetector
    if (!Native) return
    try {
      const supported = await deadline(Native.getSupportedFormats(), 1200)
      const selected =
        options.formats?.includes('any') || !options.formats?.length
          ? supported
          : options.formats.filter((format) => supported.includes(format))
      if (selected.length) {
        this.native = new Native({ formats: [...selected] })
        metrics.nativeAvailable = true
      }
    } catch {
      metrics.nativeErrors++
    }
  }
  private capture(source: Source): Source {
    if (!(source instanceof HTMLVideoElement)) return source
    const box = source.getBoundingClientRect()
    const region = visibleCameraRegion(source.videoWidth, source.videoHeight, box.width, box.height)
    metrics.captureWidth = region.width
    metrics.captureHeight = region.height
    if (box.width <= 0 || box.height <= 0) return source
    this.canvas ??= document.createElement('canvas')
    if (this.canvas.width !== region.width) this.canvas.width = region.width
    if (this.canvas.height !== region.height) this.canvas.height = region.height
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Kamerabilden kunde inte läsas.')
    ctx.drawImage(
      source,
      region.x,
      region.y,
      region.width,
      region.height,
      0,
      0,
      region.width,
      region.height,
    )
    return this.canvas
  }
  async detect(source: Source): Promise<DetectedBarcode[]> {
    const started = performance.now()
    metrics.attempts++
    try {
      await this.nativeReady
      if (
        source instanceof HTMLVideoElement &&
        (source.readyState < 2 || !source.videoWidth || !source.videoHeight)
      )
        return []
      const captured = this.capture(source)
      if (this.native) {
        try {
          metrics.nativeAttempts++
          const result = await deadline(this.native.detect(captured), 1500)
          if (result.length) return result
          // Keep the native camera path responsive. Try the reserve periodically.
          if (++this.nativeEmptyFrames % 4 !== 0) return []
        } catch {
          this.native = null
          metrics.nativeErrors++
        }
      }
      if (this.fallbackFailed && this.native) return []
      metrics.wasmAttempts++
      try {
        return await this.fallback.detect(captured)
      } catch (error) {
        metrics.wasmErrors++
        if (!this.native) throw error
        this.fallbackFailed = true
        return []
      }
    } finally {
      metrics.completed++
      metrics.lastDurationMs = Math.round(performance.now() - started)
    }
  }
}
