// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import sharp from 'sharp'
import QRCode from 'qrcode'
import bwipjs from 'bwip-js/node'
import App from './App'
import Scanner from './Scanner'
import { MemoryDatabase } from './db'
import { blankRecord } from './model'
import { fingerprint, newSalt } from './crypto'
import './barcode-test-setup'
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  }),
}))
let cleanup: (() => Promise<void>) | undefined
afterEach(async () => {
  await cleanup?.()
  cleanup = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const barcodeValue = '0012345678905'
async function frame(kind: 'ean13' | 'qr') {
  const image =
    kind === 'qr'
      ? await QRCode.toBuffer('CodeMemory – blåbär', { width: 300, margin: 4 })
      : await bwipjs.toBuffer({
          bcid: 'ean13',
          text: barcodeValue,
          scale: 3,
          height: 25,
          padding: 20,
          backgroundcolor: 'FFFFFF',
        })
  const data = await sharp({
    create: { width: 1280, height: 720, channels: 4, background: '#eee9df' },
  })
    .composite([{ input: image, gravity: 'center' }])
    .blur(0.4)
    .raw()
    .toBuffer()
  return new Uint8ClampedArray(data)
}
function streamFixture() {
  const stop = vi.fn()
  const applyConstraints = vi.fn().mockResolvedValue(undefined)
  const track = {
    stop,
    applyConstraints,
    getSettings: () => ({ facingMode: 'environment' }),
    getCapabilities: () => ({ focusMode: ['continuous'] }),
  }
  const stream = new MediaStream()
  stream.getTracks = () => [track as unknown as MediaStreamTrack]
  stream.getVideoTracks = () => [track as unknown as MediaStreamTrack]
  stream.removeTrack = vi.fn()
  return { stream, stop }
}
async function mount(
  getUserMedia: () => Promise<MediaStream>,
  pixels: Uint8ClampedArray,
  renderApp = false,
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('isSecureContext', true)
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('navigator', {
    userAgent: 'Test camera',
    mediaDevices: {
      getUserMedia: vi.fn(getUserMedia),
      enumerateDevices: vi.fn().mockResolvedValue([]),
    },
  })
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2)
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
    configurable: true,
    get: () => 1280,
  })
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
    configurable: true,
    get: () => 720,
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: () => ({ data: pixels, width: 1280, height: 720, colorSpace: 'srgb' }),
  } as unknown as CanvasRenderingContext2D)
  const onCode = vi.fn()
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
  return { container, onCode }
}
async function eventually(assertion: () => void) {
  await vi.waitFor(
    async () => {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30))
      })
      assertion()
    },
    { timeout: 3000 },
  )
}
it.each(['ean13', 'qr'] as const)(
  'avkodar %s genom den riktiga skannerkomponenten och levererar träffen en gång',
  async (kind) => {
    const { stream, stop } = streamFixture()
    const { onCode } = await mount(async () => stream, await frame(kind))
    await eventually(() =>
      expect(onCode).toHaveBeenCalledWith(
        kind === 'qr' ? 'CodeMemory – blåbär' : barcodeValue,
        'Kamera',
      ),
    )
    expect(onCode).toHaveBeenCalledOnce()
    await eventually(() => expect(stop).toHaveBeenCalled())
  },
)
it('visar fel när kamerabehörigheten nekas', async () => {
  const { container, onCode } = await mount(async () => {
    throw new DOMException('Denied', 'NotAllowedError')
  }, new Uint8ClampedArray(0))
  await eventually(() => expect(container.textContent).toContain('Tillåt kamera'))
  expect(onCode).not.toHaveBeenCalled()
})
it.each([false, true])(
  'öppnar automatiskt resultatet genom App; sparad post: %s',
  async (known) => {
    if (known) {
      const db = new MemoryDatabase()
      await db.save({
        ...blankRecord(await fingerprint(barcodeValue), newSalt()),
        name: 'Automatiskt öppnad post',
      })
      await db.close()
    }
    const { stream } = streamFixture()
    const { container } = await mount(async () => stream, await frame('ean13'), true)
    await eventually(() =>
      expect(container.textContent).toContain(
        known ? 'Automatiskt öppnad post' : 'Vad vill du komma ihåg?',
      ),
    )
    expect(container.textContent).toContain(barcodeValue)
  },
)
it('frigör en sent beviljad kamera när vyn redan stängts', async () => {
  const { stream, stop } = streamFixture()
  let grant: (stream: MediaStream) => void = () => undefined
  const permission = new Promise<MediaStream>((resolve) => {
    grant = resolve
  })
  const { onCode } = await mount(() => permission, await frame('ean13'))
  await eventually(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled())
  await cleanup?.()
  cleanup = undefined
  await act(async () => {
    grant(stream)
    await permission
  })
  await eventually(() => expect(stop).toHaveBeenCalled())
  expect(onCode).not.toHaveBeenCalled()
})
it.each([0, 1])('återupptar skanningen efter videostatus %i', async (unavailableState) => {
  const { stream } = streamFixture()
  const { onCode } = await mount(async () => stream, await frame('ean13'))
  let ready = 2
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockImplementation(() => ready)
  const raf = window.requestAnimationFrame.bind(window)
  let drop = true
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
    raf((time) => {
      if (drop) {
        drop = false
        ready = unavailableState
        callback(time)
        ready = 2
      } else callback(time)
    }),
  )
  await eventually(() => expect(onCode).toHaveBeenCalledWith(barcodeValue, 'Kamera'))
})
it('använder Chromes inbyggda läsare när den hittar en kod som WASM missar', async () => {
  const detect = vi.fn().mockResolvedValue([{ rawValue: 'chrome-qr', format: 'qr_code' }])
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['qr_code', 'ean_13']
      detect = detect
    },
  )
  const { stream } = streamFixture()
  const { onCode } = await mount(
    async () => stream,
    new Uint8ClampedArray(1280 * 720 * 4).fill(255),
  )
  await eventually(() => expect(onCode).toHaveBeenCalledWith('chrome-qr', 'Kamera'))
  expect(detect).toHaveBeenCalled()
})
it('använder WASM-reserven om Chromes inbyggda läsare ger fel', async () => {
  const detect = vi
    .fn()
    .mockRejectedValue(new DOMException('Service unavailable', 'NotSupportedError'))
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13']
      detect = detect
    },
  )
  const { stream } = streamFixture()
  const { onCode } = await mount(async () => stream, await frame('ean13'))
  await eventually(() => expect(onCode).toHaveBeenCalledWith(barcodeValue, 'Kamera'))
  expect(detect).toHaveBeenCalled()
})
it('erbjuder 2× zoom när kameran stöder det', async () => {
  const { stream } = streamFixture()
  const track = stream.getVideoTracks()[0]
  let zoom = 1
  vi.spyOn(track, 'getCapabilities').mockReturnValue({
    zoom: { min: 1, max: 4, step: 0.1 },
  } as MediaTrackCapabilities)
  vi.spyOn(track, 'getSettings').mockImplementation(() => ({ zoom }) as MediaTrackSettings)
  vi.spyOn(track, 'applyConstraints').mockImplementation(async (constraints) => {
    zoom = (constraints?.advanced?.[0] as MediaTrackConstraintSet & { zoom?: number })?.zoom ?? zoom
  })
  const { container } = await mount(
    async () => stream,
    new Uint8ClampedArray(1280 * 720 * 4).fill(255),
  )
  await eventually(() => expect(container.querySelector('#camera-zoom')).not.toBeNull())
  const button = [...container.querySelectorAll('button')].find(
    (button) => button.textContent === '2×',
  )
  await act(async () => button?.click())
  await eventually(() => expect(zoom).toBe(2))
  expect(container.textContent).toContain('Zoom 2×')
})
