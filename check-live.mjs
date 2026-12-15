// Checks the published site, after a deployment: every page of its sitemap answers at its canonical
// address, and so do robots.txt, the search index, the sharing picture and the downloads; an unknown
// address answers 404 with our page.
//   SITE_URL=https://example.org/ npm run check:live
// With BUILD_ID, every file that build.json lists must be served as that build made it, byte for byte,
// at its own address and, for a page, at its folder's; with BUILD_SHA256, build.json itself must be the
// one the build wrote. Right after a deployment the host can still serve previous files for a few minutes, so a failed round
// is tried again every 30 seconds, for WAIT minutes (12 by default).
import { createHash } from "node:crypto";
import { BUILD as BUILD_FORM, siteUrl, sitemapUrls } from "./site.mjs";

const SITE = process.env.SITE_URL ?? "", BUILD = process.env.BUILD_ID ?? "", WAIT = Number(process.env.WAIT ?? 12);
const LIST = (process.env.BUILD_SHA256 ?? "").toLowerCase();
if (LIST && !/^[0-9a-f]{64}$/.test(LIST)) { console.log(`BUILD_SHA256 is not a SHA-256: ${LIST}`); process.exit(2); }
try { siteUrl(SITE); } catch (e) { console.log(e.message); process.exit(2); }
if (BUILD && !BUILD_FORM.test(BUILD)) { console.log(`unexpected BUILD_ID ${BUILD}`); process.exit(2); }
if (!Number.isFinite(WAIT) || WAIT < 0) { console.log(`WAIT must be a number of minutes, not ${process.env.WAIT}`); process.exit(2); }
const end = Date.now() + WAIT * 60e3;

async function get(url, method = "GET") {
  const r = await fetch(url, { method, redirect: "follow", headers: { "User-Agent": "site-check" }, signal: AbortSignal.timeout(30e3) });
  const bytes = method === "GET" ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0);
  return { status: r.status, type: r.headers.get("content-type") ?? "", bytes, text: bytes.toString("utf8") };
}
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

async function round() {
  const problems = [];
  // test(r) gives what is wrong, or nothing
  const want = async (url, test, method) => {
    try {
      const r = await get(url, method), why = test(r);
      if (why) problems.push(`${url}: ${why}`);
      return r;
    } catch (e) { problems.push(`${url}: ${e.message}`); }
  };
  const status = (n) => (r) => r.status !== n && `answers ${r.status}, not ${n}`;
  const type = (t) => (r) => !r.type.startsWith(t) && `is ${r.type || "sent with no type"}, not ${t}`;
  const page = type("text/html");
  let notFound;                                    // the 404 page's SHA-256, when build.json gives it

  // every file of the build, as it made it
  if (BUILD) {
    let files = {};
    await want(`${SITE}build.json`, (r) => {
      if (r.status !== 200) return status(200)(r);
      let m;
      try { m = JSON.parse(r.text); } catch { return "is not JSON"; }
      if (m.build !== BUILD) return `is build ${m.build}, not ${BUILD} yet`;
      if (LIST && sha256(r.bytes) !== LIST) return "is not the list this build wrote";
      files = m.files ?? {};
      if (!Object.keys(files).length) return "lists no file";
    });
    // a page answers at its folder's address too, which a cache keeps apart
    const queue = Object.entries(files).flatMap(([name, hash]) => (/(^|\/)index\.html$/.test(name) ? [[name, hash], [name.replace(/index\.html$/, ""), hash]] : [[name, hash]]));
    notFound = files["404.html"];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let f; (f = queue.shift());) {
        const [name, hash] = f, url = SITE + name.split("/").map(encodeURIComponent).join("/");
        await want(url, (r) => status(200)(r) || (sha256(r.bytes) !== hash && "is not this build's file yet"));
      }
    }));
  }

  await want(`${SITE}robots.txt`, (r) => status(200)(r)
    || (!r.text.split(/\r?\n/).includes(`Sitemap: ${SITE}sitemap.xml`) && "doesn't give the sitemap"));
  let pages = [];
  await want(`${SITE}sitemap.xml`, (r) => {
    if (r.status !== 200) return status(200)(r);
    try { pages = sitemapUrls(r.text); } catch (e) { return e.message; }
  });
  const downloads = new Set();
  for (const url of pages) {
    const r = await want(url, (r) => status(200)(r) || page(r)
      || (r.text.match(/<link rel="canonical" href="([^"]+)">/)?.[1] !== url && "its canonical link is another address"));
    for (const [, u] of r?.text.matchAll(/href="(https:\/\/github\.com\/[^"]+\/releases\/download\/[^"]+)"/g) ?? []) downloads.add(u);
  }
  await want(`${SITE}docs/search.json`, (r) => {
    if (r.status !== 200) return status(200)(r);
    try { JSON.parse(r.text); } catch { return "is not JSON"; }
  });
  await want(`${SITE}img/social.jpg`, (r) => status(200)(r) || type("image/jpeg")(r));
  await want(`${SITE}no/such-page-${Date.now()}/`, (r) => status(404)(r) || page(r) || (!r.text.includes("This page isn't here") && "is not our 404 page")
    || (notFound && sha256(r.bytes) !== notFound && "is not this build's 404 page yet"));
  if (pages.length && !downloads.size) problems.push("no download link on the pages");
  for (const u of downloads) await want(u, status(200), "HEAD");
  return { problems, pages: pages.length, downloads: downloads.size };
}

for (;;) {
  const { problems, pages, downloads } = await round();
  if (!problems.length) {
    console.log(`${SITE}${BUILD ? ` (build ${BUILD})` : ""}: ${pages} pages, robots.txt, search index, sharing picture, 404 and ${downloads} downloads answer`);
    process.exit(0);
  }
  if (Date.now() + 30e3 > end) {
    for (const p of problems) console.log(`[FAIL] ${p}`);
    process.exit(1);
  }
  console.log(`${problems.length} problems (${problems[0]}), trying again in 30 s`);
  await new Promise((r) => setTimeout(r, 30e3));
}
