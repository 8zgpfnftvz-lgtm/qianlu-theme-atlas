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
      card: rect('.theme-card'),
      cardTitle: rect('.theme-card h3')
    };
  })()`);

  await evaluate(client, `document.querySelectorAll('.filter-chip')[1].click()`);
  await sleep(100);
  const filtered = await evaluate(client, `(() => {
    const cards = [...document.querySelectorAll('.theme-card')];
    const card = cards.find((item) => item.textContent.includes('半导体')) || cards[0];
    const box = card.getBoundingClientRect();
    return {
      cardWidth: Math.round(box.width),
      cardHeight: Math.round(box.height),
      themeCards: cards.length,
      overflow: document.documentElement.scrollWidth - innerWidth
    };
  })()`);
  await evaluate(client, `(() => {
    const cards = [...document.querySelectorAll('.theme-card')];
    const card = cards.find((item) => item.textContent.includes('半导体')) || cards[0];
    card.click();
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
      coreCodes: document.querySelectorAll('.core-map-node small').length,
      briefLines: document.querySelectorAll('.detail-brief p').length,
      sections: [...document.querySelectorAll('.detail-section h2')].map((item) => item.textContent),
      historicalRows: document.querySelectorAll('.stock-list .stock-row').length,
      hasMoreHistory: Boolean(document.querySelector('.stock-list-more')),
      moreHistoryText: document.querySelector('.stock-list-more > summary')?.textContent || '',
      stockRow: rect('.stock-row')
    };
  })()`);
  await evaluate(client, `document.querySelector('.core-map-node').click()`);
  await sleep(1800);
  const stockDetail = await evaluate(client, `(() => ({
    open: !document.querySelector('#stockModal').hidden,
    title: document.querySelector('#stockModalTitle')?.textContent || '',
    chart: Boolean(document.querySelector('.stock-line-chart')),
    candles: document.querySelectorAll('.stock-line-chart rect').length,
    wicks: document.querySelectorAll('.stock-line-chart line').length,
    chartLabel: document.querySelector('.stock-line-chart')?.getAttribute('aria-label') || '',
    chartSource: document.querySelector('#stockChartSource')?.textContent || '',
    chartEmpty: Boolean(document.querySelector('.stock-chart-empty')),
    partners: document.querySelectorAll('.partner-item').length,
    overflow: document.documentElement.scrollWidth - innerWidth
  }))()`);
  const swipeTriggered = await evaluate(client, `(() => {
    try {
      const el = document.querySelector('.stock-modal');
      const makeTouch = (x, y) => new Touch({
        identifier: 1, target: el, clientX: x, clientY: y,
        screenX: x, screenY: y, pageX: x, pageY: y,
        radiusX: 2, radiusY: 2, force: 1
      });
      const start = makeTouch(5, 240);
      const move = makeTouch(130, 242);
      el.dispatchEvent(new TouchEvent('touchstart', {
        bubbles: true, cancelable: true, touches: [start], changedTouches: [start]
      }));
      el.dispatchEvent(new TouchEvent('touchmove', {
        bubbles: true, cancelable: true, touches: [move], changedTouches: [move]
      }));
      el.dispatchEvent(new TouchEvent('touchend', {
        bubbles: true, cancelable: true, touches: [], changedTouches: [move]
      }));
      return true;
    } catch {
      return false;
    }
  })()`);
  await sleep(260);
  const swipeClosed = await evaluate(client, `document.querySelector('#stockModal').hidden`);
  if (!swipeClosed) {
    await evaluate(client, `document.querySelector('#stockModal [data-close="stock"]').click()`);
  }
  await evaluate(client, `document.querySelector('[data-close="detail"]').click()`);
  results.push({
    width, home, topbarAfterScroll, library, filtered, detail,
    stockDetail: { ...stockDetail, swipeTriggered, swipeClosed }
  });
}

console.log(JSON.stringify(results, null, 2));
client.close();
