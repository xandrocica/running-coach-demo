import { DEMO_USER, createInitialDemoDb } from '../demo/mockData';

const DEMO_DB_STORAGE_KEY = 'rc_demo_db_v1';

function loadDb() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DEMO_DB_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    }
  } catch {
    // Fallback to initial seed
  }
  const initial = createInitialDemoDb();
  saveDb(initial);
  return initial;
}

function saveDb(db) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DEMO_DB_STORAGE_KEY, JSON.stringify(db));
    }
  } catch {
    // Ignore storage quota errors in private mode
  }
}

export function resetDemoDb() {
  const fresh = createInitialDemoDb();
  saveDb(fresh);
  return fresh;
}

function generateId(prefix = 'demo') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

class DemoQueryBuilder {
  constructor(table) {
    this.table = table;
    this.op = 'select';
    this.filters = [];
    this.orders = [];
    this.limitCount = null;
    this.payload = null;
    this.singleMode = null;
    this.upsertOpts = null;
  }

  select() {
    if (this.op === 'select') {
      this.op = 'select';
    }
    return this;
  }

  insert(rows) {
    this.op = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows, opts = {}) {
    this.op = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.upsertOpts = opts;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col, val) {
    this.filters.push((row) => row?.[col] === val);
    return this;
  }

  neq(col, val) {
    this.filters.push((row) => row?.[col] !== val);
    return this;
  }

  gt(col, val) {
    this.filters.push((row) => row?.[col] > val);
    return this;
  }

  gte(col, val) {
    this.filters.push((row) => row?.[col] >= val);
    return this;
  }

  lt(col, val) {
    this.filters.push((row) => row?.[col] < val);
    return this;
  }

  lte(col, val) {
    this.filters.push((row) => row?.[col] <= val);
    return this;
  }

  in(col, values) {
    const set = new Set(Array.isArray(values) ? values : []);
    this.filters.push((row) => set.has(row?.[col]));
    return this;
  }

  is(col, val) {
    this.filters.push((row) => (val === null ? row?.[col] == null : row?.[col] === val));
    return this;
  }

  not(col, op, val) {
    if (op === 'is' && val === null) {
      this.filters.push((row) => row?.[col] != null);
    }
    return this;
  }

  order(col, { ascending = true } = {}) {
    this.orders.push({ col, ascending });
    return this;
  }

  limit(n) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybeSingle';
    return this;
  }

  _execute() {
    const db = loadDb();
    const rows = Array.isArray(db[this.table]) ? [...db[this.table]] : [];
    const matches = (row) => this.filters.every((fn) => fn(row));

    if (this.op === 'insert') {
      const inserted = this.payload.map((item) => ({
        id: item.id || generateId(this.table),
        user_id: item.user_id || DEMO_USER.id,
        created_at: item.created_at || new Date().toISOString(),
        ...item,
      }));
      db[this.table] = [...rows, ...inserted];
      saveDb(db);
      return this._formatResult(inserted);
    }

    if (this.op === 'upsert') {
      const conflictKey = this.upsertOpts?.onConflict || 'id';
      const keys = conflictKey.split(',').map((k) => k.trim());
      const nextRows = [...rows];
      const upserted = [];

      for (const item of this.payload) {
        const idx = nextRows.findIndex((existing) =>
          keys.every((k) => existing?.[k] !== undefined && existing?.[k] === item?.[k])
        );
        if (idx >= 0) {
          nextRows[idx] = { ...nextRows[idx], ...item, updated_at: new Date().toISOString() };
          upserted.push(nextRows[idx]);
        } else {
          const created = {
            id: item.id || generateId(this.table),
            user_id: item.user_id || DEMO_USER.id,
            created_at: item.created_at || new Date().toISOString(),
            ...item,
          };
          nextRows.push(created);
          upserted.push(created);
        }
      }

      db[this.table] = nextRows;
      saveDb(db);
      return this._formatResult(upserted);
    }

    if (this.op === 'update') {
      const updated = [];
      db[this.table] = rows.map((row) => {
        if (!matches(row)) return row;
        const merged = { ...row, ...this.payload, updated_at: new Date().toISOString() };
        updated.push(merged);
        return merged;
      });
      saveDb(db);
      return this._formatResult(updated);
    }

    if (this.op === 'delete') {
      const deleted = [];
      db[this.table] = rows.filter((row) => {
        if (matches(row)) {
          deleted.push(row);
          return false;
        }
        return true;
      });
      saveDb(db);
      return this._formatResult(deleted);
    }

    // SELECT
    let result = rows.filter(matches);
    for (const { col, ascending } of this.orders) {
      result.sort((a, b) => {
        const va = a?.[col];
        const vb = b?.[col];
        if (va === vb) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        const cmp = va < vb ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }
    if (typeof this.limitCount === 'number') {
      result = result.slice(0, this.limitCount);
    }
    return this._formatResult(result);
  }

  _formatResult(rows) {
    if (this.singleMode === 'single') {
      return {
        data: rows[0] || null,
        error: rows[0] ? null : { message: 'Row not found' },
      };
    }
    if (this.singleMode === 'maybeSingle') {
      return { data: rows[0] || null, error: null };
    }
    return { data: rows, error: null };
  }

  then(resolve, reject) {
    try {
      const res = this._execute();
      return Promise.resolve(res).then(resolve, reject);
    } catch (err) {
      return Promise.reject(err).then(resolve, reject);
    }
  }
}

const DEMO_SESSION = {
  access_token: 'demo-access-token',
  user: DEMO_USER,
};

export const supabase = {
  from(table) {
    return new DemoQueryBuilder(table);
  },
  auth: {
    async getSession() {
      return { data: { session: DEMO_SESSION }, error: null };
    },
    async getUser() {
      return { data: { user: DEMO_USER }, error: null };
    },
    onAuthStateChange(callback) {
      if (typeof callback === 'function') {
        setTimeout(() => callback('SIGNED_IN', DEMO_SESSION), 0);
      }
      return {
        data: {
          subscription: {
            unsubscribe: () => {},
          },
        },
      };
    },
    async signOut() {
      return { error: null };
    },
  },
};

export async function getCachedAuthUser() {
  return DEMO_USER;
}

export async function requireAuthUser() {
  return DEMO_USER;
}

export async function getAuthToken() {
  return DEMO_SESSION.access_token;
}

export async function exchangeStravaCode() {
  return { ok: true, demo: true };
}

export async function refreshStravaToken() {
  return { ok: true, connected: false, demo: true };
}

export async function getUserProfile() {
  const { data: settings } = await supabase
    .from('athlete_settings')
    .select('*')
    .eq('user_id', DEMO_USER.id)
    .maybeSingle();

  const { data: legacy } = await supabase
    .from('user_profile')
    .select('*')
    .eq('user_id', DEMO_USER.id)
    .maybeSingle();

  return {
    ...(legacy || {}),
    ...(settings || {}),
    user_id: DEMO_USER.id,
  };
}

export async function updateUserProfile(updates) {
  const { data, error } = await supabase
    .from('athlete_settings')
    .update(updates)
    .eq('user_id', DEMO_USER.id)
    .maybeSingle();

  await supabase
    .from('user_profile')
    .update(updates)
    .eq('user_id', DEMO_USER.id)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function secureSignOut() {
  resetDemoDb();
}
