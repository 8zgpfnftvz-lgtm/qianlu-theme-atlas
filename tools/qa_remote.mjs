#!/usr/bin/env node
/* Minimal Chrome DevTools Protocol smoke test for the static PWA. */

const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9222";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageTarget() {
  const response = await fetch(`${endpoint}/json/list`);
  if (!response.ok) throw new Error(`CDP target discovery failed: HTTP ${response.status}`);
  const targets = await response.json();
  const target = targets.find((item) => item.type === "page" && item.url.includes("127.0.0.1"));
  if (!target) throw new Error("No localhost page target found");
  return target;
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let nextId = 1;

  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });

  return {
    send(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() {
      socket.close();
    },
  };
}

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "Runtime exception");
  }
  return result.result?.value;
}

const page = await pageTarget();
const client = await connect(page.webSocketDebuggerUrl);

await client.send("Runtime.enable");
await client.send("Page.enable");
await client.send("Emulation.setDeviceMetricsOverride", {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await evaluate(client, `localStorage.removeItem('qianlu-theme-bookmarks-v1')`);
await client.send("Page.navigate", {
  url: `${page.url.split("?")[0].split("#")[0]}?qa=${Date.now()}#home`,
});
await sleep(800);

const initial = await evaluate(client, `(() => ({
  viewport: [innerWidth, innerHeight],
  documentWidth: document.documentElement.scrollWidth,
  homeVisible: !document.querySelector('#view-home').hidden,
  themeCards: document.querySelectorAll('#themeGrid .theme-card').length,
  signals: document.querySelectorAll('#freshSignals .signal-card').length,
  mobileNav: getComputedStyle(document.querySelector('.mobile-nav')).display,
  sideRail: getComputedStyle(document.querySelector('.side-rail')).display,
  overflowX: document.documentElement.scrollWidth - innerWidth,
  loadingGone: document.querySelector('#loading').hidden || document.querySelector('#loading').classList.contains('is-hidden'),
  title: document.title
}))()`);

await evaluate(client, `document.querySelector('#freshSignals .signal-card').click()`);
await sleep(160);
const detail = await evaluate(client, `(() => ({
  open: !document.querySelector('#detailSheet').hidden,
  title: document.querySelector('#detailContent h1')?.textContent || '',
  savedButton: Boolean(document.querySelector('[data-action="toggle-bookmark"]')),
  overflowX: document.documentElement.scrollWidth - innerWidth
}))()`);

await evaluate(client, `document.querySelector('#detailContent [data-action="toggle-bookmark"]').click()`);
await sleep(100);
const bookmark = await evaluate(client, `(() => ({
  count: JSON.parse(localStorage.getItem('qianlu-theme-bookmarks-v1') || '[]').length,
  button: document.querySelector('[data-action="toggle-bookmark"]')?.textContent.trim() || ''
}))()`);

await evaluate(client, `document.querySelector('[data-close="detail"]').click()`);
await evaluate(client, `document.querySelector('.mobile-nav [data-view="library"]').click()`);
await sleep(100);
await evaluate(client, `(() => {
  const input = document.querySelector('#librarySearch');
  input.value = '机器人';
  input.dispatchEvent(new Event('input', { bubbles: true }));
})()`);
await sleep(100);
const search = await evaluate(client, `(() => ({
  view: !document.querySelector('#view-library').hidden,
  count: document.querySelector('#libraryCount').textContent,
  cards: document.querySelectorAll('#themeGrid .theme-card').length,
  first: document.querySelector('#themeGrid .theme-card h3')?.textContent || '',
  overflowX: document.documentElement.scrollWidth - innerWidth
}))()`);

await evaluate(client, `document.querySelector('.mobile-nav [data-view="events"]').click()`);
await sleep(100);
const events = await evaluate(client, `(() => ({
  view: !document.querySelector('#view-events').hidden,
  cards: document.querySelectorAll('#eventTimeline .event-card').length,
  groups: document.querySelectorAll('#eventTimeline .event-group').length,
  overflowX: document.documentElement.scrollWidth - innerWidth
}))()`);

console.log(JSON.stringify({ initial, detail, bookmark, search, events }, null, 2));
client.close();
