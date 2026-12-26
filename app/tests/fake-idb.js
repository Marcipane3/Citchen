// fake-idb.js — IndexedDB-Double für die Node-Tests (nur was db.js braucht); Node hat kein IndexedDB.
// Beim Import installiert. `stores`: Name → { keyPath, rows: Map, onPut? }. onPut(Wert) läuft vor jedem Schreiben;
// wirft es, wird die ganze Transaktion verworfen, in allen ihren Stores (wie bei vollem Speicher).
export const stores = new Map();
const later = (fn) => setTimeout(fn, 0);
const copy = (v) => (v === undefined ? undefined : structuredClone(v));

const database = {
  objectStoreNames: { contains: (n) => stores.has(n) },
  createObjectStore: (n, { keyPath }) => { stores.set(n, { keyPath, rows: new Map() }); },
  transaction(names) {
    const used = [names].flat().map((n) => stores.get(n));
    const t = {};
    const reqs = [];
    const op = (fn) => { const r = {}; reqs.push(() => { r.result = fn(); r.onsuccess && r.onsuccess(); }); return r; };
    t.objectStore = (name) => { const st = stores.get(name); if (!used.includes(st)) throw new Error("nicht in dieser Transaktion: " + name); return {
      get: (k) => op(() => copy(st.rows.get(k))),
      getAll: () => op(() => [...st.rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => copy(v))), // nach Schlüssel, wie im Browser
      put: (v) => op(() => { if (st.onPut) st.onPut(v); st.rows.set(v[st.keyPath], copy(v)); }),
      delete: (k) => op(() => { st.rows.delete(k); }),
      clear: () => op(() => { st.rows.clear(); }),
    }; };
    later(() => {
      const before = used.map((st) => [...st.rows]);
      try { while (reqs.length) reqs.shift()(); } catch (e) {
        used.forEach((st, i) => { st.rows.clear(); for (const [k, v] of before[i]) st.rows.set(k, v); });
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
