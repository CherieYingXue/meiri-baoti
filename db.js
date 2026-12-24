const fs = require("fs");
const path = require("path");

const CATEGORIES = [
  "专特稿线路",
  "新媒体通稿线路",
  "区域国别调研报告",
  "国际部调研报告",
  "昆仑支",
  "伍之管见",
];

function todayInShanghai() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseCategories(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeTopic(row) {
  return {
    id: Number(row.id),
    title: row.title,
    author: row.author,
    categories: parseCategories(row.categories),
    published: Boolean(row.published),
    reportDate: row.report_date,
    createdAt: row.created_at,
  };
}

function createSqliteStore() {
  const { DatabaseSync } = require("node:sqlite");
  const dataDir = path.join(__dirname, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "baoti.db"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      categories TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      report_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  return {
    kind: "sqlite",
    async close() {
      db.close();
    },
    async listTopics(reportDate) {
      const rows = db
        .prepare(
          `SELECT id, title, author, categories, published, report_date, created_at
           FROM topics
           WHERE deleted = 0 AND report_date = ?
           ORDER BY created_at ASC, id ASC`
        )
        .all(reportDate);
      return rows.map(normalizeTopic);
    },
    async createTopic({ title, author, categories, reportDate }) {
      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO topics (title, author, categories, published, deleted, report_date, created_at)
           VALUES (?, ?, ?, 0, 0, ?, ?)`
        )
        .run(title, author, JSON.stringify(categories), reportDate, createdAt);
      const row = db
        .prepare(
          `SELECT id, title, author, categories, published, report_date, created_at
           FROM topics WHERE id = ?`
        )
        .get(result.lastInsertRowid);
      return normalizeTopic(row);
    },
    async markPublished(id) {
      const result = db
        .prepare(`UPDATE topics SET published = 1 WHERE id = ? AND deleted = 0`)
        .run(id);
      return result.changes > 0;
    },
    async deleteTopic(id) {
      const result = db
        .prepare(`UPDATE topics SET deleted = 1 WHERE id = ? AND deleted = 0`)
        .run(id);
      return result.changes > 0;
    },
  };
}

function createPostgresStore(connectionString) {
  const { Pool } = require("pg");
  const needsSsl = !/localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new Pool({
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : false,
  });

  return {
    kind: "postgres",
    async close() {
      await pool.end();
    },
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS topics (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          author TEXT NOT NULL,
          categories TEXT NOT NULL,
          published BOOLEAN NOT NULL DEFAULT FALSE,
          deleted BOOLEAN NOT NULL DEFAULT FALSE,
          report_date TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
    },
    async listTopics(reportDate) {
      const result = await pool.query(
        `SELECT id, title, author, categories, published, report_date, created_at
         FROM topics
         WHERE deleted = FALSE AND report_date = $1
         ORDER BY created_at ASC, id ASC`,
        [reportDate]
      );
      return result.rows.map(normalizeTopic);
    },
    async createTopic({ title, author, categories, reportDate }) {
      const result = await pool.query(
        `INSERT INTO topics (title, author, categories, report_date)
         VALUES ($1, $2, $3, $4)
         RETURNING id, title, author, categories, published, report_date, created_at`,
        [title, author, JSON.stringify(categories), reportDate]
      );
      return normalizeTopic(result.rows[0]);
    },
    async markPublished(id) {
      const result = await pool.query(
        `UPDATE topics SET published = TRUE WHERE id = $1 AND deleted = FALSE`,
        [id]
      );
      return result.rowCount > 0;
    },
    async deleteTopic(id) {
      const result = await pool.query(
        `UPDATE topics SET deleted = TRUE WHERE id = $1 AND deleted = FALSE`,
        [id]
      );
      return result.rowCount > 0;
    },
  };
}

async function createStore() {
  if (process.env.DATABASE_URL) {
    const store = createPostgresStore(process.env.DATABASE_URL);
    await store.init();
    return store;
  }
  return createSqliteStore();
}

module.exports = {
  CATEGORIES,
  todayInShanghai,
  createStore,
};
