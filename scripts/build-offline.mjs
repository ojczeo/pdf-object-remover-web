import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

async function listFiles(dir) {
  const paths = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    if (entry.isDirectory()) paths.push(...await listFiles(path));
    else paths.push(path);
  }
  return paths;
}
const files = (await listFiles("dist")).filter(path => path !== "dist/sw.js").sort();
const hash = createHash("sha256");
for (const path of files) hash.update(path).update(await readFile(path));
const urls = files.map(path => "./" + path.slice(5));
await writeFile("dist/sw.js", `
const prefix = "pdf-remover:" + self.registration.scope + ":";
const name = prefix + "${hash.digest("hex").slice(0, 20)}";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(${JSON.stringify(urls)})));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== name) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(name);
    const key = event.request.mode === "navigate" ? new URL("index.html", self.registration.scope).href : event.request;
    return await cache.match(key) || fetch(event.request);
  })());
});
`);
