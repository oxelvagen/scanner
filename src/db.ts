import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type { HistoryEntry, MemoryRecord, Settings } from './model'
import { defaultSettings, recordInfoSchema } from './model'

interface MemorySchema extends DBSchema {
  records: { key: string; value: MemoryRecord; indexes: { 'by-lookup': string } }
  history: { key: string; value: HistoryEntry }
  settings: { key: string; value: Settings }
}
export class MemoryDatabase {
  private connection: Promise<IDBPDatabase<MemorySchema>>
  constructor(name = 'codememory-v1') {
    this.connection = openDB<MemorySchema>(name, 1, {
      upgrade(db) {
        const store = db.createObjectStore('records', { keyPath: 'id' })
        store.createIndex('by-lookup', 'lookup', { unique: true })
        db.createObjectStore('history', { keyPath: 'id' })
        db.createObjectStore('settings')
      },
      blocking: () => {
        void this.connection.then((db) => db.close())
      },
    })
  }
  async all() {
    return (await this.connection).getAll('records')
  }
  async history() {
    return (await (await this.connection).getAll('history')).sort((a, b) => b.at - a.at)
  }
  async find(lookup: string) {
    return (await this.connection).getFromIndex('records', 'by-lookup', lookup)
  }
  async save(record: MemoryRecord) {
    recordInfoSchema.parse(record)
    await (await this.connection).put('records', record)
  }
  async remove(id: string) {
    await (await this.connection).delete('records', id)
  }
  async log(lookup: string, source: HistoryEntry['source']) {
    await (
      await this.connection
    ).put('history', { id: crypto.randomUUID(), lookup, source, at: Date.now() })
  }
  async clearHistory() {
    await (await this.connection).clear('history')
  }
  async settings() {
    return (await (await this.connection).get('settings', 'preferences')) ?? defaultSettings
  }
  async setSettings(value: Settings) {
    await (await this.connection).put('settings', value, 'preferences')
  }
  async snapshot() {
    const db = await this.connection
    const tx = db.transaction(['records', 'history', 'settings'], 'readonly')
    const result = await Promise.all([
      tx.objectStore('records').getAll(),
      tx.objectStore('history').getAll(),
      tx.objectStore('settings').get('preferences'),
    ])
    await tx.done
    return { records: result[0], history: result[1], settings: result[2] ?? defaultSettings }
  }
  async merge(records: MemoryRecord[], history: HistoryEntry[], settings: Settings) {
    const db = await this.connection
    const tx = db.transaction(['records', 'history', 'settings'], 'readwrite')
    try {
      const store = tx.objectStore('records')
      for (const record of records) {
        const collision = await store.get(record.id)
        if (collision && collision.lookup !== record.lookup)
          throw new Error('Säkerhetskopian har motstridiga post-ID:n.')
        const old = await store.index('by-lookup').get(record.lookup)
        if (old && old.id !== record.id) await store.delete(old.id)
        await store.put(record)
      }
      for (const entry of history) await tx.objectStore('history').put(entry)
      await tx.objectStore('settings').put(settings, 'preferences')
      await tx.done
    } catch (e) {
      tx.abort()
      await tx.done.catch(() => {})
      throw e
    }
  }
  async close() {
    ;(await this.connection).close()
  }
}
