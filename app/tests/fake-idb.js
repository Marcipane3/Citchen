// fake-idb.js — IndexedDB-Double für die Node-Tests (nur was db.js braucht); Node hat kein IndexedDB.
// Beim Import installiert. `stores`: Name → { keyPath, rows: Map, onPut? }. onPut(Wert) läuft vor jedem Schreiben;
// wirft es, wird die ganze Transaktion verworfen (wie bei vollem Speicher).
export const stores = new Map();
const later = (fn) => setTimeout(fn, 0);
const copy = (v) => (v === undefined ? undefined : structuredClone(v));

const database = {
  objectStoreNames: { contains: (n) => stores.has(n) },
  createObjectStore: (n, { keyPath }) => { stores.set(n, { keyPath, rows: new Map() }); },
  transaction(name) {
    const st = stores.get(name);
    const t = {};
    const reqs = [];
    const op = (fn) => { const r = {}; reqs.push(() => { r.result = fn(); r.onsuccess && r.onsuccess(); }); return r; };
    t.objectStore = () => ({
      get: (k) => op(() => copy(st.rows.get(k))),
      getAll: () => op(() => [...st.rows.values()].map(copy)),
      put: (v) => op(() => { if (st.onPut) st.onPut(v); st.rows.set(v[st.keyPath], copy(v)); }),
      delete: (k) => op(() => { st.rows.delete(k); }),
      clear: () => op(() => { st.rows.clear(); }),
    });
    later(() => {
      const before = [...st.rows];
      try { while (reqs.length) reqs.shift()(); } catch (e) {
        st.rows.clear();
        for (const [k, v] of before) st.rows.set(k, v);
        t.error = e;
        t.onabort && t.onabort();
        return;
      }
      t.oncomplete && t.oncomplete();
    });
    return t;
  },
};

globalThis.indexedDB = {
  open() {
    const req = { result: database };
    later(() => { req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess(); });
    return req;
  },
};
