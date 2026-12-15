// A static server for dist/, on http://localhost:4173. A site built for a folder of its host (a
// SITE_URL like https://example.github.io/folder/) is also served under that folder, as its 404 page
// links from there. An unknown address gets the 404 page, with its status.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const DIST = path.join(import.meta.dirname, "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".jpg": "image/jpeg", ".gif": "image/gif", ".woff2": "font/woff2", ".txt": "text/plain", ".xml": "application/xml" };
let BASE = "/";
try { BASE = new URL(fs.readFileSync(path.join(DIST, "index.html"), "utf8").match(/<link rel="canonical" href="([^"]+)">/)[1]).pathname; } catch { /* not built yet */ }

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (BASE !== "/" && p.startsWith(BASE)) p = "/" + p.slice(BASE.length);
  let f = path.normalize(path.join(DIST, p)), status = 200;
  if (f !== DIST && !f.startsWith(DIST + path.sep)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) {
    f = path.join(DIST, "404.html"), status = 404;
    if (!fs.existsSync(f)) return res.writeHead(404).end("Not found");
  }
  res.writeHead(status, { "Content-Type": TYPES[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(f).pipe(res);
}).listen(4173, "127.0.0.1", () => console.log(`http://localhost:4173${BASE}`));
