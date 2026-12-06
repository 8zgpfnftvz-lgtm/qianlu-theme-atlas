#!/usr/bin/env node
/* Multi-viewport mobile layout metrics for the static PWA. */

const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9222";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function target() {
  const targets = await (await fetch(`${endpoint}/json/list`)).json();
  const page = targets.find((item) => item.type === "page" && item.url.includes("127.0.0.1"));
  if (!page) throw new Error("No localhost page target");
  return page;
}

async function websocket(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let id = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  return {
    send(method, params = {}) {
      const requestId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject });
        socket.send(JSON.stringify({ id: requestId, method, params }));
      });
    },
    close: () => socket.close(),
  };
}

async function evaluate(client, expression) {
  const response = await client.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result.value;
}

const page = await target();
const client = await websocket(page.webSocketDebuggerUrl);
await client.send("Runtime.enable");
await client.send("Page.enable");
await client.send("Network.enable");
await client.send("Network.setCacheDisabled", { cacheDisabled: true });
await client.send("Network.setBypassServiceWorker", { bypass: true });
await evaluate(client, `localStorage.removeItem('qianlu-theme-layout'); navigator.serviceWorker?.getRegistrations().then((items) => Promise.all(items.map((item) => item.unregister())))`);

const base = page.url.split("?")[0].split("#")[0];
const results = [];

for (const width of [320, 360, 390, 430]) {
  await client.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await client.send("Page.navigate", { url: `${base}?m=${width}-${Date.now()}#home` });
  await sleep(650);
  const home = await evaluate(client, `(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        x: Math.round(box.x), y: Math.round(box.y),
        w: Math.round(box.width), h: Math.round(box.height),
        font: style.fontSize, line: style.lineHeight, position: style.position
      };
    };
    return {
      viewport: [innerWidth, innerHeight],
      overflow: document.documentElement.scrollWidth - innerWidth,
      topbar: rect('.topbar'),
      search: rect('.global-search'),
      hero: rect('.hero-story'),
      heroTitle: rect('.hero-copy > strong'),
      heroSummary: rect('.hero-summary'),
      statCard: rect('.stat-card'),
      signalCard: rect('.signal-card'),
      pulseRow: rect('.pulse-row'),
      categoryTile: rect('.category-tile'),
      newThemeCards: document.querySelectorAll('#newThemeRadar .radar-item').length,
      mysticCards: document.querySelectorAll('#mysticRadar .radar-item').length,
      mobileNav: rect('.mobile-nav'),
      navButton: rect('.mobile-nav button'),
      bodyFont: getComputedStyle(document.body).fontSize
    };
  })()`);
  const topbarAfterScroll = await evaluate(client, `(async () => {
    scrollTo(0, 500);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const box = document.querySelector('.topbar').getBoundingClientRect();
    const result = {
      scrollY: Math.round(scrollY),
      topbarY: Math.round(box.y),
      bodyTouchAction: getComputedStyle(document.body).touchAction
    };
    scrollTo(0, 0);
    return result;
  })()`);

  await evaluate(client, `document.querySelector('.mobile-nav [data-view="library"]').click()`);
  await sleep(100);
  const library = await evaluate(client, `(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        w: Math.round(box.width), h: Math.round(box.height),
        font: style.fontSize, line: style.lineHeight
      };
    };
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      filter: rect('.filter-chip'),
      layout: document.querySelector('[data-layout].is-active')?.dataset.layout,
      mindRoot: rect('.mind-focus'),
      mindCategory: rect('.mind-leaf.is-category'),
      mindCategoryCopy: rect('.mind-leaf.is-category .mind-leaf-copy strong')
    };
  })()`);

  await evaluate(client, `document.querySelector('.mind-leaf.is-category').click()`);
  await sleep(100);
  const mindmapOpen = await evaluate(client, `(() => {
    const leaves = [...document.querySelectorAll('.mind-leaf.is-theme')];
    const leaf = leaves.find((item) => item.textContent.includes('半导体')) || leaves[0];
    const box = leaf.getBoundingClientRect();
    const root = document.querySelector('.mind-focus').getBoundingClientRect();
    return {
      categoryFocused: document.querySelector('.mind-focus-copy strong')?.textContent,
      leafWidth: Math.round(box.width),
      leafHeight: Math.round(box.height),
      rootWidth: Math.round(root.width),
      themeLeaves: document.querySelectorAll('.mind-leaf.is-theme').length,
      overflow: document.documentElement.scrollWidth - innerWidth
    };
  })()`);
  await evaluate(client, `(() => {
    const leaves = [...document.querySelectorAll('.mind-leaf.is-theme')];
    const leaf = leaves.find((item) => item.textContent.includes('半导体')) || leaves[0];
    leaf.click();
  })()`);
  await sleep(120);
  const detail = await evaluate(client, `(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        w: Math.round(box.width), h: Math.round(box.height),
        font: style.fontSize, line: style.lineHeight
      };
    };
    return {
      open: !document.querySelector('#detailSheet').hidden,
      overflow: document.documentElement.scrollWidth - innerWidth,
      sheet: rect('.detail-sheet'),
      title: rect('.detail-hero h1'),
      bookmark: rect('.bookmark-btn'),
      coreMap: rect('.core-map'),
      coreNode: rect('.core-map-node'),
      coreGroups: document.querySelectorAll('.core-map-group').length,
      coreNodes: document.querySelectorAll('.core-map-node').length,
      briefLines: document.querySelectorAll('.detail-brief p').length,
      sections: [...document.querySelectorAll('.detail-section h2')].map((item) => item.textContent),
      stockRow: rect('.stock-row')
    };
  })()`);
  await evaluate(client, `document.querySelector('[data-close="detail"]').click()`);
  results.push({ width, home, topbarAfterScroll, library, mindmapOpen, detail });
}

console.log(JSON.stringify(results, null, 2));
client.close();
