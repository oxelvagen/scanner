// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { MemoryDatabase } from './db'
import { blankRecord } from './model'
import { fingerprint, newSalt } from './crypto'
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  }),
}))
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import sharp from 'sharp'
import bwipjs from 'bwip-js/node'
import QRCode from 'qrcode'
import Scanner from './Scanner'
import './barcode-test-setup'

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
let cleanup: (() => Promise<void>) | undefined
afterEach(async () => {
  await cleanup?.()
  cleanup = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function cameraFrame(kind: 'ean13' | 'qr') {
  const image =
    kind === 'qr'
      ? await QRCode.toBuffer('CodeMemory – blåbär', { width: 300, margin: 4 })
      : await bwipjs.toBuffer({
          bcid: 'ean13',
          text: '0012345678905',
          scale: 3,
          height: 12,
          padding: 15,
          backgroundcolor: 'FFFFFF',
        })
  const tilted = await sharp(image).rotate(30, { background: '#eee9df' }).png().toBuffer()
  return sharp({ create: { width: 1280, height: 720, channels: 4, background: '#eee9df' } })
    .composite([{ input: tilted, gravity: 'center' }])
    .blur(0.4)
    .raw()
    .toBuffer()
}
async function mountScanner(
  getUserMedia: () => Promise<MediaStream>,
  pixels: Buffer,
  canvasFailure = false,
  renderApp = false,
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  const onCode = vi.fn()
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: vi.fn(getUserMedia),
      enumerateDevices: vi.fn().mockResolvedValue([]),
    },
  })
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2)
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
    configurable: true,
    get: () => 1280,
  })
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
    configurable: true,
    get: () => 720,
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    canvasFailure
      ? null
      : ({
          drawImage: vi.fn(),
          getImageData: () => ({ data: new Uint8ClampedArray(pixels) }),
        } as unknown as CanvasRenderingContext2D),
  )
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  cleanup = async () => {
    await act(async () => root.unmount())
    container.remove()
  }
  await act(async () =>
    root.render(renderApp ? <App /> : <Scanner onCode={onCode} busy={false} notify={vi.fn()} />),
  )
  return { onCode, container }
}
function streamFixture() {
  const stop = vi.fn()
  const applyConstraints = vi.fn().mockResolvedValue(undefined)
  const track = { stop, applyConstraints, getCapabilities: () => ({ focusMode: ['continuous'] }) }
  const stream = new MediaStream()
  stream.getTracks = () => [track as unknown as MediaStreamTrack]
  stream.getVideoTracks = () => [track as unknown as MediaStreamTrack]
  return { stream, stop, applyConstraints }
}
it.each(['ean13', 'qr'] as const)(
  'levererar %s från kameraflödet och stoppar kameran efter en träff',
  async (kind) => {
    const { stream, stop, applyConstraints } = streamFixture()
    const { onCode } = await mountScanner(async () => stream, await cameraFrame(kind))
    await act(async () => {
      await vi.waitFor(() => expect(onCode).toHaveBeenCalledOnce())
    })
    expect(onCode).toHaveBeenCalledWith(
      kind === 'qr' ? 'CodeMemory – blåbär' : '0012345678905',
      'Kamera',
    )
    expect(stop).toHaveBeenCalledOnce()
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(onCode).toHaveBeenCalledOnce()
  },
)
it('stoppar en sent beviljad kamera när skannervyn redan är stängd', async () => {
  const { stream, stop } = streamFixture()
  let grant: (stream: MediaStream) => void = () => undefined
  const permission = new Promise<MediaStream>((resolve) => {
    grant = resolve
  })
  const { onCode } = await mountScanner(() => permission, await cameraFrame('ean13'))
  await cleanup?.()
  cleanup = undefined
  await act(async () => {
    grant(stream)
    await permission
  })
  expect(stop).toHaveBeenCalledOnce()
  expect(onCode).not.toHaveBeenCalled()
})
it('visar en förklaring när kameraåtkomst nekas', async () => {
  const { onCode, container } = await mountScanner(async () => {
    throw new DOMException('Denied', 'NotAllowedError')
  }, Buffer.alloc(0))
  expect(container.textContent).toContain('Tillåt kamera')
  expect(onCode).not.toHaveBeenCalled()
})

it('visar fel och stannar om kamerabilden inte kan avkodas', async () => {
  const { stream, stop } = streamFixture()
  const { onCode, container } = await mountScanner(async () => stream, Buffer.alloc(0), true)
  await act(async () => {
    await vi.waitFor(() => expect(container.textContent).toContain('Kodläsaren kunde inte starta'))
  })
  expect(stop).toHaveBeenCalledOnce()
  expect(onCode).not.toHaveBeenCalled()
})
it('öppnar automatiskt från enhetens kodläsare utan att behöva läsa en canvas', async () => {
  const detect = vi.fn().mockResolvedValue([{ rawValue: '0012345678905', format: 'ean_13' }])
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13', 'qr_code']
      detect = detect
    },
  )
  const { stream } = streamFixture()
  const { onCode } = await mountScanner(async () => stream, Buffer.alloc(0), true)
  await act(async () => {
    await vi.waitFor(() => expect(onCode).toHaveBeenCalledWith('0012345678905', 'Kamera'))
  })
  expect(detect).toHaveBeenCalledOnce()
})

it.each([false, true])('går automatiskt vidare till resultatet; sparad post: %s', async (known) => {
  const code = known ? '7350123456789' : '0000001234'
  if (known) {
    const db = new MemoryDatabase()
    await db.save({
      ...blankRecord(await fingerprint(code), newSalt()),
      name: 'Automatiskt öppnad post',
    })
    await db.close()
  }
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['code_128']
      detect = async () => [{ rawValue: code, format: 'code_128' }]
    },
  )
  const { stream } = streamFixture()
  const { container } = await mountScanner(async () => stream, Buffer.alloc(0), true, true)
  await vi.waitFor(
    async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
      expect(container.textContent).toContain(
        known ? 'Automatiskt öppnad post' : 'Vad vill du komma ihåg?',
      )
    },
    { timeout: 3000 },
  )
  expect(container.textContent).toContain(code)
  expect(container.textContent).not.toContain('Söker automatiskt')
})
it('låter inte fokusinställningen blockera automatisk skanning', async () => {
  const { stream, applyConstraints } = streamFixture()
  applyConstraints.mockImplementation(() => new Promise(() => undefined))
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['qr_code']
      detect = async () => [{ rawValue: 'auto-qr', format: 'qr_code' }]
    },
  )
  const { onCode } = await mountScanner(async () => stream, Buffer.alloc(0), true)
  await act(async () => {
    await vi.waitFor(() => expect(onCode).toHaveBeenCalledWith('auto-qr', 'Kamera'))
  })
})
