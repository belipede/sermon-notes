// A small in-memory stand-in for Supabase: just the calls the app makes.
export function fakeSupabase(userId = 'user-1') {
  const rows = new Map();
  const files = new Map();
  let clock = Date.parse('2027-01-03T01:00:00Z') * 1000; // µs
  const stamp = () => { clock += 1500; const ms = Math.floor(clock / 1000); return new Date(ms).toISOString().replace('Z', '') + String(clock % 1000).padStart(3, '0') + '+00:00'; };
  const hooks = { beforeUpsert: null };

  function query(table) {
    const q = { filters: [], orders: [], range: null };
    const run = async () => {
      let out = [...rows.values()];
      for (const [col, val] of q.filters) out = out.filter(r => toUs(r[col]) > toUs(val));
      out.sort((a, b) => toUs(a.server_updated_at) - toUs(b.server_updated_at) || a.id.localeCompare(b.id));
      if (q.range) out = out.slice(q.range[0], q.range[1] + 1);
      return { data: out.map(r => structuredClone(r)), error: null };
    };
    const api = {
      select() { return api; },
      gt(col, val) { q.filters.push([col, val]); return api; },
      order() { return api; },
      range(a, b) { q.range = [a, b]; return api; },
      then(res, rej) { return run().then(res, rej); },
      upsert(batch) {
        return {
          select() {
            return (async () => {
              if (hooks.beforeUpsert) await hooks.beforeUpsert(batch);
              const out = [];
              for (const r of batch) {
                const row = { ...structuredClone(r), server_updated_at: stamp() };
                rows.set(r.id, row);
                out.push({ id: r.id, server_updated_at: row.server_updated_at });
              }
              return { data: out, error: null };
            })();
          },
        };
      },
    };
    return api;
  }

  return {
    rows, files, hooks,
    // Another device writing straight to the server.
    serverWrite(row) { rows.set(row.id, { user_id: userId, deleted: false, ...structuredClone(row), server_updated_at: stamp() }); },
    auth: { getSession: async () => ({ data: { session: { user: { id: userId } } } }) },
    from: table => query(table),
    storage: { from: () => ({
      upload: async (path, blob) => { files.set(path, blob); return { error: null }; },
      download: async path => files.has(path) ? { data: files.get(path), error: null } : { data: null, error: { message: 'not found' } },
    }) },
  };
}

export function toUs(v) {
  const m = String(v).match(/^(.*T\d\d:\d\d:\d\d)(?:\.(\d+))?(.*)$/);
  return Date.parse(m[1] + (m[3] || 'Z')) * 1000 + Number((m[2] || '').padEnd(6, '0').slice(0, 6));
}
