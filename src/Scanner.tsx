import { useEffect, useRef, useState } from 'react'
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
import { createCameraReader, withDeadline } from './camera-reader'
import { errorText } from './model'
import type { HistoryEntry } from './model'

type Props = {
  onCode: (code: string, source: HistoryEntry['source']) => void | boolean | Promise<void | boolean>
  busy: boolean
  notify: (message: string) => void
}
export default function Scanner({ onCode, busy, notify }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const currentCallback = useRef(onCode)
  const currentBusy = useRef(busy)
  useEffect(() => {
    currentCallback.current = onCode
    currentBusy.current = busy
  }, [onCode, busy])
  const [cameraState, setCameraState] = useState('start')
  const [cameraError, setCameraError] = useState('')
  const [scanStatus, setScanStatus] = useState('Väntar på kameran…')
  const [frames, setFrames] = useState(0)
  const [retry, setRetry] = useState(0)
  const [cameraId, setCameraId] = useState('')
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [torch, setTorch] = useState(false)
  const [hasTorch, setHasTorch] = useState(false)
  const [code, setCode] = useState('')
  const [reading, setReading] = useState(false)
  const track = useRef<MediaStreamTrack | null>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let active = true
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout>
    let delivered = false
    let generation = 0
    let scanning = false
    let lastFrameAt = Date.now()
    const watchdog = setInterval(() => {
      if (
        active &&
        scanning &&
        !delivered &&
        !document.hidden &&
        Date.now() - lastFrameAt > 10000
      ) {
        setScanStatus(
          'Ingen bildruta har kunnat läsas. Starta om skanningen eller välj en annan kamera.',
        )
      }
    }, 2000)
    async function start() {
      const run = ++generation
      scanning = false
      const readFrame = createCameraReader()
      lastFrameAt = Date.now()
      setFrames(0)
      setScanStatus('Startar automatisk kodläsning…')
      const isCurrent = () => active && run === generation
      stream?.getTracks().forEach((t) => t.stop())
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error('Kameran kräver HTTPS och en webbläsare med kamerastöd.')
        const acquired = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...(cameraId
              ? { deviceId: { exact: cameraId } }
              : { facingMode: { ideal: 'environment' } }),
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        })
        if (!isCurrent()) {
          acquired.getTracks().forEach((t) => t.stop())
          return
        }
        stream = acquired
        track.current = acquired.getVideoTracks()[0]
        setTorch(false)
        // Autofocus is optional; unsupported focus constraints must not stop scanning.
        const capabilities = track.current.getCapabilities?.() as
          (MediaTrackCapabilities & { focusMode?: string[] }) | undefined
        if (capabilities?.focusMode?.includes('continuous')) {
          void track.current
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            })
            .catch(() => undefined)
        }
        if (!isCurrent()) return
        void navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            if (isCurrent()) setCameras(devices.filter((device) => device.kind === 'videoinput'))
          })
          .catch(() => undefined)
        if (!isCurrent()) return
        setHasTorch(
          Boolean(
            (
              (track.current.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
                torch?: boolean
              }
            ).torch,
          ),
        )
        if (video.current) {
          video.current.srcObject = stream
          await withDeadline(video.current.play(), 8000)
        }
        if (!isCurrent()) return
        scanning = true
        setCameraState('ready')
        setScanStatus('Söker automatiskt efter streckkod eller QR-kod…')
        setCameraError('')
        async function tick() {
          if (!isCurrent() || delivered) return
          const v = video.current
          if (!currentBusy.current && !document.hidden && v && v.readyState >= 2 && v.videoWidth) {
            try {
              lastFrameAt = Date.now()
              const result = await readFrame(v)
              if (isCurrent()) setFrames((count) => count + 1)
              if (!isCurrent() || document.hidden || delivered) return
              if (result) {
                delivered = true
                scanning = false
                stream?.getTracks().forEach((t) => t.stop())
                setScanStatus('Kod hittad – öppnar din information…')
                try {
                  const accepted = await currentCallback.current(result, 'Kamera')
                  if (accepted === false && isCurrent()) {
                    delivered = false
                    setCameraState('error')
                    scanning = false
                    setScanStatus('Koden lästes, men informationen kunde inte öppnas.')
                    setCameraError(
                      'Försök igen. Ett meddelande med orsaken visas om datalagringen inte fungerar.',
                    )
                  }
                } catch (error) {
                  if (isCurrent()) {
                    delivered = false
                    setCameraState('error')
                    scanning = false
                    setScanStatus('Automatisk skanning är stoppad.')
                    setCameraError(errorText(error))
                  }
                }
                return
              }
            } catch (error) {
              if (!isCurrent() || document.hidden) return
              stream?.getTracks().forEach((t) => t.stop())
              setCameraState('error')
              scanning = false
              setScanStatus('Automatisk skanning är stoppad.')
              setCameraError(
                'Kodläsaren kunde inte starta. ' +
                  errorText(error) +
                  ' Starta om skanningen eller ange koden manuellt.',
              )
              return
            }
          }
          if (isCurrent() && !delivered && !document.hidden)
            timer = setTimeout(() => void tick(), 200)
        }
        void tick()
      } catch (e) {
        if (!isCurrent()) return
        stream?.getTracks().forEach((t) => t.stop())
        setCameraState('error')
        scanning = false
        setScanStatus('Automatisk skanning är stoppad.')
        setCameraError(
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Tillåt kamera i webbläsarens adressfält. Du kan också ange koden eller läsa en bild.'
            : e instanceof DOMException && e.name === 'NotFoundError'
              ? 'Ingen kamera hittades. Anslut en kamera, välj en bild eller ange koden.'
              : 'Kameran kunde inte startas. Kontrollera kamerabehörigheten eller använd en bild.',
        )
      }
    }
    void start()
    const visibility = () => {
      clearTimeout(timer)
      if (document.hidden) {
        scanning = false
        generation++
        stream?.getTracks().forEach((t) => t.stop())
      } else if (active && !delivered) {
        setCameraState('start')
        void start()
      }
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active = false
      generation++
      clearInterval(watchdog)
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      track.current = null
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [retry, cameraId])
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
            <video ref={video} muted autoPlay playsInline aria-label="Kameraförhandsvisning" />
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
                  <button
                    className="on-dark"
                    onClick={() => {
                      setCameraState('start')
                      setRetry((n) => n + 1)
                    }}
                  >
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
              <span>{frames > 0 ? 'Kamerabilder läses' : 'Väntar på första kamerabilden'}</span>
              <button
                className="text-button"
                onClick={() => {
                  setCameraState('start')
                  setRetry((value) => value + 1)
                }}
              >
                Starta om skanning
              </button>
            </div>
          )}
          <p className="quiet camera-help">
            Håll stilla med hela koden synlig. Om bilden är oskarp, flytta mobilen lite längre bort
            eller välj en annan kamera.
          </p>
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
