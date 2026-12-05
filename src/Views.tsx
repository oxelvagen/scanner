import { version as appVersion } from '../package.json'
import { useRef, useState } from 'react'
import {
  MagnifyingGlassIcon,
  PlusIcon,
  LockKeyIcon,
  CaretRightIcon,
  DatabaseIcon,
  ClockCounterClockwiseIcon,
  TrashIcon,
  DownloadSimpleIcon,
  UploadSimpleIcon,
  DeviceMobileIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react'
import type { HistoryEntry, MemoryRecord, Settings } from './model'
import type { MemoryDatabase } from './db'
import { date } from './format'
import { download, exportCsv, exportZip, importZip } from './backup'

export function DatabaseView({
  records,
  onOpen,
  onNew,
}: {
  records: MemoryRecord[]
  onOpen: (r: MemoryRecord) => void
  onNew: () => void
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState('updated')
  const categories = [...new Set(records.map((r) => r.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'sv'),
  )
  const visible = records
    .filter(
      (r) =>
        (!category || category === r.category) &&
        [
          r.name,
          r.description,
          r.category,
          r.notes,
          ...r.fields.flatMap((f) => [f.name, f.value]),
        ].some((v) => v.toLocaleLowerCase('sv').includes(query.toLocaleLowerCase('sv'))),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, 'sv')
        : sort === 'oldest'
          ? a.createdAt - b.createdAt
          : b.updatedAt - a.updatedAt,
    )
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DITT PERSONLIGA ARKIV</span>
          <h1>Din databas</h1>
          <p>All din information, samlad bakom dina koder.</p>
        </div>
        <button className="primary" onClick={onNew}>
          <PlusIcon />
          Lägg till kod
        </button>
      </div>
      <div className="filters">
        <label className="search-box">
          <MagnifyingGlassIcon size={21} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sök i ditt kodminne…"
            aria-label="Sök i databasen"
          />
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filtrera kategori"
        >
          <option value="">Alla kategorier</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortera poster">
          <option value="updated">Senast ändrad</option>
          <option value="name">Namn A–Ö</option>
          <option value="oldest">Äldst först</option>
        </select>
      </div>
      <div className="collection-heading">
        <span>
          {visible.length} {visible.length === 1 ? 'post' : 'poster'}
        </span>
        <span>
          <LockKeyIcon size={16} />
          Bilder öppnas bara med rätt kod
        </span>
      </div>
      {visible.length ? (
        <div className="record-list">
          {visible.map((r) => (
            <button key={r.id} className="record-list-row" onClick={() => onOpen(r)}>
              <div className="list-icon">
                <DatabaseIcon size={25} />
              </div>
              <div className="list-main">
                <h2>{r.name}</h2>
                <p>{r.description || 'Ditt sparade kodminne'}</p>
                <span>{r.category || 'Utan kategori'}</span>
              </div>
              <div className="list-meta">
                <span className="image-count">
                  <LockKeyIcon size={17} />
                  {r.images.length} bilder
                </span>
                <time>{date(r.updatedAt)}</time>
              </div>
              <CaretRightIcon size={21} />
            </button>
          ))}
        </div>
      ) : (
        <div className="empty">
          <DatabaseIcon size={52} weight="light" />
          <h2>{records.length ? 'Inga matchande minnen' : 'Ditt kodminne börjar här'}</h2>
          <p>
            {records.length
              ? 'Prova en annan sökning eller kategori.'
              : 'Skanna en kod och spara din första post.'}
          </p>
          {!records.length && (
            <button className="primary" onClick={onNew}>
              Skanna din första kod
            </button>
          )}
        </div>
      )}
    </>
  )
}
export function HistoryView({
  history,
  records,
  onOpen,
  onClear,
}: {
  history: HistoryEntry[]
  records: MemoryRecord[]
  onOpen: (r: MemoryRecord) => void
  onClear: () => void
}) {
  const byLookup = new Map(records.map((r) => [r.lookup, r]))
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DINA SENASTE UPPSLAG</span>
          <h1>Skanningshistorik</h1>
          <p>{history.length} skanningar. Ditt senaste minne först.</p>
        </div>
        <button className="secondary" disabled={!history.length} onClick={onClear}>
          <TrashIcon />
          Rensa historik
        </button>
      </div>
      {history.length ? (
        <div className="record-list">
          {history.map((e) => {
            const record = byLookup.get(e.lookup)
            return (
              <button
                key={e.id}
                className="record-list-row"
                disabled={!record}
                onClick={() => record && onOpen(record)}
              >
                <div className="list-icon">
                  <ClockCounterClockwiseIcon size={25} />
                </div>
                <div className="list-main">
                  <h2>{record?.name || 'Okänd eller raderad kod'}</h2>
                  <p>{e.source} · Bilder förblir låsta</p>
                </div>
                <time>{date(e.at)}</time>
                {record && <CaretRightIcon size={21} />}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="empty">
          <ClockCounterClockwiseIcon size={52} weight="light" />
          <h2>Inga skanningar ännu</h2>
          <p>Dina skanningar och manuella uppslag visas här.</p>
        </div>
      )}
    </>
  )
}
export function SettingsView({
  db,
  settings,
  onSettings,
  count,
  operation,
  refresh,
  notify,
}: {
  db: MemoryDatabase
  settings: Settings
  onSettings: (s: Settings) => void
  count: number
  operation: (f: () => Promise<void>) => Promise<void>
  refresh: () => Promise<void>
  notify: (s: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [day] = useState(() => new Date().toISOString().slice(0, 10))
  return (
    <>
      <div className="intro">
        <span className="eyebrow">GÖR CODEMEMORY TILL DITT</span>
        <h1>Inställningar</h1>
        <p>Lokalt, privat och precis som du vill ha det.</p>
      </div>
      <div className="settings-layout">
        <div>
          <section className="settings-section">
            <h2>Utseende</h2>
            <label>
              Tema
              <select
                value={settings.theme}
                onChange={(e) =>
                  onSettings({ ...settings, theme: e.target.value as Settings['theme'] })
                }
              >
                <option value="system">Följ systemet</option>
                <option value="light">Ljust</option>
                <option value="dark">Mörkt</option>
              </select>
            </label>
          </section>
          <section className="settings-section">
            <h2>Skanningsfeedback</h2>
            <label className="toggle-row">
              Ljud vid lyckad skanning
              <input
                type="checkbox"
                role="switch"
                checked={settings.sound}
                onChange={(e) => onSettings({ ...settings, sound: e.target.checked })}
              />
            </label>
            <label className="toggle-row">
              Vibration vid lyckad skanning
              <input
                type="checkbox"
                role="switch"
                checked={settings.vibration}
                onChange={(e) => onSettings({ ...settings, vibration: e.target.checked })}
              />
            </label>
            <p className="quiet">Ljud och vibration beror på enhetens och webbläsarens stöd.</p>
          </section>
          <section className="settings-section">
            <h2>Säkerhetskopiering</h2>
            <p>
              {count} sparade poster. ZIP innehåller hela databasen, historiken och de krypterade
              bilderna.
            </p>
            <div className="settings-buttons">
              <button
                className="primary"
                onClick={() =>
                  void operation(async () => {
                    download(await exportZip(db), `CodeMemory-${day}.zip`)
                    notify('Säkerhetskopian är klar. Spara filen på en säker plats.')
                  })
                }
              >
                <DownloadSimpleIcon />
                Exportera säkerhetskopia
              </button>
              <button className="secondary" onClick={() => input.current?.click()}>
                <UploadSimpleIcon />
                Importera ZIP
              </button>
              <button
                className="secondary"
                onClick={() =>
                  void operation(async () => {
                    download(await exportCsv(db), `CodeMemory-${day}.csv`)
                    notify('CSV-filen har exporterats.')
                  })
                }
              >
                <DownloadSimpleIcon />
                Exportera CSV
              </button>
            </div>
            <input
              ref={input}
              className="sr-only"
              type="file"
              accept=".zip,application/zip"
              aria-label="Importera ZIP-säkerhetskopia"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (
                  !file ||
                  !confirm(
                    'Importera säkerhetskopian? Poster med samma kod ersätts. Övriga poster bevaras. Exportera gärna en säkerhetskopia först.',
                  )
                )
                  return
                void operation(async () => {
                  const n = await importZip(db, file)
                  await refresh()
                  notify(`Import klar: ${n} poster.`)
                })
              }}
            />
            <p className="quiet">
              CSV innehåller information och kodfingeravtryck. Själva koderna och bilderna lämnas
              utanför. Använd ZIP för en fullständig återställning.
            </p>
          </section>
        </div>
        <aside className="settings-aside">
          <ShieldCheckIcon size={45} weight="light" />
          <h2>Lokalt. Privat. Ditt.</h2>
          <p>
            Uppgifterna sparas i den här webbläsaren, på den här enheten. Bilderna krypteras och
            öppnas med rätt kod.
          </p>
          <p>
            Rensad webbplatsdata eller privat surfning kan radera ditt kodminne. Ta en
            ZIP-säkerhetskopia regelbundet.
          </p>
          <hr />
          <DeviceMobileIcon size={32} />
          <h3>Installera CodeMemory</h3>
          <p>
            <strong>Android och dator:</strong> välj Installera app i webbläsarens meny eller
            adressfält.
          </p>
          <p>
            <strong>iPhone:</strong> öppna i Safari, tryck på Dela och välj Lägg till på hemskärmen.
          </p>
          <p className="quiet">
            Öppna appen online en gång. Därefter kan du skanna och använda dina minnen offline.
          </p>
          <hr />
          <p className="quiet">
            CodeMemory {appVersion} · Bilder låses även vid appbyte och efter två minuters
            inaktivitet.
          </p>
        </aside>
      </div>
    </>
  )
}
