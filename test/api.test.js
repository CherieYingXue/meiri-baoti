const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const PORT = 3456;
const root = path.join(__dirname, "..");
const dataDir = path.join(root, "data");

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(pathname, options) {
  const response = await fetch(`http://127.0.0.1:${PORT}${pathname}`, options);
  const data = await response.json();
  return { status: response.status, data };
}

async function main() {
  fs.rmSync(dataDir, { recursive: true, force: true });
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), DATABASE_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  try {
    for (let i = 0; i < 30; i += 1) {
      try {
        const health = await request("/health");
        if (health.status === 200) break;
      } catch {
        await wait(150);
      }
      if (i === 29) throw new Error(`server did not start:\n${output}`);
    }

    const meta = await request("/api/meta");
    assert.equal(meta.status, 200);
    assert.equal(meta.data.categories.length, 6);

    const created = await request("/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "测试稿件题目",
        author: "张三",
        categories: ["专特稿线路", "昆仑支", "不存在的类别"],
      }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual(created.data.topic.categories, ["专特稿线路", "昆仑支"]);

    const listed = await request("/api/topics");
    assert.equal(listed.data.topics.length, 1);
    assert.equal(listed.data.topics[0].author, "张三");

    const published = await request(`/api/topics/${created.data.topic.id}/publish`, {
      method: "POST",
    });
    assert.equal(published.status, 200);

    const afterPublish = await request("/api/topics");
    assert.equal(afterPublish.data.topics[0].published, true);

    const deleted = await request(`/api/topics/${created.data.topic.id}`, {
      method: "DELETE",
    });
    assert.equal(deleted.status, 200);

    const afterDelete = await request("/api/topics");
    assert.equal(afterDelete.data.topics.length, 0);

    console.log("api tests passed");
  } finally {
    child.kill();
    await wait(400);
    try {
      fs.rmSync(dataDir, { recursive: true, force: true });
    } catch {
      // Windows may keep the SQLite file locked briefly after process exit.
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
