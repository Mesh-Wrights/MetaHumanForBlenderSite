// Builds the site into dist/. The guide is the one shipped with the latest release of the add-on:
// its docs/ folder is read at that release's tag, so the site never describes an unreleased tool.
//   npm run build            latest release
//   TAG=v1.0.8 npm run build a given release
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import MarkdownIt from "markdown-it";
import { BUILD as BUILD_FORM, siteUrl } from "./site.mjs";

const REPO = "Mesh-Wrights/MetaHumanForBlender";
const ROOT = import.meta.dirname;
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");
const SITE = process.env.SITE_URL ?? "https://mesh-wrights.github.io/MetaHumanForBlenderSite/";
const BASE = siteUrl(SITE).pathname;                      // where the site starts on its host: links that work from any depth
// Deploy names what it builds: build.json then lists every file with its SHA-256, so the check after the
// deployment can tell this build's files from the previous ones still in a cache
const BUILD = process.env.BUILD_ID ?? "";
if (BUILD && !BUILD_FORM.test(BUILD)) throw new Error(`unexpected BUILD_ID ${BUILD}`);
const CACHE = path.join(ROOT, ".cache");
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const strip = (h) => h.replace(/<\/?(?:a|b|code|em|kbd|strong)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- the release
async function release() {
  const url = `https://api.github.com/repos/${REPO}/releases/` + (process.env.TAG ? `tags/${process.env.TAG}` : "latest");
  const headers = { "User-Agent": "site-build" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const d = await r.json();
  if (!/^v[\w.-]+$/.test(d.tag_name)) throw new Error(`unexpected tag ${d.tag_name}`);
  // the site links to these installers: they must be files of this release, in this repository
  const home = `https://github.com/${REPO}/releases/download/${d.tag_name}/`;
  const asset = (re) => {
    const a = d.assets.find((x) => re.test(x.name));
    if (!a) throw new Error(`release ${d.tag_name} has no file like ${re}`);
    if (a.browser_download_url !== home + encodeURIComponent(a.name)) throw new Error(`release ${d.tag_name}: ${a.browser_download_url} is not ${home}${a.name}`);
    return { url: a.browser_download_url, name: a.name, size: `${(a.size / 1e6).toFixed(1)} MB` };
  };
  return {
    tag: d.tag_name, version: d.tag_name.slice(1), notes: d.html_url,
    date: new Date(d.published_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
    win: asset(/Setup\.exe$/), mac: asset(/macOS\.zip$/), zip: asset(/^MetaHuman-for-Blender-[\d.]+\.zip$/),
  };
}

function upstream(tag) {
  const dir = path.join(CACHE, tag);
  if (!fs.existsSync(path.join(dir, "docs"))) {
    fs.mkdirSync(CACHE, { recursive: true });
    execFileSync("git", ["-c", "advice.detachedHead=false", "clone", "--quiet", "--depth", "1", "--branch", tag, `https://github.com/${REPO}.git`, dir],
      { stdio: "inherit" });
  }
  return path.join(dir, "docs");
}

// ---------------------------------------------------------------- the guide
const GROUPS = [
  ["Start", [["HOW_TO_USE", "getting-started", "Getting started", "Install, update, and find the tools"]]],
  ["Bring it in", [["character-assembler", "character-assembler", "Character Assembler", "Build the character, dress it, check its clothes"]]],
  ["Face", [
    ["face-rig", "face-rig", "Face Rig", "Animate with the face board or the raw controls"],
    ["neutral-pose", "neutral-pose", "Neutral Pose", "Reshape the face at rest, or wrap it onto any head"],
    ["expression-poses", "expression-poses", "Expression Poses", "Sculpt expressions, apply scans, preview a game LOD"],
    ["skin-weights", "skin-weights", "Skin Weights", "Paint how the skin follows each joint"],
    ["joints-matching", "joints-matching", "Joints Matching", "Fit the joints to a reshaped face"]]],
  ["Body and hair", [
    ["body-shape", "body-shape", "Body Shape", "Reshape the body; the limb joints and LODs follow"],
    ["pose-editor", "pose-editor", "Pose Editor", "Fix how shoulders, elbows and knees bend"],
    ["groom-exporter", "groom-exporter", "Groom Exporter", "Export hair as Alembic grooms"]]],
  ["Send it back", [["export-to-unreal", "export-to-unreal", "Export to Unreal", "DNA, FBX and face animation curves"]]],
];
// what search engines show under each page's title: what the page helps to do, in the words people search with
const DESCRIPTION = {
  "getting-started": "Install the free MetaHuman for Blender add-on, check what you need first, and find where each of its tools sits in Blender.",
  "character-assembler": "Bring a MetaHuman into Blender from its DNA files, with meshes, materials and a live face and body rig, then fit your own clothes to its body.",
  "face-rig": "Animate a MetaHuman's face in Blender with the face board or the raw control curves that Unreal reads, then bake it for playback and rendering.",
  "neutral-pose": "Reshape a MetaHuman's face at rest in Blender, or wrap it onto any scan or sculpt, and its expressions follow. Measure the fit, transfer a painted texture.",
  "expression-poses": "Change how each expression moves a MetaHuman's face in Blender: sculpt it, take its shape from another mesh, see what the game LOD keeps.",
  "skin-weights": "Paint how each face joint moves a MetaHuman's skin in Blender, and save the weights in a working copy of its DNA.",
  "joints-matching": "Fit a MetaHuman's face joints to a reshaped face in Blender, and copy joint motion from one expression to another.",
  "body-shape": "Resculpt a MetaHuman's body in Blender, thicker, thinner or with longer limbs: its DNA gets the new shape, and the limb joints and lower LODs follow.",
  "pose-editor": "Edit the RBF corrective poses that keep a MetaHuman's shoulders, elbows, knees and neck in shape when they bend, in Blender.",
  "groom-exporter": "Export hair made with Blender's Curves to Alembic files that Unreal Engine imports as MetaHuman grooms, guides included.",
  "export-to-unreal": "Send a MetaHuman from Blender back to Unreal Engine 5: its DNA files, an FBX, the face animation curves and a script that loads them.",
};
const PAGES = GROUPS.flatMap(([, p]) => p);
for (const [, slug] of PAGES) if (!DESCRIPTION[slug]) throw new Error(`no description for ${slug}`);
const SLUG = Object.fromEntries(PAGES.map(([file, slug]) => [file, slug]));

// GitHub's heading anchors, so links written for GitHub keep working here
const slugger = () => {
  const seen = new Map();
  return (text) => {
    const s = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
    const n = seen.get(s) ?? 0;
    seen.set(s, n + 1);
    return n ? `${s}-${n}` : s;
  };
};

function size(file) {
  const b = fs.readFileSync(file);
  if (b.toString("latin1", 0, 3) === "GIF") return [b.readUInt16LE(6), b.readUInt16LE(8)];
  for (let i = 2; b[0] === 0xff && i < b.length;) {
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

const PICTURES = new Set();                               // the guide's pictures that its pages show: only these are published

function render(docs, [file, slug, title]) {
  const md = new MarkdownIt({ html: true });
  const id = slugger();
  const toc = [];
  // the guide comes from another repository: of its HTML, only these tags get through
  md.renderer.rules.html_inline = md.renderer.rules.html_block = (t, i) => (/^<\/?(kbd|br|sub|sup)>$/.test(t[i].content.trim()) ? t[i].content : esc(t[i].content));
  md.renderer.rules.heading_open = (t, i) => {
    const text = t[i + 1].children.filter((c) => c.type === "text" || c.type === "code_inline").map((c) => c.content).join("");
    const a = id(text), tag = t[i].tag;
    if (tag === "h2" || tag === "h3") toc.push({ level: +tag[1], id: a, text });
    return `<${tag} id="${a}">`;
  };
  md.renderer.rules.heading_close = (t, i) => {
    const last = toc.at(-1);
    return t[i].tag === "h1" ? "</h1>\n" : `${last ? ` <a class="anchor" href="#${last.id}" aria-label="Link to this section">#</a>` : ""}</${t[i].tag}>\n`;
  };
  md.renderer.rules.image = (t, i) => {
    const src = t[i].attrGet("src");
    if (!/^images\/(?:[\w-]+\/)*[\w-]+\.\w+$/.test(src)) throw new Error(`${file}.md: unexpected picture ${src}`);
    const alt = esc(t[i].content), f = path.join(docs, src);
    const wh = size(f), large = src.replace(/\.gif$/, "_large.webp");
    const full = fs.existsSync(path.join(docs, large)) ? large : src;
    PICTURES.add(src).add(full);
    const to = (s) => "../../img/guide/" + s.replace(/^images\//, "");
    return `<a class="zoom" href="${to(full)}"><img src="${to(src)}" alt="${alt}" loading="lazy"${wh ? ` width="${wh[0]}" height="${wh[1]}"` : ""}></a>`;
  };
  md.renderer.rules.link_open = (t, i, o, e, self) => {
    const m = t[i].attrGet("href").match(/^([\w-]+)\.md(#.*)?$/);
    if (m) {
      if (!SLUG[m[1]]) throw new Error(`${file}.md links to ${m[0]}, which the site doesn't have`);
      t[i].attrSet("href", `../${SLUG[m[1]]}/${m[2] ?? ""}`);
    }
    return self.renderToken(t, i, o);
  };
  md.renderer.rules.table_open = () => '<div class="table"><table>';
  md.renderer.rules.table_close = () => "</table></div>";
  // a column's alignment becomes a class, as the pages carry no inline style
  md.renderer.rules.th_open = md.renderer.rules.td_open = (t, i, o, e, self) => {
    const style = t[i].attrGet("style");
    if (style) {
      const m = style.match(/^text-align:(left|center|right)$/);
      if (!m) throw new Error(`${file}.md: unexpected table style ${style}`);
      t[i].attrs = t[i].attrs.filter(([k]) => k !== "style");
      t[i].attrJoin("class", `align-${m[1]}`);
    }
    return self.renderToken(t, i, o);
  };

  let text = fs.readFileSync(path.join(docs, `${file}.md`), "utf8").replace(/\r\n/g, "\n");
  text = text.replace(/^\*Part of the \[[\s\S]*?\*\n/m, "");          // the site has its own navigation
  let html = md.render(text);

  // every entry of "If something doesn't work" gets an address, for the list on the documentation page
  const fixes = [];
  const at = html.indexOf('<h2 id="if-something-doesnt-work"');
  if (at >= 0) {
    const end = html.indexOf("<h2", at + 4), stop = end < 0 ? html.length : end;
    const part = html.slice(at, stop).replace(/<li>(\s*(?:<p>)?)<strong>([\s\S]*?)<\/strong>/g, (_, p, s) => {
      const a = "fix-" + id(strip(s)).slice(0, 60);
      fixes.push({ id: a, text: strip(s).replace(/[.:]$/, "") });
      return `<li id="${a}">${p}<strong>${s}</strong>`;
    });
    html = html.slice(0, at) + part + html.slice(stop);
  }

  const index = html.split(/(?=<h[23] id=)/).map((part) => {
    const h = part.match(/^<h[23] id="([^"]+)">([\s\S]*?)<\/h[23]>/);
    return { p: title, s: h ? strip(h[2]).replace(/ #$/, "") : title, u: `${slug}/${h ? "#" + h[1] : ""}`, t: strip(part.replace(/^<h[1-3][\s\S]*?<\/h[1-3]>/, "")) };
  }).filter((x) => x.t);
  return { html, toc, fixes, index };
}

// ---------------------------------------------------------------- pages
const fill = (t, v) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => {
  if (!(k in v)) throw new Error(`no value for {{${k}}}`);
  return v[k];
});

// path: where the page is published, under SITE; null for a page that must not be indexed
function page(name, vars) {
  const all = { ...common, ...vars };
  all.canonical = all.path == null ? '<meta name="robots" content="noindex">'
    : `<meta property="og:url" content="${SITE}${all.path}">\n<link rel="canonical" href="${SITE}${all.path}">`;
  const v = { ...all, head: fill(read("partials/head.html"), all), header: fill(read("partials/header.html"), all), footer: fill(read("partials/footer.html"), all) };
  return fill(read(name), v);
}
function out(file, text) {
  const f = path.join(DIST, file);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
}

const rel = await release();
const docs = upstream(rel.tag);
const common = {
  site: SITE,
  version: rel.version, tag: rel.tag, date: rel.date, notes: rel.notes, repo: `https://github.com/${REPO}`,
  win: rel.win.url, winsize: rel.win.size, mac: rel.mac.url, macsize: rel.mac.size, zip: rel.zip.url, zipsize: rel.zip.size,
};

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(SRC, "assets"), path.join(DIST, "assets"), { recursive: true });
fs.cpSync(path.join(SRC, "img"), path.join(DIST, "img"), { recursive: true });
const font = path.join(ROOT, "node_modules", "@fontsource-variable", "mona-sans");
fs.copyFileSync(path.join(font, "files", "mona-sans-latin-wdth-normal.woff2"), path.join(DIST, "assets", "mona-sans.woff2"));
fs.copyFileSync(path.join(font, "LICENSE"), path.join(DIST, "assets", "mona-sans-LICENSE.txt"));

const road = JSON.parse(read("roadmap.json"));
if (road.checked !== rel.version) {
  const text = `the landing page and roadmap.json were checked against ${road.checked}, the release is ${rel.version}`;
  if (process.env.STRICT) throw new Error(text);
  console.log(`::warning::${text}`);
}
const item = (x) => `<li><strong>${x.url ? `<a href="${x.url}">${esc(x.name)}</a>` : esc(x.name)}</strong> ${esc(x.what)}</li>`;
const lane = (xs) => xs.length ? xs.map(item).join("\n") : `<li class="none">Nothing for now.</li>`;
out("index.html", page("index.html", {
  path: "", root: "./", docs: "docs/", title: "MetaHuman for Blender (unofficial): free, open source MetaHuman add-on",
  description: "A free, open source Blender add-on. Assemble a MetaHuman from its DNA, sculpt its expressions, fix how its body bends, and export it to Unreal Engine 5. Independent project, GPL-3.0.",
  checked: road.checked, doing: lane(road.doing), planned: lane(road.planned), ideas: lane(road.ideas),
}));

const rendered = PAGES.map((p) => ({ p, ...render(docs, p) }));
// the guide's pages by group, as the documentation home lists them
const tools = (base) => GROUPS.map(([g, ps]) => `<div><h3>${g}</h3><ul>${ps.map(([, s, t, w]) => `<li><a href="${base}${s}/">${t}</a><span>${w}</span></li>`).join("")}</ul></div>`).join("\n");
const nav = (current, base, toc = "") => GROUPS.map(([g, ps]) => `<li><span>${g}</span><ul>${ps.map(([, s, t]) =>
  `<li><a href="${base}${s}/"${s === current ? ' aria-current="page"' : ""}>${t}</a>${s === current ? toc : ""}</li>`).join("")}</ul></li>`).join("\n");

rendered.forEach(({ p: [file, slug, title, what], html, toc }, i) => {
  const step = (j, word) => PAGES[j] ? `<a href="../${PAGES[j][1]}/"><span>${word}</span>${PAGES[j][2]}</a>` : "<span></span>";
  out(`docs/${slug}/index.html`, page("doc.html", {
    path: `docs/${slug}/`, root: "../../", docs: "../", title: `${title}: MetaHuman for Blender documentation`, description: DESCRIPTION[slug],
    content: html,
    nav: nav(slug, "../", `<ul class="toc">${toc.filter((t) => t.level === 2).map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ul>`),
    source: `https://github.com/${REPO}/blob/${rel.tag}/docs/${file}.md`, prev: step(i - 1, "Previous"), following: step(i + 1, "Next"),
  }));
});
out("docs/index.html", page("docs.html", {
  path: "docs/", root: "../", docs: "./", title: "Documentation: MetaHuman for Blender", description: `Guide for MetaHuman for Blender ${rel.version}: install it, assemble a MetaHuman, edit its face and body, and export it to Unreal Engine 5.`,
  tools: tools(""),
  fixes: rendered.filter((r) => r.fixes.length).map(({ p, fixes }) => `<details><summary>${p[2]} <span>${fixes.length}</span></summary><ul>${fixes.map((f) =>
    `<li><a href="${p[1]}/#${f.id}">${esc(f.text)}</a></li>`).join("")}</ul></details>`).join("\n"),
}));
out("docs/search.json", JSON.stringify(rendered.flatMap((r) => r.index)));
for (const p of PICTURES) {
  const to = path.join(DIST, "img", "guide", p.replace(/^images\//, ""));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(docs, p), to);
}

// for an address that has no page; its links start from the host, as it answers at any depth
out("404.html", page("404.html", {
  path: null, root: BASE, docs: `${BASE}docs/`, title: "Page not found: MetaHuman for Blender",
  description: "This address has no page. The landing page, the documentation and the download of MetaHuman for Blender are one click away.",
  tools: tools(`${BASE}docs/`),
}));

// what search engines may read, and every page they should know
const listed = ["", "docs/", ...PAGES.map(([, s]) => `docs/${s}/`)];
out("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listed.map((p) => `  <url><loc>${esc(SITE + p)}</loc></url>`).join("\n")}
</urlset>
`);
// read only at the root of a host: on a site in a folder (GitHub Pages) it changes nothing
out("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
if (BUILD) {
  const files = fs.readdirSync(DIST, { recursive: true }).map((f) => f.replace(/\\/g, "/")).filter((f) => fs.statSync(path.join(DIST, f)).isFile()).sort();
  out("build.json", JSON.stringify({ build: BUILD, files: Object.fromEntries(files.map((f) => [f, createHash("sha256").update(fs.readFileSync(path.join(DIST, f))).digest("hex")])) }, null, 1));
}
console.log(`dist/: release ${rel.version}, ${PAGES.length} guide pages, ${rendered.reduce((n, r) => n + r.fixes.length, 0)} fixes`);
