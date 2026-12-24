const path = require("path");
const express = require("express");
const { CATEGORIES, todayInShanghai, createStore } = require("./db");

const PORT = Number(process.env.PORT) || 3000;
const TITLE_MAX = 300;
const NAME_MAX = 30;

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanCategories(value) {
  if (!Array.isArray(value)) return [];
  const unique = [];
  for (const item of value) {
    if (CATEGORIES.includes(item) && !unique.includes(item)) unique.push(item);
  }
  return unique;
}

async function main() {
  const store = await createStore();
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));
  app.use(express.static(path.join(__dirname, "public")));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/meta", (_req, res) => {
    res.json({
      today: todayInShanghai(),
      categories: CATEGORIES,
    });
  });

  app.get("/api/topics", async (req, res) => {
    try {
      const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : todayInShanghai();
      const topics = await store.listTopics(date);
      res.json({ date, topics });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "读取报题失败" });
    }
  });

  app.post("/api/topics", async (req, res) => {
    try {
      const title = cleanText(req.body?.title, TITLE_MAX);
      const author = cleanText(req.body?.author, NAME_MAX);
      const categories = cleanCategories(req.body?.categories);
      if (!title) return res.status(400).json({ error: "请填写稿件题目" });
      if (!author) return res.status(400).json({ error: "请先用姓名登录" });
      const topic = await store.createTopic({
        title,
        author,
        categories,
        reportDate: todayInShanghai(),
      });
      res.status(201).json({ topic });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "保存报题失败" });
    }
  });

  app.post("/api/topics/:id/publish", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "题目不存在" });
      }
      const ok = await store.markPublished(id);
      if (!ok) return res.status(404).json({ error: "题目不存在" });
      res.json({ ok: true });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "标记已发失败" });
    }
  });

  app.delete("/api/topics/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "题目不存在" });
      }
      const ok = await store.deleteTopic(id);
      if (!ok) return res.status(404).json({ error: "题目不存在" });
      res.json({ ok: true });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "删除失败" });
    }
  });

  app.get("*", (_req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`每日发稿报题已启动: http://localhost:${PORT} (${store.kind})`);
  });

  const shutdown = async () => {
    server.close();
    if (store.close) await store.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
