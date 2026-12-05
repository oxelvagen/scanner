import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import sharp from 'sharp'
import QRCode from 'qrcode'
import bwipjs from 'bwip-js/node'
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate'
import { MemoryDatabase } from './db'
import { blankRecord, defaultSettings, fieldSchema } from './model'
import type { MemoryRecord } from './model'
import { decryptImage, encryptImage, fingerprint, newSalt, vaultKey } from './crypto'
import { decodePixels } from './barcode'
import './barcode-test-setup'
import { exportCsv, exportZip, importZip } from './backup'

const connections: MemoryDatabase[] = []
const db = () => {
  const database = new MemoryDatabase(`test-${crypto.randomUUID()}`)
  connections.push(database)
  return database
}
afterEach(async () => {
  for (const connection of connections.splice(0)) await connection.close()
})
async function record(code = '0012345678905'): Promise<MemoryRecord> {
  return {
    ...blankRecord(await fingerprint(code), newSalt()),
    name: 'Kaffe – åäö',
    category: 'Skafferi',
    description: 'Mörkrost',
    notes: 'Min personliga anteckning',
    fields: [
      { id: crypto.randomUUID(), name: 'Pris', type: 'number', value: '12,50' },
      { id: crypto.randomUUID(), name: 'Datum', type: 'date', value: '2026-12-05' },
      { id: crypto.randomUUID(), name: 'Länk', type: 'url', value: 'https://example.com' },
      { id: crypto.randomUUID(), name: 'Klar', type: 'checkbox', value: 'true' },
      { id: crypto.randomUUID(), name: 'Text', type: 'text', value: 'Valfri text' },
    ],
  }
}
async function pixelDecode(buffer: Buffer) {
  const image = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return decodePixels(new Uint8ClampedArray(image.data), image.info.width, image.info.height)
}
describe('Verklig offline-avkodning', () => {
  it('läser QR-koder med svensk UTF-8-text', async () => {
    const text = 'CodeMemory – blåbär, åäö'
    expect(await pixelDecode(await QRCode.toBuffer(text, { width: 480, margin: 4 }))).toBe(text)
  })
  it('läser EAN-13 och bevarar inledande nollor', async () => {
    expect(
      await pixelDecode(
        await bwipjs.toBuffer({
          bcid: 'ean13',
          text: '0012345678905',
          scale: 4,
          height: 25,
          padding: 20,
        }),
      ),
    ).toBe('0012345678905')
  })
  it('läser Code 128 utan att omvandla värdet till nummer', async () => {
    expect(
      await pixelDecode(
        await bwipjs.toBuffer({
          bcid: 'code128',
          text: '0000001234',
          scale: 4,
          height: 25,
          padding: 20,
        }),
      ),
    ).toBe('0000001234')
  })
  it('läser en streckkod även när den är vriden 90 grader', async () => {
    const image = await bwipjs.toBuffer({
      bcid: 'code128',
      text: '00001234',
      scale: 4,
      height: 25,
      padding: 20,
    })
    expect(await pixelDecode(await sharp(image).rotate(90).png().toBuffer())).toBe('00001234')
  })
  it('avvisar en bild utan streckkod', async () => {
    expect(
      await pixelDecode(
        await sharp({ create: { width: 200, height: 200, channels: 4, background: '#ffffff' } })
          .png()
          .toBuffer(),
      ),
    ).toBeNull()
  })
})
describe('Kodlåsta bilder', () => {
  it('lagrar aldrig koden i klartext och skiljer nollprefix', async () => {
    expect(await fingerprint('00123')).not.toBe(await fingerprint('123'))
    expect(await fingerprint('00123')).toHaveLength(64)
  })
  it('krypterar, öppnar med rätt kod och avvisar fel kod', async () => {
    const salt = newSalt()
    const key = await vaultKey('0000123', salt)
    const id = crypto.randomUUID()
    const blob = new Blob(['HEMLIG-BILDDATA'], { type: 'image/png' })
    const image = await encryptImage(blob, key, id)
    expect(new TextDecoder().decode(image.data)).not.toContain('HEMLIG-BILDDATA')
    expect(await (await decryptImage(image, key, id)).text()).toBe('HEMLIG-BILDDATA')
    await expect(decryptImage(image, await vaultKey('fel', salt), id)).rejects.toThrow(
      'kunde inte låsas upp',
    )
    await expect(decryptImage(image, key, crypto.randomUUID())).rejects.toThrow()
    const altered = { ...image, data: image.data.slice(0) }
    new Uint8Array(altered.data)[0] ^= 1
    await expect(decryptImage(altered, key, id)).rejects.toThrow()
    expect((await encryptImage(blob, key, id)).iv).not.toBe(image.iv)
  })
})
describe('Lokal databas och återställning', () => {
  it('sparar, redigerar, återöppnar och raderar poster', async () => {
    const database = db()
    const item = await record()
    await database.save(item)
    expect((await database.find(item.lookup))?.name).toBe(item.name)
    await database.save({ ...item, name: 'Nytt namn' })
    expect(await database.all()).toHaveLength(1)
    await expect(database.save({ ...item, id: crypto.randomUUID() })).rejects.toThrow()
    await database.log(item.lookup, 'Manuell')
    await database.remove(item.id)
    expect(await database.all()).toHaveLength(0)
    expect(await database.history()).toHaveLength(1)
  })
  it('bevarar data när databasen öppnas igen, som vid en appuppdatering', async () => {
    const name = `persistent-${crypto.randomUUID()}`
    const a = new MemoryDatabase(name)
    const item = await record()
    await a.save(item)
    await a.close()
    const b = new MemoryDatabase(name)
    connections.push(b)
    expect((await b.find(item.lookup))?.name).toBe(item.name)
  })
  it('exporterar och återställer hela databasen med skyddade bilder och egna fält', async () => {
    const source = db()
    const item = await record()
    const key = await vaultKey('0012345678905', item.salt)
    item.images = [
      await encryptImage(new Blob(['privat bild'], { type: 'image/png' }), key, item.id),
    ]
    await source.save(item)
    await source.log(item.lookup, 'Bild')
    await source.setSettings({ ...defaultSettings, theme: 'dark' })
    const zip = await exportZip(source)
    const manifest = JSON.parse(
      strFromU8(unzipSync(new Uint8Array(await zip.arrayBuffer()))['database.json']),
    )
    expect(JSON.stringify(manifest)).not.toContain('0012345678905')
    expect(JSON.stringify(manifest)).not.toContain('privat bild')
    const target = db()
    expect(await importZip(target, zip)).toBe(1)
    await importZip(target, zip)
    expect(await target.all()).toHaveLength(1)
    expect(await target.history()).toHaveLength(1)
    expect((await target.settings()).theme).toBe('dark')
    const restored = (await target.all())[0]
    expect(restored.fields).toEqual(item.fields)
    expect(
      await (
        await decryptImage(
          restored.images[0],
          await vaultKey('0012345678905', restored.salt),
          restored.id,
        )
      ).text(),
    ).toBe('privat bild')
    await target.save({ ...restored, name: 'Ändrat lokalt' })
    await importZip(target, zip)
    expect((await target.all())[0].name).toBe(item.name)
  })
  it('avvisar otillåtna sökvägar och bevarar befintlig databas', async () => {
    const database = db()
    const item = await record()
    await database.save(item)
    const bad = zipSync({ '../escape': strToU8('bad') })
    await expect(importZip(database, new Blob([bad]))).rejects.toThrow('otillåtna')
    const future = zipSync({ 'database.json': strToU8(JSON.stringify({ version: 99 })) })
    await expect(importZip(database, new Blob([future]))).rejects.toThrow()
    expect((await database.all())[0].name).toBe(item.name)
  })
  it('rullar tillbaka hela importen vid motstridiga post-ID:n', async () => {
    const database = db()
    const original = await record()
    await database.save(original)
    const additional = await record('ny kod')
    const collision = { ...(await record('annan kod')), id: original.id }
    await expect(database.merge([additional, collision], [], defaultSettings)).rejects.toThrow(
      'motstridiga',
    )
    expect(await database.all()).toHaveLength(1)
    expect((await database.all())[0]).toEqual(original)
  })
  it('CSV hanterar citattecken, svenska tecken och formelinjektion', async () => {
    const database = db()
    const item = await record()
    item.name = '=1+2'
    item.notes = 'åäö; "citat"'
    await database.save(item)
    const csv = await (await exportCsv(database)).text()
    expect(csv).toContain('"\'=1+2"')
    expect(csv).toContain('åäö; ""citat""')
    expect(csv).toContain('Kodfingeravtryck')
  })
})
describe('Validering av egna fält', () => {
  it.each([
    ['number', 'tolv'],
    ['date', '2025-02-29'],
    ['date', '2026-99-99'],
    ['url', 'javascript:alert(1)'],
    ['checkbox', 'ja'],
  ])('avvisar felaktigt %s-värde', (type, value) => {
    expect(
      fieldSchema.safeParse({ id: crypto.randomUUID(), name: 'Mitt fält', type, value }).success,
    ).toBe(false)
  })
})
