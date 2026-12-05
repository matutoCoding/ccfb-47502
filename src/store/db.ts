/** IndexedDB 轻封装: 存气象序列 / 监测数据 / 仿真结果 */

const DB_NAME = 'cablevibe';
const DB_VER = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('weather')) db.createObjectStore('weather', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('monitor')) db.createObjectStore('monitor', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('simrun')) db.createObjectStore('simrun', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function put(store: string, val: unknown): Promise<void> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(val);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function get<T>(store: string, id: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).get(id);
    r.onsuccess = () => res(r.result as T | undefined);
    r.onerror = () => rej(r.error);
  });
}

async function list<T>(store: string): Promise<T[]> {
  const db = await open();
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res(r.result as T[]);
    r.onerror = () => rej(r.error);
  });
}

async function del(store: string, id: string): Promise<void> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/** Float32Array 需转普通数组存储 */
function packArrays(o: any): any {
  const out: any = { ...o };
  for (const k of Object.keys(out)) {
    if (out[k] instanceof Float32Array) out[k] = Array.from(out[k]);
  }
  return out;
}
function unpackArrays(o: any, keys: string[]): any {
  for (const k of keys) if (Array.isArray(o[k])) o[k] = new Float32Array(o[k]);
  return o;
}

export const db = {
  weather: {
    put: (w: any) => put('weather', packArrays(w)),
    list: () => list<any>('weather').then(a => a.map(x => unpackArrays(x, ['wind', 'dir', 'rain']))),
    del: (id: string) => del('weather', id),
  },
  monitor: {
    put: (m: any) => put('monitor', packArrays(m)),
    get: (id: string) => get<any>('monitor', id).then(x => x && unpackArrays(x, ['acc'])),
    list: () => list<any>('monitor').then(a => a.map(x => unpackArrays(x, ['acc']))),
    del: (id: string) => del('monitor', id),
  },
  simrun: {
    put: (r: any) => put('simrun', packArrays(r)),
    list: () => list<any>('simrun').then(a => a.map(x => unpackArrays(x, ['maxAmp', 'domFreq']))),
    del: (id: string) => del('simrun', id),
  },
};
