// Checks the published site, after a deployment: every page of its sitemap answers at its canonical
// address, and so do robots.txt, the search index, the sharing picture and the downloads; an unknown
// address answers 404 with our page.
//   SITE_URL=https://example.org/ npm run check:live
// Right after a deployment the host can serve the previous files for a few minutes: a failed round
// is tried again every 30 seconds, for WAIT minutes (12 by default).
const SITE = process.env.SITE_URL ?? "";
if (!/^https?:\/\/[^/]+\/(?:[\w.-]+\/)*$/.test(SITE)) {
  console.log("SITE_URL must be the site's address, ending with /");
  process.exit(2);
}
const WAIT = Number(process.env.WAIT ?? 12) * 60e3, start = Date.now();

async function get(url, method = "GET") {
  const r = await fetch(url, { method, redirect: "follow", headers: { "User-Agent": "site-check" }, signal: AbortSignal.timeout(30e3) });
  return { status: r.status, type: r.headers.get("content-type") ?? "", text: method === "GET" ? await r.text() : "" };
}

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

  await want(`${SITE}robots.txt`, (r) => status(200)(r) || (!r.text.split("\n").includes(`Sitemap: ${SITE}sitemap.xml`) && "doesn't give the sitemap"));
  const map = await want(`${SITE}sitemap.xml`, status(200));
  const pages = map?.status === 200 ? [...map.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&")) : [];
  if (map?.status === 200 && !pages.length) problems.push("sitemap.xml lists no page");
  const downloads = new Set();
  for (const url of pages) {
    const r = await want(url, (r) => status(200)(r) || (!r.type.startsWith("text/html") && r.type)
      || (r.text.match(/<link rel="canonical" href="([^"]+)">/)?.[1] !== url && "its canonical link is another address"));
    for (const [, u] of r?.text.matchAll(/href="(https:\/\/github\.com\/[^"]+\/releases\/download\/[^"]+)"/g) ?? []) downloads.add(u);
  }
  await want(`${SITE}docs/search.json`, (r) => {
    if (r.status !== 200) return status(200)(r);
    try { JSON.parse(r.text); } catch { return "not JSON"; }
  });
  await want(`${SITE}img/social.jpg`, (r) => status(200)(r) || (!r.type.startsWith("image/jpeg") && r.type));
  await want(`${SITE}no-such-page-${Date.now()}/`, (r) => status(404)(r) || (!r.text.includes("This page isn't here") && "not our 404 page"));
  if (pages.length && !downloads.size) problems.push("no download link on the pages");
  for (const u of downloads) await want(u, status(200), "HEAD");
  return { problems, pages: pages.length, downloads: downloads.size };
}

for (;;) {
  const { problems, pages, downloads } = await round();
  if (!problems.length) {
    console.log(`${SITE}: ${pages} pages, robots.txt, search index, sharing picture, 404 and ${downloads} downloads answer`);
    process.exit(0);
  }
  if (Date.now() - start > WAIT) {
    for (const p of problems) console.log(`[FAIL] ${p}`);
    process.exit(1);
  }
  console.log(`${problems.length} problems (${problems[0]}), trying again in 30 s`);
  await new Promise((r) => setTimeout(r, 30e3));
}
