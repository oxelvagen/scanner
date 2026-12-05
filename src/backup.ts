import { strFromU8, strToU8, Unzip, UnzipInflate, zipSync } from 'fflate'
import { z } from 'zod'
import { historySchema, imageInfoSchema, recordInfoSchema } from './model'
import type { MemoryRecord } from './model'
import type { MemoryDatabase } from './db'

const backupRecord = recordInfoSchema.extend({
  images: z.array(imageInfoSchema.extend({ file: z.string() })),
})
const manifestSchema = z.object({
  version: z.literal(1),
  records: z.array(backupRecord),
  history: z.array(historySchema),
  settings: z.object({
    theme: z.enum(['system', 'light', 'dark']),
    sound: z.boolean(),
    vibration: z.boolean(),
  }),
})
export async function exportZip(db: MemoryDatabase): Promise<Blob> {
  const snapshot = await db.snapshot()
  const files: Record<string, Uint8Array> = {}
  const records = snapshot.records.map((r) => ({
    ...r,
    images: r.images.map(({ data, ...image }) => {
      const file = `images/${r.id}/${image.id}.bin`
      files[file] = new Uint8Array(data)
      return { ...image, file }
    }),
  }))
  files['database.json'] = strToU8(JSON.stringify({ version: 1, ...snapshot, records }))
  return new Blob([zipSync(files, { level: 0 }).slice().buffer as ArrayBuffer], {
    type: 'application/zip',
  })
}
export async function importZip(db: MemoryDatabase, file: Blob): Promise<number> {
  if (file.size > 260 * 1024 * 1024)
    throw new Error('Säkerhetskopian får vara högst 250 MB okomprimerad.')
  const files = new Map<string, Uint8Array>()
  let total = 0
  let count = 0
  const unzip = new Unzip((entry) => {
    if (
      !/^(database\.json|images\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.bin)$/.test(entry.name) ||
      files.has(entry.name) ||
      ++count > 20000
    )
      throw new Error('ZIP-filen innehåller otillåtna sökvägar eller dubbletter.')
    files.set(entry.name, new Uint8Array())
    let size = 0
    const chunks: Uint8Array[] = []
    entry.ondata = (error, chunk, final) => {
      if (error) throw new Error('ZIP-filen är skadad.')
      total += chunk.length
      size += chunk.length
      if (
        total > 250 * 1024 * 1024 ||
        size > (entry.name === 'database.json' ? 16 : 21) * 1024 * 1024
      ) {
        entry.terminate()
        throw new Error('Säkerhetskopian överskrider storleksgränsen.')
      }
      chunks.push(chunk)
      if (final) {
        const result = new Uint8Array(size)
        let offset = 0
        for (const part of chunks) {
          result.set(part, offset)
          offset += part.length
        }
        files.set(entry.name, result)
      }
    }
    entry.start()
  })
  unzip.register(UnzipInflate)
  unzip.push(new Uint8Array(await file.arrayBuffer()), true)
  const data = files.get('database.json')
  if (!data) throw new Error('Filen är ingen CodeMemory-säkerhetskopia.')
  const parsed = manifestSchema.parse(JSON.parse(strFromU8(data)))
  if (
    new Set(parsed.records.map((r) => r.lookup)).size !== parsed.records.length ||
    new Set(parsed.records.map((r) => r.id)).size !== parsed.records.length
  )
    throw new Error('Säkerhetskopian innehåller dubbla poster.')
  const records: MemoryRecord[] = parsed.records.map((r) => ({
    ...r,
    images: r.images.map(({ file: path, ...image }) => {
      if (path !== `images/${r.id}/${image.id}.bin` || image.iv.length !== 16)
        throw new Error('Ogiltig bildinformation.')
      const bytes = files.get(path)
      if (!bytes || bytes.length < 16) throw new Error('En bild saknas i säkerhetskopian.')
      return { ...image, data: bytes.slice().buffer as ArrayBuffer }
    }),
  }))
  await db.merge(records, parsed.history, parsed.settings)
  return records.length
}
function quote(s: string): string {
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${safe.replaceAll('"', '""')}"`
}
export async function exportCsv(db: MemoryDatabase): Promise<Blob> {
  const records = await db.all()
  const rows = [
    [
      'Kodfingeravtryck',
      'Namn',
      'Beskrivning',
      'Kategori',
      'Anteckningar',
      'Skapad',
      'Ändrad',
      'Egna fält',
      'Antal låsta bilder',
    ],
    ...records.map((r) => [
      r.lookup,
      r.name,
      r.description,
      r.category,
      r.notes,
      new Date(r.createdAt).toISOString(),
      new Date(r.updatedAt).toISOString(),
      JSON.stringify(r.fields),
      String(r.images.length),
    ]),
  ]
  return new Blob(['\uFEFF', rows.map((row) => row.map(quote).join(';')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
