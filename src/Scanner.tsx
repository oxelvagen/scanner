import { useCallback, useEffect, useRef, useState } from 'react'
import { Scanner as CameraScanner } from '@yudiel/react-qr-scanner'
import type { IDetectedBarcode, IScannerError, IScannerHandle } from '@yudiel/react-qr-scanner'
import {
  CameraIcon,
  FlashlightIcon,
  KeyboardIcon,
  ImageIcon,
  ArrowRightIcon,
  QrCodeIcon,
  LockKeyIcon,
  ScanIcon,
  CheckIcon,
} from '@phosphor-icons/react'
import { decodeFile } from './barcode'
import { prepareCameraEngine } from './scanner-engine'
import { cameraReport } from './camera-report'
import { resetDetectorDiagnostics } from './browser-detector'
import { errorText } from './model'
import type { HistoryEntry } from './model'

type Props = {
  onCode: (code: string, source: HistoryEntry['source']) => void | boolean | Promise<void | boolean>
  busy: boolean
  notify: (message: string) => void
}
const formats = [
  'qr_code',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'data_matrix',
  'pdf417',
  'aztec',
] as const
const scannerComponents = { finder: false, torch: false, zoom: false, onOff: false }
const scannerStyles = {
  container: { width: '100%', height: '100%', aspectRatio: 'auto' },
  video: { width: '100%', height: '100%', objectFit: 'cover' as const },
}
export default function Scanner({ onCode, busy, notify }: Props) {
  const scanner = useRef<IScannerHandle>(null)
  const currentCallback = useRef(onCode)
  const currentBusy = useRef(busy)
  const deliveryGate = useRef(false)
  const matches = useRef(0)
  const mounted = useRef(false)
  const sessionGeneration = useRef(0)
  const session = sessionGeneration.current
  useEffect(() => {
    currentCallback.current = onCode
    currentBusy.current = busy
  }, [onCode, busy])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [cameraState, setCameraState] = useState('start')
  const [cameraError, setCameraError] = useState('')
  const [errorKind, setErrorKind] = useState('')
  const [report, setReport] = useState('')
  const cameraFailed = cameraState === 'error'
  const [scanStatus, setScanStatus] = useState('Laddar kodläsaren…')
  const [engineReady, setEngineReady] = useState(false)
  const [pageVisible, setPageVisible] = useState(!document.hidden)
  const [delivered, setDelivered] = useState(false)
  const [retry, setRetry] = useState(0)
  const [cameraId, setCameraId] = useState('')
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [torch, setTorch] = useState(false)
  const [hasTorch, setHasTorch] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(
    null,
  )
  const [code, setCode] = useState('')
  const [reading, setReading] = useState(false)
  const track = useRef<MediaStreamTrack | null>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const handleError = useCallback(
    (error: IScannerError) => {
      if (!mounted.current || document.hidden || session !== sessionGeneration.current) return
      setCameraState('error')
      setErrorKind(error.kind)
      setScanStatus('Automatisk skanning är stoppad.')
      setCameraError(
        error.kind === 'permission-denied'
          ? 'Tillåt kamera i webbläsaren för att skanna.'
          : error.kind === 'no-camera'
            ? 'Ingen kamera hittades. Anslut en kamera, välj en bild eller ange koden.'
            : `Kameraskanningen kunde inte starta: ${error.message}`,
      )
    },
    [session],
  )
  function restart() {
    sessionGeneration.current++
    deliveryGate.current = false
    matches.current = 0
    resetDetectorDiagnostics()
    setErrorKind('')
    setReport('')
    setDelivered(false)
    setEngineReady(false)
    setCameraState('start')
    setCameraError('')
    setScanStatus('Laddar kodläsaren…')
    setRetry((value) => value + 1)
  }
  useEffect(() => {
    let active = true
    void prepareCameraEngine()
      .then(() => {
        if (active) {
          setEngineReady(true)
          setScanStatus('Startar kameran…')
        }
      })
      .catch((error) => {
        if (active) {
          setCameraState('error')
          setErrorKind('reader-start')
          setCameraError(errorText(error))
          setScanStatus('Kodläsaren kunde inte laddas.')
        }
      })
    return () => {
      active = false
    }
  }, [retry])
  useEffect(() => {
    const visibility = () => {
      sessionGeneration.current++
      setPageVisible(!document.hidden)
      if (!document.hidden && !deliveryGate.current) {
        setCameraState('start')
        setScanStatus('Startar kameran…')
      }
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])
  useEffect(() => {
    if (!engineReady || !pageVisible || delivered || cameraFailed) return
    let initialized = false
    let active = true
    const timer = setInterval(() => {
      const video = scanner.current?.getVideoElement()
      const cameraTrack = scanner.current?.getStream()?.getVideoTracks()[0]
      if (initialized || !video || video.readyState < 2 || !video.videoWidth || !cameraTrack) return
      initialized = true
      track.current = cameraTrack
      setTorch(false)
      const capabilities = cameraTrack.getCapabilities?.() as
        | (MediaTrackCapabilities & {
            torch?: boolean
            focusMode?: string[]
            zoom?: { min: number; max: number; step: number }
          })
        | undefined
      setHasTorch(Boolean(capabilities?.torch))
      setZoomRange(
        capabilities?.zoom && capabilities.zoom.max > capabilities.zoom.min
          ? capabilities.zoom
          : null,
      )
      setZoom((cameraTrack.getSettings() as MediaTrackSettings & { zoom?: number }).zoom ?? 1)
      if (capabilities?.focusMode?.includes('continuous'))
        void cameraTrack
          .applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
          .catch(() => undefined)
      setCameraState('ready')
      setScanStatus('Söker automatiskt efter streckkod eller QR-kod…')
      void navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          if (active) setCameras(devices.filter((device) => device.kind === 'videoinput'))
        })
        .catch(() => undefined)
    }, 200)
    return () => {
      active = false
      clearInterval(timer)
      track.current = null
    }
  }, [engineReady, pageVisible, delivered, retry, cameraId, cameraFailed])
  const handleScan = useCallback(
    (results: IDetectedBarcode[]) => {
      if (session === sessionGeneration.current) matches.current += results.length
      const result = results.find((item) => item.rawValue.length > 0)
      if (
        !result ||
        deliveryGate.current ||
        currentBusy.current ||
        document.hidden ||
        !mounted.current ||
        session !== sessionGeneration.current
      )
        return
      deliveryGate.current = true
      setDelivered(true)
      setScanStatus('Kod hittad – öppnar din information…')
      const raw =
        result.format === 'upc_a' && result.rawValue.length === 12
          ? `0${result.rawValue}`
          : result.rawValue
      void Promise.resolve()
        .then(() =>
          session === sessionGeneration.current && mounted.current && !document.hidden
            ? currentCallback.current(raw, 'Kamera')
            : undefined,
        )
        .then((accepted) => {
          if (accepted === false && mounted.current && session === sessionGeneration.current)
            throw new Error('Koden lästes, men informationen kunde inte öppnas. Försök igen.')
        })
        .catch((error) => {
          if (mounted.current && session === sessionGeneration.current) {
            setCameraState('error')
            setCameraError(errorText(error))
            setScanStatus('Koden lästes, men posten kunde inte öppnas.')
          }
        })
    },
    [session],
  )
  async function changeZoom(value: number) {
    const cameraTrack = track.current
    if (!cameraTrack) return
    try {
      if (torch) {
        await cameraTrack.applyConstraints({
          advanced: [{ torch: false } as MediaTrackConstraintSet],
        })
        setTorch(false)
      }
      await cameraTrack.applyConstraints({ advanced: [{ zoom: value } as MediaTrackConstraintSet] })
      setZoom((cameraTrack.getSettings() as MediaTrackSettings & { zoom?: number }).zoom ?? value)
    } catch {
      notify('Zoom kunde inte ändras på den här kameran.')
    }
  }
  async function toggleTorch() {
    try {
      await track.current?.applyConstraints({
        advanced: [{ torch: !torch } as MediaTrackConstraintSet],
      })
      setTorch(!torch)
    } catch {
      notify('Ficklampan kunde inte ändras på den här enheten.')
    }
  }
  return (
    <>
      <div className="intro scanner-intro">
        <h1>Ett minne bakom varje kod.</h1>
        <p>Skanna en streckkod eller QR-kod för att öppna din information.</p>
      </div>
      <div className="scan-grid">
        <section className="scan-workspace" aria-label="Skanna en kod">
          <div className={`camera ${cameraState}`}>
            {engineReady && pageVisible && !delivered && cameraState !== 'error' && (
              <CameraScanner
                key={`${retry}-${cameraId}`}
                ref={scanner}
                formats={[...formats]}
                constraints={
                  cameraId
                    ? {
                        deviceId: { exact: cameraId },
                        width: { ideal: 1920 },
                        height: { ideal: 1080 },
                      }
                    : { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
                }
                onScan={handleScan}
                onError={handleError}
                paused={busy}
                allowMultiple={true}
                retryDelay={100}
                scanDelay={250}
                sound={false}
                startTimeoutMs={10000}
                settleDelayMs={500}
                components={scannerComponents}
                styles={scannerStyles}
              />
            )}
            {cameraState === 'ready' ? (
              <div className="camera-caption">
                <ScanIcon size={18} />
                Håll hela koden i ramen och vänta på skärpa
              </div>
            ) : (
              <div className="camera-empty">
                <CameraIcon size={44} weight="light" />
                <h2>{cameraState === 'start' ? 'Startar kameran…' : 'Ditt kodminne är redo'}</h2>
                <p>{cameraError || 'Tillåt kamera för att börja skanna.'}</p>
                {cameraState === 'error' && (
                  <button className="on-dark" onClick={restart}>
                    Försök med kameran igen
                  </button>
                )}
              </div>
            )}
            <div className="scan-guide" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            {hasTorch && cameraState === 'ready' && (
              <button
                className={`torch ${torch ? 'enabled' : ''}`}
                onClick={() => void toggleTorch()}
                aria-label={torch ? 'Släck ficklampan' : 'Tänd ficklampan'}
              >
                <FlashlightIcon size={24} />
              </button>
            )}
            <span className="camera-formats">
              <QrCodeIcon size={16} /> QR & streckkod
            </span>
          </div>
          {cameras.length > 1 && (
            <label className="camera-choice">
              <CameraIcon size={20} /> Kamera
              <select
                aria-label="Välj kamera"
                value={cameraId}
                onChange={(e) => {
                  sessionGeneration.current++
                  setCameraState('start')
                  setCameraId(e.target.value)
                }}
              >
                <option value="">Bakre kamera (automatiskt)</option>
                {cameras.map((camera, i) => (
                  <option key={camera.deviceId} value={camera.deviceId}>
                    {camera.label || `Kamera ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="scan-status" role="status" aria-live="polite">
            <span className={cameraState === 'ready' ? 'scan-live' : ''} aria-hidden="true" />
            {scanStatus}
          </div>
          {cameraState === 'ready' && (
            <div className="scan-health">
              <span>Kamera aktiv · automatisk skanning</span>
              <button className="text-button" onClick={restart}>
                Starta om skanning
              </button>
            </div>
          )}
          {cameraState === 'ready' && zoomRange && (
            <div className="camera-zoom">
              <label htmlFor="camera-zoom">
                Zoom {zoom.toLocaleString('sv', { maximumFractionDigits: 1 })}×
              </label>
              <input
                id="camera-zoom"
                type="range"
                min={zoomRange.min}
                max={Math.min(zoomRange.max, 4)}
                step={zoomRange.step || 0.1}
                value={zoom}
                onChange={(event) => void changeZoom(Number(event.target.value))}
              />
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  void changeZoom(
                    Math.min(zoomRange.max, Math.max(zoomRange.min, zoom < 1.8 ? 2 : 1)),
                  )
                }
              >
                {zoom < 1.8 ? '2×' : '1×'}
              </button>
            </div>
          )}
          <p className="quiet camera-help">
            Håll hela koden synlig och låt kameran bli skarp. För små koder: håll mobilen lite
            längre bort och prova 2× zoom eller välj en annan kamera.
          </p>
          <details className="camera-diagnostics">
            <summary>Felsök skanning</summary>
            <p>
              Rapporten visar version och kamerastatus. Inga bilder eller koder ingår och inget
              skickas automatiskt.
            </p>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setReport(
                  cameraReport({
                    cameraState,
                    engineReady,
                    errorKind,
                    matches: matches.current,
                    video: scanner.current?.getVideoElement() ?? null,
                    track: scanner.current?.getStream()?.getVideoTracks()[0] ?? null,
                  }),
                )
              }
            >
              Visa kamerarapport
            </button>
            {report && (
              <>
                <textarea aria-label="Kamerarapport" readOnly value={report} rows={12} />
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    void (
                      navigator.clipboard?.writeText(report) ??
                      Promise.reject(new Error('Clipboard unavailable'))
                    )
                      .then(() => notify('Kamerarapporten är kopierad.'))
                      .catch(() => notify('Markera och kopiera rapporten i textrutan.'))
                  }}
                >
                  Kopiera kamerarapport
                </button>
              </>
            )}
          </details>
          <form
            className="manual"
            onSubmit={(e) => {
              e.preventDefault()
              if (!busy && code) currentCallback.current(code, 'Manuell')
            }}
          >
            <label htmlFor="manual-code">
              <KeyboardIcon size={19} />
              Eller ange koden manuellt
            </label>
            <div className="input-action">
              <input
                id="manual-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Skriv din kod…"
                maxLength={8192}
                autoComplete="off"
              />
              <button className="primary" disabled={busy || !code}>
                Öppna med kod
                <ArrowRightIcon size={18} />
              </button>
            </div>
          </form>
          <button
            className="text-button image-read"
            disabled={reading || busy}
            onClick={() => imageInput.current?.click()}
          >
            <ImageIcon size={19} />
            {reading ? 'Läser bilden…' : 'Läs en kod från en bild'}
          </button>
          <input
            ref={imageInput}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Bild med streckkod eller QR-kod"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (!f) return
              setReading(true)
              void decodeFile(f)
                .then((result) => currentCallback.current(result, 'Bild'))
                .catch((error) => notify(errorText(error)))
                .finally(() => {
                  setReading(false)
                  e.target.value = ''
                })
            }}
          />
        </section>
        <LockedPanel onCreate={() => document.getElementById('manual-code')?.focus()} />
      </div>
      <div className="journey">
        <span>
          <ScanIcon size={28} />
          <b>1.</b> Skanna koden
        </span>
        <i />
        <span>
          <ImageIcon size={28} />
          <b>2.</b> Visa ditt minne
        </span>
        <i />
        <span>
          <LockKeyIcon size={28} />
          <b>3.</b> Lås igen
        </span>
      </div>
      <p className="quiet assurance">
        <CheckIcon size={16} /> Inget konto. Ingen molnlagring. Bara ditt kodminne.
      </p>
    </>
  )
}
export function LockedPanel({
  onCreate,
  onUnlock,
  count,
}: {
  onCreate?: () => void
  onUnlock?: () => void
  count?: number
}) {
  return (
    <section className="vault-locked" aria-label="Låsta bilder">
      <LockKeyIcon size={78} weight="light" />
      <h2>Bilderna är låsta</h2>
      <p>Endast rätt kod öppnar bilderna.</p>
      <div className="locked-tiles" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <div key={n}>
            <LockKeyIcon size={30} weight="light" />
          </div>
        ))}
      </div>
      {count !== undefined && (
        <span className="quiet">
          {count} skyddade {count === 1 ? 'bild' : 'bilder'}
        </span>
      )}
      <p className="vault-note">Låses igen när du lämnar posten.</p>
      <button className="secondary" onClick={onUnlock || onCreate}>
        {onUnlock ? 'Lås upp med kod' : 'Lägg till en ny kod'}
      </button>
    </section>
  )
}
