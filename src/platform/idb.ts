// Models are stored in IndexedDB: one record per file, keyed "<modelId>/<relative path>".
const DB = 'liven'
const STORE = 'files'

let dbp: Promise<IDBDatabase> | null = null
function db() {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }))
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(STORE, mode)
        const req = fn(t.objectStore(STORE))
        t.oncomplete = () => resolve(req ? req.result : (undefined as T))
        t.onerror = () => reject(t.error)
        t.onabort = () => reject(t.error ?? new Error('IndexedDB aborted (storage full?)'))
      })
  )
}

export const idb = {
  get: (k: string) => tx<Blob | undefined>('readonly', (s) => s.get(k) as IDBRequest<Blob | undefined>),
  putMany: (entries: [string, Blob][]) =>
    tx<void>('readwrite', (s) => {
      for (const [k, v] of entries) s.put(v, k)
    }),
  keys: (prefix = '') =>
    tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys(prefix ? IDBKeyRange.bound(prefix, prefix + '￿') : undefined)).then((ks) => ks as string[]),
  removePrefix: (prefix: string) =>
    tx<void>('readwrite', (s) => {
      s.delete(IDBKeyRange.bound(prefix, prefix + '￿'))
    })
}
