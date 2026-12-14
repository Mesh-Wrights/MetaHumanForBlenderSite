// The latest release of the add-on, read in the browser from GitHub, so a new release shows on the site
// without rebuilding it. The page carries the release it was built with; this only replaces it.
//   data-release="version | date | winsize | macsize | zipsize"   the text
//   data-release-href="notes | win | mac | zip"                     the link
// The answer is kept for an hour (GitHub allows 60 unsigned requests an hour per address).

const REPO = "Mesh-Wrights/MetaHumanForBlender";
const KEEP = "mfb-release", HOUR = 3600e3;

function facts(d) {
  const asset = (re) => d.assets.find((a) => re.test(a.name));
  const file = (re) => { const a = asset(re); return a && { url: a.browser_download_url, size: `${(a.size / 1e6).toFixed(1)} MB` }; };
  const win = file(/Setup\.exe$/), mac = file(/macOS\.zip$/), zip = file(/^MetaHuman-for-Blender-[\d.]+\.zip$/);
  return {
    version: d.tag_name.replace(/^v/, ""),
    // the same words as the build: "11 December 2026"
    date: new Date(d.published_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
    notes: d.html_url,
    win: win?.url, winsize: win?.size, mac: mac?.url, macsize: mac?.size, zip: zip?.url, zipsize: zip?.size,
  };
}

async function latest() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEEP));
    if (kept && Date.now() - kept.at < HOUR) return kept.facts;
  } catch { /* nothing kept */ }
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const f = facts(await r.json());
  try { localStorage.setItem(KEEP, JSON.stringify({ at: Date.now(), facts: f })); } catch { /* private mode */ }
  return f;
}

latest().then((f) => {
  for (const e of document.querySelectorAll("[data-release]")) if (f[e.dataset.release]) e.textContent = f[e.dataset.release];
  for (const e of document.querySelectorAll("[data-release-href]")) if (f[e.dataset.releaseHref]) e.href = f[e.dataset.releaseHref];
}, () => { /* offline or rate-limited: the release the page was built with stands */ });
