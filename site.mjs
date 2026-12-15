// What build.mjs, check.mjs and check-live.mjs agree on: the form of the site's address, of the build
// mark that tells one deployment from the previous one, and of the sitemap.

// SITE_URL: http(s), no user, query or fragment, a folder ending with /, written as the browser writes it
export function siteUrl(s) {
  let u;
  try { u = new URL(s); } catch { throw new Error(`SITE_URL is not an address: ${s}`); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash || !u.pathname.endsWith("/") || u.href !== s)
    throw new Error(`SITE_URL must be an http(s) address ending with /, written in full like ${u.href}: ${s}`);
  return u;
}

// BUILD_ID: given by Deploy, written in every page, the sitemap and robots.txt
export const BUILD = /^[\w.-]{1,80}$/;

// the sitemap as build.mjs writes it; gives its addresses, or throws
const SHAPE = /^<\?xml version="1\.0" encoding="UTF-8"\?>\n(?:<!-- build [\w.-]+ -->\n)?<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n(?:  <url><loc>[^<]+<\/loc><\/url>\n)+<\/urlset>\n$/;
export function sitemapUrls(text) {
  if (!SHAPE.test(text)) throw new Error("sitemap.xml is not a list of <url><loc> in a sitemap <urlset>");
  const urls = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const twice = urls.find((u, i) => urls.indexOf(u) !== i);
  if (twice) throw new Error(`sitemap.xml lists ${twice} twice`);
  return urls;
}
