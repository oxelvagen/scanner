import { afterEach, expect, it, vi } from 'vitest'
import { createCameraReader, withDeadline } from './camera-reader'
import { decodeImage } from './barcode'
vi.mock('./barcode', () => ({ decodeImage: vi.fn() }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.useRealTimers()
})
const video = { videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement
it('använder reservläsaren när den inbyggda inte hittar en kod', async () => {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['qr_code']
      detect = async () => []
    },
  )
  vi.mocked(decodeImage).mockResolvedValue('0012345678905')
  expect(await createCameraReader()(video)).toBe('0012345678905')
})
it('fortsätter med reservläsaren när den inbyggda kastar fel', async () => {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13']
      detect = async () => {
        throw new Error('Unsupported device')
      }
    },
  )
  vi.mocked(decodeImage).mockResolvedValue('0012345678905')
  expect(await createCameraReader()(video)).toBe('0012345678905')
})
it('väntar inte obegränsat på en kodläsare som inte svarar', async () => {
  vi.useFakeTimers()
  const result = withDeadline(new Promise<never>(() => undefined), 1500)
  const assertion = expect(result).rejects.toThrow('Kodläsningen svarar inte')
  await vi.advanceTimersByTimeAsync(1500)
  await assertion
})
it('normaliserar UPC-A på samma sätt som den lokala läsaren', async () => {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['upc_a']
      detect = async () => [{ rawValue: '012345678905', format: 'upc_a' }]
    },
  )
  expect(await createCameraReader()(video)).toBe('0012345678905')
  expect(decodeImage).not.toHaveBeenCalled()
})
it('behåller fungerande inbyggd avläsning om reservläsaren inte startar', async () => {
  const detect = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ rawValue: '0012345678905', format: 'ean_13' }])
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13']
      detect = detect
    },
  )
  vi.mocked(decodeImage).mockRejectedValue(new Error('WASM unavailable'))
  const reader = createCameraReader()
  expect(await reader(video)).toBeNull()
  expect(await reader(video)).toBe('0012345678905')
})
