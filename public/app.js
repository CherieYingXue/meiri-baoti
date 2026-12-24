const NAME_KEY = "baoti-name";

const state = {
  name: localStorage.getItem(NAME_KEY) || "",
  view: "home",
  grouped: false,
  today: "",
  dateLabel: "",
  categories: [],
  topics: [],
  error: "",
  saving: false,
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateLabel(isoDate) {
  const date = new Date(`${isoDate}T12:00:00+08:00`);
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

async function api(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "操作失败");
  }
  return data;
}

async function loadMeta() {
  const meta = await api("/api/meta");
  state.today = meta.today;
  state.categories = meta.categories;
  state.dateLabel = formatDateLabel(meta.today);
}

async function loadTopics() {
  const data = await api(`/api/topics?date=${encodeURIComponent(state.today)}`);
  state.topics = data.topics;
}

function topicCard(topic) {
  const tags = topic.categories
    .map((item) => `<span class="tag">${escapeHtml(item)}</span>`)
    .join("");
  const publish = topic.published
    ? `<span class="published-label">已发</span>`
    : `<button class="btn btn-publish" data-publish="${topic.id}">已发</button>`;
  return `
    <article class="card ${topic.published ? "published" : ""}">
      <p class="title">${escapeHtml(topic.title)}</p>
      ${tags ? `<div class="meta">${tags}</div>` : ""}
      <p class="author">报题人：${escapeHtml(topic.author)}</p>
      <div class="actions">
        ${publish}
        <button class="btn btn-delete" data-delete="${topic.id}">删除</button>
      </div>
    </article>
  `;
}

function renderLogin() {
  return `
    <section class="login">
      <h1>每日发稿报题</h1>
      <p>请输入自己的姓名登录。登录后可填写稿件题目，所有人都能看到报题人。</p>
      <form id="login-form">
        <label for="name">姓名</label>
        <input id="name" name="name" type="text" maxlength="30" autocomplete="name" placeholder="请输入姓名" />
        <div class="form-actions">
          <button class="btn btn-report" type="submit">登录</button>
        </div>
        <p class="error" id="login-error"></p>
      </form>
    </section>
  `;
}

function renderHome() {
  const list = state.grouped ? renderGrouped() : renderChronological();
  const toggle = state.grouped
    ? `<button class="btn btn-ghost" id="order-btn">按报题顺序</button>`
    : `<button class="btn btn-ghost" id="group-btn">分类整理</button>`;

  return `
    <header class="topbar">
      <div>
        <p class="date">${escapeHtml(state.dateLabel)}</p>
        <p class="subtitle">每日发稿报题</p>
        <p class="who">当前：${escapeHtml(state.name)}<button type="button" id="switch-user">更换姓名</button></p>
      </div>
      <button class="btn btn-report" id="go-report">报题</button>
    </header>
    <div class="toolbar">
      <h2>${state.grouped ? "按类别整理" : "今日报题"}</h2>
      ${toggle}
    </div>
    ${state.error ? `<p class="error">${escapeHtml(state.error)}</p>` : ""}
    ${list}
  `;
}

function renderChronological() {
  if (!state.topics.length) {
    return `<p class="empty">今天还没有报题，点击右上角「报题」开始填写。</p>`;
  }
  return state.topics.map(topicCard).join("");
}

function renderGrouped() {
  const uncategorized = state.topics.filter((topic) => !topic.categories.length);
  const groups = state.categories.map((category) => {
    const items = state.topics.filter((topic) => topic.categories.includes(category));
    return `
      <section class="group">
        <h3>${escapeHtml(category)}</h3>
        ${items.length ? items.map(topicCard).join("") : `<p class="empty">暂无报题</p>`}
      </section>
    `;
  });
  if (uncategorized.length) {
    groups.push(`
      <section class="group">
        <h3>未选类别</h3>
        ${uncategorized.map(topicCard).join("")}
      </section>
    `);
  }
  return groups.join("");
}

function renderReport() {
  const choices = state.categories
    .map(
      (category) => `
        <label class="choice">
          <input type="checkbox" name="category" value="${escapeHtml(category)}" />
          <span>${escapeHtml(category)}</span>
        </label>
      `
    )
    .join("");

  return `
    <section class="form-page">
      <button class="btn btn-ghost back" id="back-home">返回</button>
      <h1>报题</h1>
      <p class="hint">填写稿件题目，并选择拟发类别，可多选。</p>
      <form id="report-form">
        <label for="title">稿件题目</label>
        <textarea id="title" name="title" maxlength="300" placeholder="请输入稿件题目"></textarea>
        <label>拟发类别</label>
        <div class="choices">${choices}</div>
        <div class="form-actions">
          <button class="btn btn-ghost" type="button" id="cancel-report">取消</button>
          <button class="btn btn-report" type="submit" ${state.saving ? "disabled" : ""}>保存</button>
        </div>
        <p class="error">${escapeHtml(state.error)}</p>
      </form>
    </section>
  `;
}

function render() {
  const app = document.getElementById("app");
  if (!state.name) {
    app.innerHTML = renderLogin();
    bindLogin();
    return;
  }
  if (state.view === "report") {
    app.innerHTML = renderReport();
    bindReport();
    return;
  }
  app.innerHTML = renderHome();
  bindHome();
}

function bindLogin() {
  const form = document.getElementById("login-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("name").value.replace(/\s+/g, " ").trim();
    const error = document.getElementById("login-error");
    if (!name) {
      error.textContent = "请输入姓名";
      return;
    }
    state.name = name;
    localStorage.setItem(NAME_KEY, name);
    state.error = "";
    await refreshHome();
  });
}

function bindHome() {
  document.getElementById("go-report").addEventListener("click", () => {
    state.view = "report";
    state.error = "";
    render();
  });
  document.getElementById("switch-user").addEventListener("click", () => {
    state.name = "";
    localStorage.removeItem(NAME_KEY);
    render();
  });
  const groupBtn = document.getElementById("group-btn");
  const orderBtn = document.getElementById("order-btn");
  if (groupBtn) {
    groupBtn.addEventListener("click", () => {
      state.grouped = true;
      render();
    });
  }
  if (orderBtn) {
    orderBtn.addEventListener("click", () => {
      state.grouped = false;
      render();
    });
  }
  document.querySelectorAll("[data-publish]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await api(`/api/topics/${button.dataset.publish}/publish`, { method: "POST" });
        await refreshHome(false);
      } catch (error) {
        state.error = error.message;
        render();
      }
    });
  });
  document.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirm("确定删除这条报题吗？删除后将不再显示。")) return;
      try {
        await api(`/api/topics/${button.dataset.delete}`, { method: "DELETE" });
        await refreshHome(false);
      } catch (error) {
        state.error = error.message;
        render();
      }
    });
  });
}

function bindReport() {
  const goHome = () => {
    state.view = "home";
    state.error = "";
    render();
  };
  document.getElementById("back-home").addEventListener("click", goHome);
  document.getElementById("cancel-report").addEventListener("click", goHome);
  document.getElementById("title").addEventListener("input", () => {
    if (state.error) {
      state.error = "";
      const error = document.querySelector(".form-page .error");
      if (error) error.textContent = "";
    }
  });
  document.getElementById("report-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = document.getElementById("title").value.trim();
    const categories = [...document.querySelectorAll('input[name="category"]:checked')].map(
      (input) => input.value
    );
    if (!title) {
      state.error = "请填写稿件题目";
      render();
      document.getElementById("title").value = title;
      return;
    }
    state.saving = true;
    state.error = "";
    render();
    try {
      await api("/api/topics", {
        method: "POST",
        body: JSON.stringify({ title, author: state.name, categories }),
      });
      state.saving = false;
      state.view = "home";
      await refreshHome();
    } catch (error) {
      state.saving = false;
      state.error = error.message;
      render();
    }
  });
}

async function refreshHome(showError = true) {
  try {
    await loadTopics();
    state.error = "";
  } catch (error) {
    if (showError) state.error = error.message;
  }
  render();
}

async function boot() {
  try {
    await loadMeta();
    if (state.name) await loadTopics();
  } catch (error) {
    state.error = error.message;
  }
  render();
  setInterval(async () => {
    if (!state.name || state.view !== "home") return;
    try {
      const previous = JSON.stringify(state.topics);
      await loadTopics();
      if (JSON.stringify(state.topics) !== previous) render();
    } catch {
      // Keep the current list if a refresh fails.
    }
  }, 4000);
}

boot();
