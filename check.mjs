// Checks dist/: every internal link, anchor and file must exist, every page must say where it is
// published (its canonical link) and be in the sitemap, and no page may carry an inline style, so the
// site can run under a strict Content Security Policy.
import fs from "node:fs";
import path from "node:path";

const DIST = path.join(import.meta.dirname, "dist");
const NOT_FOUND = path.join(DIST, "404.html");
const pages = fs.readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith(".html")).map((f) => path.join(DIST, f));
const text = new Map(pages.map((p) => [p, fs.readFileSync(p, "utf8")]));
const ids = new Map([...text].map(([p, t]) => [p, new Set([...t.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
const canonicalOf = (t) => t.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
// the address of a page under the site: "", "docs/", "docs/face-rig/"
const local = (page) => path.relative(DIST, page).replace(/\\/g, "/").replace(/(^|\/)index\.html$/, "$1");

let links = 0, bad = 0;
const fail = (what) => { console.log(`[FAIL] ${what}`); bad++; };

// the address the site was built for, given by the landing page
const SITE = canonicalOf(text.get(path.join(DIST, "index.html")) ?? "");
if (!SITE) { console.log("[FAIL] index.html has no canonical link"); process.exit(1); }
const BASE = new URL(SITE).pathname;

for (const [page, t] of text) {
  for (const [, url] of t.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    if (/^https?:/.test(url)) continue;
    links++;
    const [file, hash] = url.split("#").map(decodeURIComponent);
    let to;
    if (file.startsWith("/")) {                     // from the host, as the 404 page links
      if (!file.startsWith(BASE)) { fail(`${local(page)}: ${url} is outside ${BASE}`); continue; }
      to = path.join(DIST, file.slice(BASE.length));
    } else to = file ? path.resolve(path.dirname(page), file) : page;
    if (fs.existsSync(to) && fs.statSync(to).isDirectory()) to = path.join(to, "index.html");
    if (fs.existsSync(to) && (!hash || ids.get(to)?.has(hash))) continue;
    fail(`${local(page)}: ${url}`);
  }
  if (/\sstyle="|<style[\s>]/.test(t)) fail(`${local(page)}: inline style; put it in the stylesheet`);
  const canonical = canonicalOf(t), noindex = t.includes('<meta name="robots" content="noindex">');
  if (page === NOT_FOUND) { if (canonical || !noindex) fail("404.html: must be noindex, with no canonical link"); }
  else if (canonical !== SITE + local(page)) fail(`${local(page)}: canonical link is ${canonical}, not ${SITE + local(page)}`);
  else if (noindex) fail(`${local(page)}: noindex`);
}

// the sitemap lists every page but the 404, at its canonical address; robots.txt points to it
const sitemap = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const expected = pages.filter((p) => p !== NOT_FOUND).map((p) => SITE + local(p));
for (const u of expected) if (!listed.includes(u)) fail(`sitemap.xml: ${u} is missing`);
for (const u of listed) if (!expected.includes(u)) fail(`sitemap.xml: ${u} is not a page`);
const robots = fs.existsSync(path.join(DIST, "robots.txt")) ? fs.readFileSync(path.join(DIST, "robots.txt"), "utf8") : "";
if (!robots.split("\n").includes(`Sitemap: ${SITE}sitemap.xml`)) fail("robots.txt: no line Sitemap: " + SITE + "sitemap.xml");

console.log(`${links} internal links in ${pages.length} pages, ${listed.length} pages in the sitemap, ${bad} problems`);
process.exit(bad ? 1 : 0);
