import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ScanIcon,
  DatabaseIcon,
  ClockCounterClockwiseIcon,
  GearIcon,
  LockKeyIcon,
  QrCodeIcon,
  ArrowLeftIcon,
  XIcon,
  ArrowClockwiseIcon,
  CheckCircleIcon,
  WarningCircleIcon,
  CircleNotchIcon,
} from '@phosphor-icons/react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import Scanner from './Scanner'
import { MemoryDatabase } from './db'
import { fingerprint, newSalt, vaultKey, decryptImage } from './crypto'
import { blankRecord, defaultSettings, errorText, validCode } from './model'
import type { HistoryEntry, MemoryRecord, Settings } from './model'
import { DatabaseView, HistoryView, SettingsView } from './Views'
import { Editor, RecordView } from './Record'
import './layout.css'

const database = new MemoryDatabase()
const nav = [
  { name: 'Skanna', Icon: ScanIcon },
  { name: 'Databas', Icon: DatabaseIcon },
  { name: 'Historik', Icon: ClockCounterClockwiseIcon },
  { name: 'Inställningar', Icon: GearIcon },
]
function gtinAlias(code: string): string | null {
  if (!/^\d{12}$/.test(code) && !/^0\d{12}$/.test(code)) return null
  if ([...code].reverse().reduce((sum, n, i) => sum + Number(n) * (i % 2 ? 3 : 1), 0) % 10)
    return null
  return code.length === 12 ? `0${code}` : code.slice(1)
}
function feedback(settings: Settings) {
  if (settings.vibration) navigator.vibrate?.(80)
  if (settings.sound) {
    try {
      const audio = new AudioContext()
      const oscillator = audio.createOscillator()
      const volume = audio.createGain()
      volume.gain.value = 0.07
      oscillator.frequency.value = 880
      oscillator.connect(volume)
      volume.connect(audio.destination)
      oscillator.start()
      oscillator.stop(audio.currentTime + 0.1)
      oscillator.onended = () => {
        void audio.close()
      }
    } catch {
      /* Silent mode and browser audio restrictions are respected. */
    }
  }
}
export default function App() {
  const [tab, setTab] = useState(0)
  const [records, setRecords] = useState<MemoryRecord[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [selected, setSelected] = useState<MemoryRecord | null>(null)
  const [unlocked, setUnlocked] = useState<{ code: string; key: CryptoKey } | null>(null)
  const [draft, setDraft] = useState<MemoryRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [notice, setNotice] = useState('')
  const [unlockInput, setUnlockInput] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [fatal, setFatal] = useState('')
  const draftRef = useRef(draft)
  const lockGeneration = useRef(0)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  const scanGate = useRef(false)
  const refresh = useCallback(async () => {
    const [r, h, s] = await Promise.all([database.all(), database.history(), database.settings()])
    setRecords(r)
    setHistory(h)
    setSettings(s)
  }, [])
  const notify = useCallback((message: string) => setNotice(message), [])
  useEffect(() => {
    const task = Promise.resolve()
      .then(refresh)
      .then(() => setReady(true))
      .catch(() =>
        setFatal(
          'Den lokala databasen kunde inte öppnas. Tillåt webbplatslagring och ladda om sidan.',
        ),
      )
    void task
  }, [refresh])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 6500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
    const media = matchMedia('(prefers-color-scheme: dark)')
    function sync() {
      document.documentElement.classList.toggle(
        'dark',
        settings.theme === 'dark' || (settings.theme === 'system' && media.matches),
      )
    }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [settings.theme])
  const lock = useCallback(() => {
    lockGeneration.current++
    setUnlocked(null)
    setDraft(null)
    setUnlockInput(null)
    setSelected((previous) => (previous?.name ? previous : null))
  }, [])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(lock, 2 * 60 * 1000)
    }
    const hidden = () => {
      if (document.hidden) lock()
    }
    const events = ['pointerdown', 'keydown', 'touchstart'] as const
    events.forEach((event) => window.addEventListener(event, reset, { passive: true }))
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', lock)
    reset()
    return () => {
      clearTimeout(timer)
      events.forEach((event) => window.removeEventListener(event, reset))
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', lock)
    }
  }, [lock])
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => {
      if (draftRef.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [])
  async function operation(task: () => Promise<void>) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await task()
    } catch (e) {
      notify(errorText(e))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  function navigate(next: number) {
    if (busyRef.current || (draft && !confirm('Lämna redigeringen och kasta osparade ändringar?')))
      return
    lock()
    setSelected(null)
    scanGate.current = false
    setTab(next)
    setNotice('')
    window.scrollTo(0, 0)
  }
  async function scan(code: string, source: HistoryEntry['source'], expected?: MemoryRecord) {
    if (scanGate.current || busyRef.current) return false
    scanGate.current = true
    const generation = lockGeneration.current
    let opened = false
    await operation(async () => {
      validCode(code)
      let actual = code
      let lookup = await fingerprint(code)
      let found = await database.find(lookup)
      const alias = gtinAlias(code)
      if (!found && alias) {
        const otherLookup = await fingerprint(alias)
        const other = await database.find(otherLookup)
        if (other) {
          actual = alias
          lookup = otherLookup
          found = other
        }
      }
      if (expected && found?.id !== expected.id)
        throw new Error('Koden hör inte till den här posten. Försök igen.')
      const record = found ?? blankRecord(lookup, newSalt())
      const key = await vaultKey(actual, record.salt)
      if (record.images.length) await decryptImage(record.images[0], key, record.id)
      if (document.hidden || generation !== lockGeneration.current) return
      await database.log(lookup, source)
      setSelected(record)
      setUnlocked({ code: actual, key })
      setUnlockInput(null)
      setDraft(null)
      setNotice('')
      opened = true
      feedback(settings)
      await refresh()
      window.scrollTo(0, 0)
    })
    scanGate.current = opened
    return opened
  }
  function open(record: MemoryRecord) {
    lock()
    setSelected(record)
    scanGate.current = true
    window.scrollTo(0, 0)
  }
  function startEdit() {
    if (!unlocked) {
      scanGate.current = false
      setUnlockInput('')
      return
    }
    setDraft(structuredClone(selected!))
    setNotice('')
  }
  async function save(record: MemoryRecord) {
    await operation(async () => {
      const updated = {
        ...record,
        name: record.name.trim(),
        category: record.category.trim(),
        updatedAt: Date.now(),
      }
      await database.save(updated)
      setSelected(updated)
      setDraft(null)
      await refresh()
      notify('Posten har sparats.')
      void navigator.storage?.persist?.().catch(() => {})
    })
  }
  async function remove() {
    if (
      !selected ||
      !confirm(`Radera ${selected.name} och alla tillhörande bilder? Detta går inte att ångra.`)
    )
      return
    await operation(async () => {
      await database.remove(selected.id)
      lock()
      setSelected(null)
      scanGate.current = false
      await refresh()
      notify('Posten har raderats.')
    })
  }
  async function updateSettings(next: Settings) {
    await operation(async () => {
      await database.setSettings(next)
      setSettings(next)
    })
  }
  const {
    needRefresh: [updateAvailable],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) {
        setInterval(
          () => {
            if (navigator.onLine) void registration.update().catch(() => {})
          },
          60 * 60 * 1000,
        )
      }
    },
    onRegisterError() {
      notify('Offlineinstallationen kunde inte slutföras. Öppna appen igen när du är online.')
    },
  })
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault()
            navigate(0)
          }}
        >
          <ScanIcon size={34} weight="bold" />
          <span>CodeMemory</span>
        </a>
        <nav aria-label="Huvudmeny">
          {nav.map(({ name, Icon }, i) => (
            <button
              key={name}
              className={tab === i ? 'active' : ''}
              onClick={() => navigate(i)}
              aria-current={tab === i ? 'page' : undefined}
            >
              <Icon size={25} />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <LockKeyIcon size={19} />
          <span>Ditt privata kodminne</span>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div>
            <span className="crumb-brand">CodeMemory</span>
            <span className="crumb-slash">/</span>
            <b>{nav[tab].name}</b>
          </div>
          <span className="format-pill">
            <QrCodeIcon size={16} />
            Streckkod + QR
          </span>
        </header>
        {fatal ? (
          <div className="empty">
            <WarningCircleIcon size={48} />
            <h1>Lagringen är inte tillgänglig</h1>
            <p>{fatal}</p>
            <button className="primary" onClick={() => location.reload()}>
              Försök igen
            </button>
          </div>
        ) : !ready ? (
          <div className="empty">
            <CircleNotchIcon className="spin" size={40} />
            <p>Öppnar ditt kodminne…</p>
          </div>
        ) : selected ? (
          <>
            <button className="text-button back" onClick={() => navigate(tab)}>
              <ArrowLeftIcon />
              Tillbaka till {nav[tab].name.toLowerCase()}
            </button>
            {draft && unlocked ? (
              <Editor
                record={draft}
                vaultKey={unlocked.key}
                onChange={setDraft}
                onSave={() => void save(draft)}
                onCancel={() => {
                  if (confirm('Kasta dina osparade ändringar?')) setDraft(null)
                }}
                categories={[...new Set(records.map((r) => r.category).filter(Boolean))]}
                notify={notify}
                busy={busy}
              />
            ) : (
              <RecordView
                record={selected}
                unlocked={unlocked}
                onEdit={startEdit}
                onLock={lock}
                onUnlock={() => {
                  scanGate.current = false
                  setUnlockInput('')
                }}
                onDelete={() => void remove()}
                notify={notify}
              />
            )}
          </>
        ) : tab === 0 ? (
          <Scanner onCode={(code, source) => scan(code, source)} busy={busy} notify={notify} />
        ) : tab === 1 ? (
          <DatabaseView records={records} onOpen={open} onNew={() => navigate(0)} />
        ) : tab === 2 ? (
          <HistoryView
            history={history}
            records={records}
            onOpen={open}
            onClear={() => {
              if (confirm('Rensa all skanningshistorik? Sparade poster bevaras.'))
                void operation(async () => {
                  await database.clearHistory()
                  await refresh()
                })
            }}
          />
        ) : (
          <SettingsView
            db={database}
            settings={settings}
            onSettings={(next) => void updateSettings(next)}
            count={records.length}
            operation={operation}
            refresh={refresh}
            notify={notify}
          />
        )}
      </main>
      {notice && (
        <div role="status" className="toast">
          <CheckCircleIcon size={23} />
          <span>{notice}</span>
          <button aria-label="Stäng meddelande" onClick={() => setNotice('')}>
            <XIcon size={20} />
          </button>
        </div>
      )}
      {(updateAvailable || offlineReady) && (
        <div className="update-banner">
          <ArrowClockwiseIcon size={22} />
          <span>
            {updateAvailable
              ? 'En ny version av CodeMemory finns.'
              : 'CodeMemory är redo att användas offline.'}
          </span>
          {updateAvailable ? (
            <button
              onClick={() => {
                if (!draft || confirm('Uppdatera appen och kasta osparade ändringar?')) {
                  lock()
                  void updateServiceWorker(true)
                }
              }}
            >
              Uppdatera
            </button>
          ) : (
            <button onClick={() => setOfflineReady(false)}>Okej</button>
          )}
        </div>
      )}
      {busy && (
        <div className="busy-overlay" role="status" aria-live="polite">
          <div>
            <CircleNotchIcon className="spin" size={28} />
            Arbetar…
          </div>
        </div>
      )}
      {unlockInput !== null && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="unlock-title">
            <button
              className="icon-button modal-close"
              aria-label="Stäng"
              onClick={() => setUnlockInput(null)}
            >
              <XIcon />
            </button>
            <LockKeyIcon size={42} />
            <h2 id="unlock-title">Öppna med rätt kod</h2>
            <p>
              Ange koden som hör till {selected?.name || 'posten'}. Bilderna låses igen när du
              lämnar sidan.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                scanGate.current = false
                void scan(unlockInput, 'Manuell', selected ?? undefined)
              }}
            >
              <label htmlFor="unlock-code">Streckkod eller QR-innehåll</label>
              <input
                id="unlock-code"
                autoFocus
                autoComplete="off"
                type="password"
                value={unlockInput}
                onChange={(e) => setUnlockInput(e.target.value)}
              />
              <button className="primary" disabled={!unlockInput || busy}>
                Lås upp bilderna
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
