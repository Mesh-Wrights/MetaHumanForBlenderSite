// Checks dist/: every link to the site, its anchors and files must exist, every page must say where it
// is published (its canonical link) and be in the sitemap, and no page may carry an inline style, so the
// site can run under a strict Content Security Policy. Links are read as a browser reads them, from the
// page's address; the 404 page is read from a deep missing address, as it answers for any.
import fs from "node:fs";
import path from "node:path";
import { siteUrl, sitemapUrls } from "./site.mjs";

const DIST = path.join(import.meta.dirname, "dist");
const NOT_FOUND = path.join(DIST, "404.html");
const pages = fs.readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith(".html")).map((f) => path.join(DIST, f));
const text = new Map(pages.map((p) => [p, fs.readFileSync(p, "utf8")]));
const ids = new Map([...text].map(([p, t]) => [p, new Set([...t.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
const canonicalOf = (t) => t.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
// the address of a page under the site: "", "docs/", "docs/face-rig/"
const local = (page) => path.relative(DIST, page).replace(/\\/g, "/").replace(/(^|\/)index\.html$/, "$1");
const decode = (s) => { try { return decodeURIComponent(s); } catch { return null; } };

let links = 0, bad = 0;
const fail = (what) => { console.log(`[FAIL] ${what}`); bad++; };

// the address the site was built for, given by the landing page
let site;
try { site = siteUrl(canonicalOf(text.get(path.join(DIST, "index.html")) ?? "") ?? ""); } catch (e) { console.log(`[FAIL] index.html: ${e.message}`); process.exit(1); }
const SITE = site.href, BASE = site.pathname;
if (!text.has(NOT_FOUND)) fail("404.html is missing");
const opened = (page) => (page === NOT_FOUND ? `${SITE}no/such/page/` : SITE + local(page));

for (const [page, t] of text) {
  for (const [, raw] of t.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const href = raw.replace(/&amp;/g, "&");
    if (href.startsWith("#")) {                                       // on this page
      links++;
      if (href !== "#" && !ids.get(page).has(decode(href.slice(1)))) fail(`${local(page)}: ${raw}`);
      continue;
    }
    let u;
    try { u = new URL(href, opened(page)); } catch { fail(`${local(page)}: ${raw} is not an address`); continue; }
    if (u.origin !== site.origin) continue;                         // another site
    links++;
    if (!u.pathname.startsWith(BASE)) { fail(`${local(page)}: ${raw} leads outside the site`); continue; }
    // decoded segment by segment: an encoded / is a character of a name, not a folder
    const parts = u.pathname.slice(BASE.length).split("/").map(decode), hash = decode(u.hash.slice(1));
    if (parts.includes(null) || hash === null || parts.some((s) => /[/\\]/.test(s))) { fail(`${local(page)}: ${raw} is badly encoded`); continue; }
    const rel = parts.join("/");
    let to = path.join(DIST, rel);
    if (to !== DIST && !to.startsWith(DIST + path.sep)) { fail(`${local(page)}: ${raw} leads outside dist/`); continue; }
    if (fs.existsSync(to) && fs.statSync(to).isDirectory()) to = path.join(to, "index.html");
    if (fs.existsSync(to) && (!hash || ids.get(to)?.has(hash))) continue;
    fail(`${local(page)}: ${raw}`);
  }
  if (/<[a-z](?:[^>"']|"[^"]*"|'[^']*')*?\sstyle\s*=|<style[\s>]/i.test(t)) fail(`${local(page)}: inline style; put it in a stylesheet`);
  const canonical = canonicalOf(t), noindex = t.includes('<meta name="robots" content="noindex">');
  if (page === NOT_FOUND) { if (canonical || !noindex) fail("404.html: must be noindex, with no canonical link"); }
  else if (canonical !== SITE + local(page)) fail(`${local(page)}: canonical link is ${canonical}, not ${SITE + local(page)}`);
  else if (noindex) fail(`${local(page)}: noindex`);
}

// the sitemap lists every page but the 404, at its canonical address; robots.txt points to it
const read = (f) => (fs.existsSync(path.join(DIST, f)) ? fs.readFileSync(path.join(DIST, f), "utf8") : "");
let listed = [];
try { listed = sitemapUrls(read("sitemap.xml")); } catch (e) { fail(e.message); }
const expected = pages.filter((p) => p !== NOT_FOUND).map((p) => SITE + local(p));
for (const u of expected) if (!listed.includes(u)) fail(`sitemap.xml: ${u} is missing`);
for (const u of listed) if (!expected.includes(u)) fail(`sitemap.xml: ${u} is not a page`);
if (!read("robots.txt").split(/\r?\n/).includes(`Sitemap: ${SITE}sitemap.xml`)) fail(`robots.txt: no line Sitemap: ${SITE}sitemap.xml`);

console.log(`${links} links to the site in ${pages.length} pages, ${listed.length} pages in the sitemap, ${bad} problems`);
process.exit(bad ? 1 : 0);
