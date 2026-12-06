#!/usr/bin/env node
/* Check Chrome manifest parsing, installability and service-worker readiness. */

const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9222";
const targets = await (await fetch(`${endpoint}/json/list`)).json();
const page = targets.find((item) => item.type === "page" && item.url.includes("127.0.0.1"));
if (!page) throw new Error("No local page target");

const socket = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let nextId = 0;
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

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Network.setCacheDisabled", { cacheDisabled: true });
await send("Network.setBypassServiceWorker", { bypass: false });
await send("Page.navigate", {
  url: `${page.url.split("?")[0].split("#")[0]}?pwa=${Date.now()}#home`,
});
await new Promise((resolve) => setTimeout(resolve, 900));

const manifest = await send("Page.getAppManifest");
const errors = await send("Page.getInstallabilityErrors");
const runtime = await send("Runtime.evaluate", {
  expression: `(async () => ({
    manifestHref: document.querySelector('link[rel="manifest"]')?.href,
    serviceWorkerSupported: "serviceWorker" in navigator,
    serviceWorkerReady: Boolean(await Promise.race([
      navigator.serviceWorker?.ready.then(() => true),
      new Promise((resolve) => setTimeout(() => resolve(false), 2500))
    ])),
    standalone: matchMedia('(display-mode: standalone)').matches,
    installButtonVisible: !document.querySelector('#installBtn').hidden
  }))()`,
  awaitPromise: true,
  returnByValue: true,
});

console.log(JSON.stringify({
  manifestUrl: manifest.url,
  manifestErrors: manifest.errors,
  installabilityErrors: errors.installabilityErrors,
  runtime: runtime.result.value,
}, null, 2));

socket.close();
