import { z } from 'zod'

export const fieldTypes = ['text', 'number', 'date', 'url', 'checkbox'] as const
export type FieldType = (typeof fieldTypes)[number]
export const fieldLabels: Record<FieldType, string> = {
  text: 'Text',
  number: 'Nummer',
  date: 'Datum',
  url: 'Webblänk',
  checkbox: 'Kryssruta',
}
export const fieldSchema = z
  .object({ id: z.uuid(), name: z.string().min(1), type: z.enum(fieldTypes), value: z.string() })
  .superRefine((f, ctx) => {
    if (!f.value && f.type !== 'checkbox') return
    const invalid = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (f.type === 'number' && !/^-?\d+(?:[.,]\d+)?$/.test(f.value))
      invalid('Ange ett giltigt nummer.')
    if (
      f.type === 'date' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(f.value) ||
        !Number.isFinite(Date.parse(f.value)) ||
        new Date(f.value).toISOString().slice(0, 10) !== f.value)
    )
      invalid('Ange ett giltigt datum.')
    if (f.type === 'url') {
      try {
        const u = new URL(f.value)
        if (!['https:', 'http:'].includes(u.protocol)) invalid('Ange en http- eller https-länk.')
      } catch {
        invalid('Ange en giltig webblänk.')
      }
    }
    if (f.type === 'checkbox' && !['true', 'false'].includes(f.value)) invalid('Ogiltig kryssruta.')
  })
export type CustomField = z.infer<typeof fieldSchema>
const base64 = z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/)
export const imageInfoSchema = z.object({
  id: z.uuid(),
  mime: z.string().regex(/^image\/(jpeg|png|webp|gif|avif)$/),
  iv: base64,
})
export type VaultImage = z.infer<typeof imageInfoSchema> & { data: ArrayBuffer }
export const recordInfoSchema = z.object({
  id: z.uuid(),
  lookup: z.string().regex(/^[a-f0-9]{64}$/),
  salt: base64.length(24),
  name: z.string().trim().min(1, 'Ange ett namn.'),
  description: z.string(),
  category: z.string(),
  notes: z.string(),
  fields: z.array(fieldSchema),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
})
export type MemoryRecord = z.infer<typeof recordInfoSchema> & { images: VaultImage[] }
export const historySchema = z.object({
  id: z.uuid(),
  lookup: z.string().regex(/^[a-f0-9]{64}$/),
  at: z.number().int().nonnegative(),
  source: z.enum(['Kamera', 'Manuell', 'Bild']),
})
export type HistoryEntry = z.infer<typeof historySchema>
export type Settings = { theme: 'system' | 'light' | 'dark'; sound: boolean; vibration: boolean }
export const defaultSettings: Settings = { theme: 'system', sound: true, vibration: true }
export function validCode(code: string) {
  if (!code.length || code.length > 8192) throw new Error('Ange en kod med 1–8 192 tecken.')
}
export function blankRecord(lookup: string, salt: string): MemoryRecord {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    lookup,
    salt,
    name: '',
    description: '',
    category: '',
    notes: '',
    fields: [],
    images: [],
    createdAt: now,
    updatedAt: now,
  }
}
export function errorText(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message || 'Ogiltiga uppgifter.'
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'Lagringen är full. Frigör utrymme och försök igen.'
  return error instanceof Error ? error.message : 'Något gick fel. Försök igen.'
}
