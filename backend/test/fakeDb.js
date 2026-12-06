// Firestore 중 앱이 쓰는 부분만 흉내낸 인메모리 DB (테스트 전용)
class FakeDb {
  constructor() { this.m = new Map(); }
  snap(path) { const has = this.m.has(path); return { exists: has, id: path.split('/').pop(), data: () => (has ? structuredClone(this.m.get(path)) : undefined) }; }
  doc(path) {
    return {
      path,
      get: async () => this.snap(path),
      set: async (d) => { this.m.set(path, structuredClone(d)); },
      update: async (d) => { if (!this.m.has(path)) throw new Error('NOT_FOUND ' + path); this.m.set(path, { ...this.m.get(path), ...d }); },
      delete: async () => { this.m.delete(path); },
    };
  }
  collection(path) {
    const self = this; let field = null, dir = 'asc', lim = Infinity, after = null;
    const q = {
      orderBy(f, d = 'asc') { field = f; dir = d; return q; },
      limit(n) { lim = n; return q; },
      startAfter(v) { after = v; return q; },
      async get() {
        let docs = [...self.m.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map((k) => self.snap(k));
        if (field) docs.sort((a, b) => (a.data()[field] - b.data()[field]) * (dir === 'desc' ? -1 : 1));
        if (after !== null) docs = docs.filter((d) => (dir === 'desc' ? d.data()[field] < after : d.data()[field] > after));
        return { docs: docs.slice(0, lim) };
      },
    };
    return q;
  }
  async runTransaction(fn) {
    const writes = [];
    const tx = {
      get: async (ref) => this.snap(ref.path),
      set: (ref, d) => { if (writes.some((w) => w.k === 'r')) { /* no-op */ } writes.push({ op: 'set', ref, d }); },
      update: (ref, d) => writes.push({ op: 'update', ref, d }),
      delete: (ref) => writes.push({ op: 'delete', ref }),
    };
    const origGet = tx.get;
    tx.get = async (ref) => { if (writes.length) throw new Error('Firestore: 트랜잭션에서 읽기는 쓰기보다 먼저 해야 함'); return origGet(ref); };
    const result = await fn(tx);
    for (const w of writes) await this.doc(w.ref.path)[w.op](w.d);
    return result;
  }
}
module.exports = { FakeDb };
