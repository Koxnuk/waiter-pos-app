const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const DEFAULT_MENU = [
  {
    id: 'cat1',
    name: 'Напитки',
    products: [],
    subcategories: [
      {
        id: 'sub1',
        name: 'Горячие',
        products: [
          { id: 'prod1', name: 'Кофе', price: 150 },
          { id: 'prod2', name: 'Чай', price: 100 },
        ],
      },
      {
        id: 'sub2',
        name: 'Холодные',
        products: [
          { id: 'prod3', name: 'Лимонад', price: 120 },
          { id: 'prod4', name: 'Сок', price: 110 },
        ],
      },
    ],
  },
  {
    id: 'cat2',
    name: 'Основные блюда',
    products: [],
    subcategories: [
      {
        id: 'sub3',
        name: 'Супы',
        products: [{ id: 'prod5', name: 'Борщ', price: 250 }],
      },
      {
        id: 'sub4',
        name: 'Горячее',
        products: [
          { id: 'prod6', name: 'Стейк', price: 700 },
          { id: 'prod7', name: 'Паста', price: 450 },
        ],
      },
    ],
  },
  {
    id: 'cat3',
    name: 'Кальян',
    subcategories: [],
    products: [
      { id: 'prod8', name: 'Классический', price: 800 },
      { id: 'prod9', name: 'На грейпфруте', price: 1200 },
    ],
  },
];

function createEmptyState(includeDefaultMenu = false) {
  return {
    shiftActive: false,
    shiftStartTime: null,
    shiftHistory: [],
    activeWaiters: [],
    tables: [],
    menu: includeDefaultMenu ? JSON.parse(JSON.stringify(DEFAULT_MENU)) : [],
    orderHistory: [],
  };
}

function slugify(input) {
  const cyrillicMap = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh',
    з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
    п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  return String(input || '')
    .toLowerCase()
    .split('')
    .map((ch) => (cyrillicMap[ch] !== undefined ? cyrillicMap[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function generateReadableKey() {
  const wordsA = ['Red', 'Blue', 'Fast', 'Gold', 'Star', 'Mint', 'Chef', 'Nova'];
  const wordsB = ['Cafe', 'Mesa', 'Fork', 'Chef', 'Bar', 'Mint', 'Wave', 'Peak'];
  const a = wordsA[Math.floor(Math.random() * wordsA.length)];
  const b = wordsB[Math.floor(Math.random() * wordsB.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${a}-${b}-${num}`;
}

function createDatabase(dbPath) {
  const resolvedPath =
    dbPath || process.env.SQLITE_DB_PATH || path.join(__dirname, 'data', 'pos.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS venues (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT '₽',
      status TEXT NOT NULL DEFAULT 'active',
      plan TEXT NOT NULL DEFAULT 'trial',
      expires_at INTEGER NOT NULL,
      manager_key_hash TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  const hydrateRow = (row) => {
    if (!row) return null;
    return {
      slug: row.slug,
      name: row.name,
      currency: row.currency,
      status: row.status,
      plan: row.plan,
      expiresAt: row.expires_at,
      managerKeyHash: row.manager_key_hash,
      state: JSON.parse(row.state_json),
      createdAt: row.created_at,
    };
  };

  const getVenue = (slug) => {
    const row = db.prepare('SELECT * FROM venues WHERE slug = ?').get(slug);
    return hydrateRow(row);
  };

  const listVenues = () => {
    const rows = db.prepare('SELECT * FROM venues ORDER BY created_at DESC').all();
    return rows.map(hydrateRow);
  };

  const createVenue = ({
    slug,
    name,
    currency = '₽',
    plan = 'trial',
    days = 30,
    managerKey,
    includeDefaultMenu = false,
  }) => {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      throw new Error('Название заведения не указано');
    }

    let finalSlug = slugify(slug || cleanName);
    if (!finalSlug) {
      finalSlug = `venue-${Date.now().toString(36)}`;
    }

    if (getVenue(finalSlug)) {
      throw new Error('Заведение с таким кодом (slug) уже существует');
    }

    const plainKey =
      typeof managerKey === 'string' && managerKey.trim()
        ? managerKey.trim()
        : generateReadableKey();
    const keyHash = bcrypt.hashSync(plainKey, 8);
    const now = Date.now();
    const expiresAt = now + Math.max(1, Number(days) || 30) * 24 * 60 * 60 * 1000;
    const initialState = createEmptyState(includeDefaultMenu);

    db.prepare(
      `INSERT INTO venues (slug, name, currency, status, plan, expires_at, manager_key_hash, state_json, created_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?)`
    ).run(
      finalSlug,
      cleanName,
      String(currency || '₽').trim() || '₽',
      plan === 'pro' ? 'pro' : 'trial',
      expiresAt,
      keyHash,
      JSON.stringify(initialState),
      now
    );

    return { venue: getVenue(finalSlug), managerKey: plainKey };
  };

  const updateVenue = (slug, updates = {}) => {
    const existing = getVenue(slug);
    if (!existing) return null;

    const nextName =
      typeof updates.name === 'string' && updates.name.trim()
        ? updates.name.trim()
        : existing.name;
    const nextCurrency =
      typeof updates.currency === 'string' && updates.currency.trim()
        ? updates.currency.trim()
        : existing.currency;
    const nextStatus =
      updates.status === 'active' || updates.status === 'suspended'
        ? updates.status
        : existing.status;
    const nextPlan =
      updates.plan === 'trial' || updates.plan === 'pro'
        ? updates.plan
        : existing.plan;

    let nextExpiresAt = existing.expiresAt;
    if (typeof updates.extendDays === 'number' && Number.isFinite(updates.extendDays)) {
      const base = Math.max(Date.now(), existing.expiresAt);
      nextExpiresAt = base + updates.extendDays * 24 * 60 * 60 * 1000;
    } else if (typeof updates.expiresAt === 'number' && Number.isFinite(updates.expiresAt)) {
      nextExpiresAt = updates.expiresAt;
    }

    let nextHash = existing.managerKeyHash;
    let rotatedKey = null;
    if (updates.resetManagerKey) {
      rotatedKey =
        typeof updates.newManagerKey === 'string' && updates.newManagerKey.trim()
          ? updates.newManagerKey.trim()
          : generateReadableKey();
      nextHash = bcrypt.hashSync(rotatedKey, 8);
    }

    db.prepare(
      `UPDATE venues
       SET name = ?, currency = ?, status = ?, plan = ?, expires_at = ?, manager_key_hash = ?
       WHERE slug = ?`
    ).run(nextName, nextCurrency, nextStatus, nextPlan, nextExpiresAt, nextHash, slug);

    return { venue: getVenue(slug), newManagerKey: rotatedKey };
  };

  const saveVenueState = (slug, state) => {
    db.prepare('UPDATE venues SET state_json = ? WHERE slug = ?').run(
      JSON.stringify(state),
      slug
    );
  };

  const deleteVenue = (slug) => {
    const info = db.prepare('DELETE FROM venues WHERE slug = ?').run(slug);
    return info.changes > 0;
  };

  const verifyVenueManagerKey = (slug, plainKey) => {
    if (!plainKey || typeof plainKey !== 'string') return false;
    const venue = getVenue(slug);
    if (!venue) return false;
    return bcrypt.compareSync(plainKey.trim(), venue.managerKeyHash);
  };

  const seedDemoIfEmpty = (demoKey = 'demo-manager') => {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM venues').get();
    if (countRow.count === 0) {
      createVenue({
        slug: 'demo',
        name: 'Demo Café',
        currency: '₽',
        plan: 'pro',
        days: 365,
        managerKey: demoKey,
        includeDefaultMenu: true,
      });
      return true;
    }
    return false;
  };

  const close = () => {
    db.close();
  };

  return {
    getVenue,
    listVenues,
    createVenue,
    updateVenue,
    saveVenueState,
    deleteVenue,
    verifyVenueManagerKey,
    seedDemoIfEmpty,
    close,
  };
}

module.exports = { createDatabase, DEFAULT_MENU, slugify, generateReadableKey };
