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
import { decodeFile, decodeImage } from './barcode'
import { errorText } from './model'
import type { HistoryEntry } from './model'

type Props = {
  onCode: (code: string, source: HistoryEntry['source']) => void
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
  const [retry, setRetry] = useState(0)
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
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error('Kameran kräver HTTPS och en webbläsare med kamerastöd.')
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })
        if (!active) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        track.current = stream.getVideoTracks()[0]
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
          await video.current.play()
        }
        if (!active) return
        setCameraState('ready')
        setCameraError('')
        function tick() {
          if (!active || delivered) return
          const v = video.current
          if (!currentBusy.current && !document.hidden && v && v.readyState >= 2 && v.videoWidth) {
            try {
              const result = decodeImage(v, v.videoWidth, v.videoHeight)
              if (result) {
                delivered = true
                stream?.getTracks().forEach((t) => t.stop())
                currentCallback.current(result, 'Kamera')
                return
              }
            } catch {
              /* An incomplete frame is retried. */
            }
          }
          timer = setTimeout(tick, 350)
        }
        tick()
      } catch (e) {
        stream?.getTracks().forEach((t) => t.stop())
        if (!active) return
        setCameraState('error')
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
      if (document.hidden) stream?.getTracks().forEach((t) => t.stop())
      else if (active && !delivered) {
        setCameraState('start')
        void start()
      }
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active = false
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      track.current = null
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [retry])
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
                Placera koden i ramen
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
