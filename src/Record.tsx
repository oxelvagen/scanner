import { useEffect, useRef, useState } from 'react'
import {
  LockKeyIcon,
  LockOpenIcon,
  PencilSimpleIcon,
  TrashIcon,
  CopyIcon,
  ShareNetworkIcon,
  PlusIcon,
  ImageIcon,
  XIcon,
  ArrowSquareOutIcon,
  DownloadSimpleIcon,
  CheckIcon,
  FloppyDiskIcon,
} from '@phosphor-icons/react'
import { decryptImage, encryptImage } from './crypto'
import { download } from './backup'
import { errorText, fieldLabels, fieldTypes } from './model'
import type { MemoryRecord, VaultImage } from './model'
import { LockedPanel } from './Scanner'
import { date } from './format'

function recordText(record: MemoryRecord, code?: string) {
  return [
    record.name,
    code ? `Kod: ${code}` : 'Kod: låst',
    record.description,
    record.category && `Kategori: ${record.category}`,
    record.notes,
    ...record.fields.map(
      (f) => `${f.name}: ${f.type === 'checkbox' ? (f.value === 'true' ? 'Ja' : 'Nej') : f.value}`,
    ),
  ]
    .filter(Boolean)
    .join('\n')
}

function Gallery({
  images,
  vaultKey,
  recordId,
  notify,
  remove,
}: {
  images: VaultImage[]
  vaultKey: CryptoKey
  recordId: string
  notify: (message: string) => void
  remove?: (id: string) => void
}) {
  const [pictures, setPictures] = useState<{ id: string; url: string; blob: Blob }[]>([])
  const [expanded, setExpanded] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    const urls: string[] = []
    void Promise.all(
      images.map(async (image) => {
        const blob = await decryptImage(image, vaultKey, recordId)
        const url = URL.createObjectURL(blob)
        urls.push(url)
        return { id: image.id, url, blob }
      }),
    )
      .then((result) => {
        if (active) setPictures(result)
        else urls.forEach(URL.revokeObjectURL)
      })
      .catch((e) => {
        urls.forEach(URL.revokeObjectURL)
        if (active) notify(errorText(e))
      })
    return () => {
      active = false
      urls.forEach(URL.revokeObjectURL)
    }
  }, [images, vaultKey, recordId, notify])
  const picture = pictures.find((p) => p.id === expanded)
  return (
    <>
      <div className="gallery">
        {pictures.map((p, index) => (
          <figure key={p.id}>
            <button className="photo-button" onClick={() => setExpanded(p.id)}>
              <img src={p.url} alt={`Sparad bild ${index + 1}`} />
            </button>
            {remove && (
              <button
                className="photo-remove"
                aria-label={`Ta bort bild ${index + 1}`}
                onClick={() => remove(p.id)}
              >
                <XIcon size={18} />
              </button>
            )}
          </figure>
        ))}
      </div>
      {picture && (
        <div className="modal-backdrop" onClick={() => setExpanded(null)}>
          <section
            className="photo-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Förstorad bild"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="icon-button modal-close"
              aria-label="Stäng bild"
              onClick={() => setExpanded(null)}
            >
              <XIcon />
            </button>
            <img src={picture.url} alt="Förstorad sparad bild" />
            <button
              className="secondary"
              onClick={() =>
                download(picture.blob, `CodeMemory-bild.${picture.blob.type.split('/')[1]}`)
              }
            >
              <DownloadSimpleIcon />
              Hämta bild
            </button>
          </section>
        </div>
      )}
    </>
  )
}
export function RecordView({
  record,
  unlocked,
  onEdit,
  onLock,
  onUnlock,
  onDelete,
  notify,
}: {
  record: MemoryRecord
  unlocked: { code: string; key: CryptoKey } | null
  onEdit: () => void
  onLock: () => void
  onUnlock: () => void
  onDelete: () => void
  notify: (message: string) => void
}) {
  const unknown = !record.name
  async function copy() {
    try {
      await navigator.clipboard.writeText(recordText(record, unlocked?.code))
      notify('Informationen har kopierats.')
    } catch {
      notify('Webbläsaren tillät inte kopiering. Använd dela eller markera texten.')
    }
  }
  async function share() {
    try {
      const data: ShareData = { title: record.name, text: recordText(record, unlocked?.code) }
      if (unlocked && record.images.length) {
        const files = await Promise.all(
          record.images.map(
            async (image, i) =>
              new File(
                [await decryptImage(image, unlocked.key, record.id)],
                `CodeMemory-${i + 1}.${image.mime.split('/')[1]}`,
                { type: image.mime },
              ),
          ),
        )
        if (navigator.canShare?.({ files })) data.files = files
      }
      if (navigator.share && navigator.canShare?.(data)) await navigator.share(data)
      else await copy()
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        notify('Informationen kunde inte delas. Prova att kopiera den.')
    }
  }
  return (
    <section className="record-view">
      <div className="record-title">
        <div>
          <span className={`status-pill ${unlocked ? 'unlocked' : ''}`}>
            {unlocked ? <LockOpenIcon /> : <LockKeyIcon />}
            {unknown ? 'Ny kod' : unlocked ? 'Öppnad med din kod' : 'Bilderna är låsta'}
          </span>
          <h1>{record.name || 'Vad vill du komma ihåg?'}</h1>
          <p className="record-code">{unlocked ? unlocked.code : '•••• •••• ••••'}</p>
        </div>
        {unlocked && !unknown && (
          <button className="secondary" onClick={onLock}>
            <LockKeyIcon />
            Lås bilderna
          </button>
        )}
      </div>
      {unknown ? (
        <div className="new-record">
          <div className="new-icon">
            <PlusIcon size={42} />
          </div>
          <h2>Ge koden ett minne</h2>
          <p>
            Koden finns inte i din databas ännu. Lägg till information och bilder som du vill hitta
            nästa gång.
          </p>
          <button className="primary" onClick={onEdit}>
            <PlusIcon />
            Skapa ny post
          </button>
        </div>
      ) : (
        <>
          <div className="record-grid">
            <div className="record-information">
              {record.category && <span className="category-pill">{record.category}</span>}
              {record.description && (
                <div className="read-value">
                  <h3>Beskrivning</h3>
                  <p>{record.description}</p>
                </div>
              )}
              {record.notes && (
                <div className="read-value">
                  <h3>Anteckningar</h3>
                  <p>{record.notes}</p>
                </div>
              )}
              {record.fields.map((field) => (
                <div className="read-value" key={field.id}>
                  <h3>{field.name}</h3>
                  {field.type === 'checkbox' ? (
                    <p className="check-value">
                      <CheckIcon />
                      {field.value === 'true' ? 'Ja' : 'Nej'}
                    </p>
                  ) : field.type === 'url' && field.value ? (
                    <a
                      href={/^https?:\/\//i.test(field.value) ? field.value : undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {field.value}
                      <ArrowSquareOutIcon size={16} />
                    </a>
                  ) : (
                    <p>{field.value || '—'}</p>
                  )}
                </div>
              ))}
              <p className="quiet record-dates">
                Skapad {date(record.createdAt)}
                <br />
                Ändrad {date(record.updatedAt)}
              </p>
            </div>
            <div className="record-images">
              {unlocked ? (
                <>
                  <div className="section-heading">
                    <h2>Bilder</h2>
                    <span className="status-pill unlocked">
                      <LockOpenIcon />
                      Upplåsta
                    </span>
                  </div>
                  {record.images.length ? (
                    <Gallery
                      images={record.images}
                      vaultKey={unlocked.key}
                      recordId={record.id}
                      notify={notify}
                    />
                  ) : (
                    <div className="empty compact">
                      <ImageIcon size={38} />
                      <p>Inga bilder ännu.</p>
                      <button className="text-button" onClick={onEdit}>
                        Lägg till bilder
                      </button>
                    </div>
                  )}
                  <p className="quiet">
                    <LockKeyIcon size={16} />
                    Bilderna låses när du lämnar posten eller byter app.
                  </p>
                </>
              ) : (
                <LockedPanel onUnlock={onUnlock} count={record.images.length} />
              )}
            </div>
          </div>
          <div className="record-actions">
            <button className="primary" onClick={onEdit}>
              <PencilSimpleIcon />
              Redigera information
            </button>
            <button className="secondary" onClick={() => void copy()}>
              <CopyIcon />
              Kopiera
            </button>
            <button className="secondary" onClick={() => void share()}>
              <ShareNetworkIcon />
              Dela
            </button>
            <button className="text-button danger" onClick={onDelete}>
              <TrashIcon />
              Radera
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export function Editor({
  record,
  vaultKey,
  onChange,
  onSave,
  onCancel,
  categories,
  notify,
  busy,
}: {
  record: MemoryRecord
  vaultKey: CryptoKey
  onChange: (record: MemoryRecord) => void
  onSave: () => void
  onCancel: () => void
  categories: string[]
  notify: (message: string) => void
  busy: boolean
}) {
  const [uploading, setUploading] = useState(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const [newType, setNewType] = useState<(typeof fieldTypes)[number]>('text')
  const picker = useRef<HTMLInputElement>(null)
  function change(key: 'name' | 'description' | 'category' | 'notes', value: string) {
    onChange({ ...record, [key]: value })
  }
  async function addImages(files: FileList | null) {
    if (!files) return
    setUploading(true)
    try {
      const images: VaultImage[] = []
      for (const file of Array.from(files)) {
        const img = new Image()
        const url = URL.createObjectURL(file)
        try {
          img.src = url
          await img.decode()
        } finally {
          URL.revokeObjectURL(url)
        }
        images.push(await encryptImage(file, vaultKey, record.id))
      }
      if (active.current) onChange({ ...record, images: [...record.images, ...images] })
    } catch (e) {
      if (active.current) notify(errorText(e))
    } finally {
      if (active.current) setUploading(false)
    }
  }
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (!uploading && !busy) onSave()
      }}
    >
      <div className="intro">
        <span className="eyebrow">DITT KODMINNE</span>
        <h1>{record.name ? 'Redigera ditt minne' : 'Skapa ett nytt minne'}</h1>
        <p>Din information. Dina fält. Bilder som bara rätt kod öppnar.</p>
      </div>
      <fieldset disabled={busy || uploading} className="editor-fields">
        <div className="editor-grid">
          <div className="field-stack">
            <label>
              Namn <span>*</span>
              <input
                value={record.name}
                required
                onChange={(e) => change('name', e.target.value)}
                placeholder="Vad vill du komma ihåg?"
              />
            </label>
            <label>
              Beskrivning
              <textarea
                value={record.description}
                onChange={(e) => change('description', e.target.value)}
                rows={4}
              />
            </label>
            <label>
              Kategori
              <input
                value={record.category}
                list="categories"
                onChange={(e) => change('category', e.target.value)}
                placeholder="Välj eller skriv en kategori"
              />
              <datalist id="categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <label>
              Anteckningar
              <textarea
                value={record.notes}
                onChange={(e) => change('notes', e.target.value)}
                rows={4}
              />
            </label>
          </div>
          <section className="editor-image-section">
            <div className="section-heading">
              <h2>Bilder</h2>
              <span className="quiet">
                <LockKeyIcon size={16} />
                Kodlåsta
              </span>
            </div>
            {record.images.length ? (
              <Gallery
                images={record.images}
                vaultKey={vaultKey}
                recordId={record.id}
                notify={notify}
                remove={(id) =>
                  onChange({ ...record, images: record.images.filter((image) => image.id !== id) })
                }
              />
            ) : (
              <div className="image-drop">
                <ImageIcon size={44} weight="light" />
                <h3>Ge minnet en bild</h3>
                <p>Bilderna sparas krypterat på den här enheten.</p>
              </div>
            )}
            <button
              type="button"
              className="secondary full"
              onClick={() => picker.current?.click()}
            >
              <PlusIcon />
              {uploading ? 'Skyddar bilderna…' : 'Lägg till bilder'}
            </button>
            <input
              ref={picker}
              className="sr-only"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              aria-label="Lägg till skyddade bilder"
              onChange={(e) => {
                void addImages(e.target.files)
                e.target.value = ''
              }}
            />
            <p className="quiet">JPG, PNG, WebP, GIF eller AVIF. Högst 20 MB per bild.</p>
          </section>
        </div>
        <section className="custom-fields">
          <div className="section-heading">
            <div>
              <h2>Egna informationsfält</h2>
              <p className="quiet">Lägg till så många fält du behöver.</p>
            </div>
          </div>
          {record.fields.map((f) => (
            <div key={f.id} className="custom-row">
              <label>
                Fältnamn <span>*</span>
                <input
                  required
                  value={f.name}
                  onChange={(e) =>
                    onChange({
                      ...record,
                      fields: record.fields.map((v) =>
                        v.id === f.id ? { ...v, name: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
              <label>
                {fieldLabels[f.type]}
                {f.type === 'checkbox' ? (
                  <span className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={f.value === 'true'}
                      onChange={(e) =>
                        onChange({
                          ...record,
                          fields: record.fields.map((v) =>
                            v.id === f.id ? { ...v, value: String(e.target.checked) } : v,
                          ),
                        })
                      }
                    />
                    {f.value === 'true' ? 'Ja' : 'Nej'}
                  </span>
                ) : (
                  <input
                    type={f.type === 'date' ? 'date' : f.type === 'url' ? 'url' : 'text'}
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    value={f.value}
                    onChange={(e) =>
                      onChange({
                        ...record,
                        fields: record.fields.map((v) =>
                          v.id === f.id ? { ...v, value: e.target.value } : v,
                        ),
                      })
                    }
                  />
                )}
              </label>
              <button
                type="button"
                className="icon-button danger"
                aria-label={`Ta bort fält ${f.name}`}
                onClick={() =>
                  onChange({ ...record, fields: record.fields.filter((v) => v.id !== f.id) })
                }
              >
                <TrashIcon />
              </button>
            </div>
          ))}
          <div className="add-field">
            <label className="sr-only" htmlFor="field-type">
              Fälttyp
            </label>
            <select
              id="field-type"
              value={newType}
              onChange={(e) => setNewType(e.target.value as typeof newType)}
            >
              {fieldTypes.map((t) => (
                <option value={t} key={t}>
                  {fieldLabels[t]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                onChange({
                  ...record,
                  fields: [
                    ...record.fields,
                    {
                      id: crypto.randomUUID(),
                      name: '',
                      type: newType,
                      value: newType === 'checkbox' ? 'false' : '',
                    },
                  ],
                })
              }
            >
              <PlusIcon />
              Lägg till eget fält
            </button>
          </div>
        </section>
      </fieldset>
      <div className="editor-actions">
        <button type="button" className="secondary" disabled={busy || uploading} onClick={onCancel}>
          Avbryt
        </button>
        <button className="primary" disabled={busy || uploading}>
          <FloppyDiskIcon />
          {uploading ? 'Skyddar bilderna…' : 'Spara post'}
        </button>
      </div>
    </form>
  )
}
