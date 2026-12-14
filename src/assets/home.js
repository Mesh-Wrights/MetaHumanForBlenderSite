import { viewer } from "./viewer.js";
viewer();

document.documentElement.classList.add("live");            // the styles that need this script
if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });     // they change the height above
const still = matchMedia("(prefers-reduced-motion: reduce)");
still.addEventListener("change", () => location.reload());
const narrow = matchMedia("(max-width: 900px)");
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => t * t * (3 - 2 * t);
const half = narrow.matches;       // small screens decode the frames at half size, to spare memory

async function frame(src, w, h) {
  const r = await fetch(src);
  if (!r.ok) throw new Error(`${src}: ${r.status}`);
  const b = await r.blob();
  return half ? createImageBitmap(b, { resizeWidth: w >> 1, resizeHeight: h >> 1, resizeQuality: "high" }) : createImageBitmap(b);
}
// the canvas takes the place of the picture that stands there without this script
function reveal(canvas) {
  if (!canvas.hidden) return;
  canvas.hidden = false;
  canvas.parentElement.querySelector("img").hidden = true;
}
// frames of a section: loaded when it comes near, let go when it is far away
function reel(canvas, w, h, draw) {
  const frames = new Map(), wanted = new Set();
  let on = false;
  const load = (name) => {
    wanted.add(name);
    if (!on || frames.has(name)) return;
    frames.set(name, null);
    frame(`img/${name}.webp`, w, h).then((f) => {
      if (!on) return f.close();
      frames.set(name, f);
      draw();
    }, () => frames.delete(name));
  };
  new IntersectionObserver((e) => {
    on = e.at(-1).isIntersecting;
    if (on) return wanted.forEach(load);
    for (const f of frames.values()) f?.close();
    frames.clear();
  }, { rootMargin: "1200px" }).observe(canvas.parentElement);
  return { load, get: (name) => frames.get(name) };
}
const pad = (i) => String(i).padStart(2, "0");

// a slider shows its value, and fills from zero to it
function paint(i) {
  const at = (v) => (v - i.min) / (i.max - i.min), v = at(+i.value), zero = at(0);
  i.style.setProperty("--from", `${Math.min(v, zero) * 100}%`);
  i.style.setProperty("--to", `${Math.max(v, zero) * 100}%`);
  i.parentElement.querySelector("output").value = (+i.value).toFixed(2).replace("-", "\u2212");
}
for (const i of document.querySelectorAll(".slide input")) { paint(i); i.addEventListener("input", () => paint(i)); }

// ---------------------------------------------------------------- the face
// Frames posed by the add-on's face rig. Brows and eyes move in the upper crop, mouth and jaw in the
// lower one; between two frames, the two are mixed.
async function face() {
  const canvas = document.getElementById("face"), g = canvas.getContext("2d"), board = document.getElementById("board");
  const U = { x: 440, y: 300, w: 560, h: 310, rows: 5, cols: 9 }, L = { x: 440, y: 531, w: 560, h: 429, rows: 9, cols: 6 };
  const frames = new Map();
  const pose = { brow: 2, look: 4, mouth: 6, jaw: 0, blink: 0 }, goal = { ...pose };
  const layer = (o) => Object.assign(document.createElement("canvas"), { width: o.w, height: o.h }).getContext("2d");
  const a = layer(U), b = layer(U), mix = layer(U), c = layer(L), d = layer(L);
  let base = null, waiting = false;

  const put = (ctx, o, key, alpha) => {
    const f = frames.get(key);
    if (!f) return false;
    ctx.globalAlpha = alpha;
    ctx.drawImage(f, 0, 0, o.w, o.h);
    ctx.globalAlpha = 1;
    return true;
  };
  // one row of frames, mixed along its columns
  function row(ctx, o, name, r, col) {
    ctx.clearRect(0, 0, o.w, o.h);
    const i = Math.min(o.cols - 1, Math.floor(col)), t = col - i;
    if (!put(ctx, o, `${name}_${r}_${i}`, 1)) put(ctx, o, name === "u" ? "u_2_4" : "l_4_0", 1);
    if (t > .01) put(ctx, o, `${name}_${r}_${i + 1}`, t);
  }
  const fade = (ctx, from, to) => {
    const s = ctx.createLinearGradient(0, from, 0, to);
    s.addColorStop(0, "#000");
    s.addColorStop(1, "transparent");
    return s;
  };
  const over = (to, from, t) => { to.globalAlpha = t; to.drawImage(from.canvas, 0, 0); to.globalAlpha = 1; };
  function draw() {
    waiting = false;
    if (!base) return;
    g.clearRect(0, 0, 1400, 1500);
    g.drawImage(base, 0, 0, 1400, 1500);
    if (frames.has("l_4_0")) lower();
    if (frames.has("u_2_4")) upper();
    reveal(canvas);
  }
  function lower() {
    const m = Math.min(L.rows - 1, Math.floor(pose.mouth)), tm = pose.mouth - m;
    row(c, L, "l", m, pose.jaw);
    if (tm > .01) { row(d, L, "l", m + 1, pose.jaw); over(c, d, tm); }
    c.globalCompositeOperation = "destination-in";         // and fades into the neck at the bottom
    c.fillStyle = fade(c, L.h - 30, L.h);
    c.fillRect(0, 0, L.w, L.h);
    c.globalCompositeOperation = "source-over";
    g.clearRect(L.x, L.y, L.w, L.h - 30);
    g.drawImage(c.canvas, L.x, L.y);
  }
  function upper() {
    const r = Math.min(U.rows - 1, Math.floor(pose.brow)), tr = pose.brow - r;
    const look = Math.round(pose.look);                    // whole steps: a mix would show two irises
    row(a, U, "u", r, look);
    if (tr > .01) { row(b, U, "u", r + 1, look); over(a, b, tr); }
    if (pose.blink > .25) put(a, U, `u_${Math.round(pose.brow)}_${pose.blink > .75 ? 10 : 9}`, 1);
    // the upper crop fades into the lower one across the nose
    mix.globalCompositeOperation = "copy";
    mix.drawImage(a.canvas, 0, 0);
    mix.globalCompositeOperation = "destination-in";
    mix.fillStyle = fade(mix, 236, 306);
    mix.fillRect(0, 0, U.w, U.h);
    g.drawImage(mix.canvas, U.x, U.y);
  }
  const later = () => { if (!waiting) { waiting = true; requestAnimationFrame(draw); } };

  let seen = true, running = false, last = 0;
  function tick(now) {
    const k = 1 - Math.exp(-Math.min(50, now - last) / 90);
    last = now;
    let moved = false;
    for (const n of ["brow", "look", "mouth", "jaw"]) {
      if (pose[n] === goal[n]) continue;
      pose[n] = Math.abs(goal[n] - pose[n]) > .004 ? pose[n] + (goal[n] - pose[n]) * k : goal[n];
      moved = true;
    }
    if (moved) later();
    running = moved && seen;
    if (running) requestAnimationFrame(tick);
  }
  const go = () => { if (!running && seen) { running = true; last = performance.now(); requestAnimationFrame(tick); } };
  new IntersectionObserver((e) => { seen = e.at(-1).isIntersecting; go(); }).observe(canvas.parentElement);

  const MAP = { brow: (v) => v * 2 + 2, look: (v) => v * 4 + 4, mouth: (v) => v * 4 + 4, jaw: (v) => v * 5 };     // slider to frame
  let blinked = 0;
  function blink() {                                       // only while something moves the face
    if (still.matches || performance.now() - blinked < 3200) return;
    blinked = performance.now();
    for (const [t, v] of [[0, .5], [55, 1], [120, .5], [175, 0]]) setTimeout(() => { pose.blink = v; later(); }, t);
  }
  const set = (n, v) => {
    blink();
    goal[n] = MAP[n](v);
    if (still.matches) { pose[n] = goal[n]; later(); } else go();
  };
  const knob = (n, v) => { const i = board.elements[n]; i.value = v; paint(i); set(n, +i.value); };
  board.addEventListener("input", (e) => set(e.target.name, +e.target.value));
  board.addEventListener("submit", (e) => e.preventDefault());
  // the face moves only from its sliders: over one, it follows the pointer; a click or a drag keeps the
  // value, and leaving gives back the one that was kept
  for (const i of board.querySelectorAll("input")) {
    let kept = i.value, follow = false;
    const keep = () => { kept = i.value; follow = false; };
    i.addEventListener("pointerenter", (e) => { follow = e.pointerType === "mouse" && !e.buttons && !still.matches; });
    i.addEventListener("pointermove", (e) => {
      if (!follow) return;
      const r = i.getBoundingClientRect();
      knob(i.name, +i.min + clamp((e.clientX - r.left - 18) / (r.width - 36)) * (i.max - i.min));
    });
    i.addEventListener("pointerdown", keep);
    i.addEventListener("input", keep);
    i.addEventListener("pointerleave", () => { if (follow) knob(i.name, kept); follow = false; });
  }

  const picture = canvas.parentElement.querySelector("img");
  await picture.decode();
  base = picture;
  later();
  const names = [];                                        // the frames nearest to rest come first
  for (let r = 0; r < 5; r++) for (let x = 0; x < 11; x++) names.push([`u_${r}_${x}`, Math.abs(r - 2) * 2 + (x > 8 ? 1 : Math.abs(x - 4))]);
  for (let r = 0; r < 9; r++) for (let x = 0; x < 6; x++) names.push([`l_${r}_${x}`, Math.abs(r - 4) + x * 1.5]);
  const queue = names.sort((p, q) => p[1] - q[1]).map((n) => n[0]);
  const worker = async () => {
    for (let k; (k = queue.shift());) {
      const o = k[0] === "u" ? U : L;
      for (let n = 0; n < 2 && !frames.has(k); n++) {
        try { frames.set(k, await frame(`img/hero/${k}.webp`, o.w, o.h)); later(); } catch { /* once more, then the frame at rest stands in */ }
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  later();
}
face().catch(() => {});                                     // without its frames, the picture stays

// ---------------------------------------------------------------- the shoulder
{
  const canvas = document.getElementById("arm"), g = canvas.getContext("2d"), form = document.getElementById("armform");
  const name = (i) => `arm/${form.elements.on.checked ? "on" : "off"}_${pad(i)}`;
  const draw = () => {
    const f = frames.get(name(Math.round(form.elements.raise.value * 19)));
    if (!f) return;
    g.clearRect(0, 0, 900, 760);
    g.drawImage(f, 0, 0, 900, 760);
    reveal(canvas);
  };
  const frames = reel(canvas, 900, 760, draw);
  const fetchAll = () => { for (let i = 19; i >= 0; i--) frames.load(name(i)); };
  form.addEventListener("input", () => { fetchAll(); draw(); });
  form.addEventListener("submit", (e) => e.preventDefault());
  fetchAll();
}

// ---------------------------------------------------------------- what moves with the scroll
const turn = { canvas: document.getElementById("turn"), at: "" };
turn.frames = reel(turn.canvas, 720, 800, () => ask());
for (let i = still.matches ? 13 : 0; i < (still.matches ? 14 : 18); i++) turn.frames.load(`turn/${pad(i)}`);
const planes = Object.fromEntries([...document.querySelectorAll(".plane")].map((e) => [e.dataset.plane, e]));
const bench = document.getElementById("bench"), note = document.querySelector(".bench-note"), title = document.getElementById("bench-title");
const top = document.querySelector(".top");
const drift = [...document.querySelectorAll("[data-drift]")], tilt = [...document.querySelectorAll("[data-tilt]")];
let asked = false;

function scrolled() {
  asked = false;
  const vh = innerHeight;
  // how far an element's block has travelled through the window: 0 when it enters below, 1 when it has left above
  const travel = (e) => { const r = e.parentElement.getBoundingClientRect(); return clamp((vh - r.top) / (vh + r.height)); };

  const step = Math.round(clamp((travel(turn.canvas) - .18) / .6) * 35);         // up to the smile, and back
  const name = `turn/${pad(still.matches ? 13 : Math.min(step, 35 - step))}`, f = turn.frames.get(name);
  if (f && name !== turn.at) {
    turn.at = name;
    const g = turn.canvas.getContext("2d");
    g.clearRect(0, 0, 720, 800);
    g.drawImage(f, 0, 0, 720, 800);
    reveal(turn.canvas);
  }
  if (still.matches) return;

  for (const e of drift) {
    const r = e.parentElement.getBoundingClientRect();
    if (narrow.matches) e.style.transform = "";
    else if (r.bottom > -200 && r.top < vh + 200) e.style.transform = `translate3d(0, ${(Math.min(0, r.top) * -e.dataset.drift).toFixed(1)}px, 0)`;
  }
  for (const e of tilt) {
    const t = travel(e) - .5;
    if (Math.abs(t) < .5) e.style.transform = `perspective(1400px) translate3d(0, ${(t * -90).toFixed(1)}px, 0) rotateY(${(t * 22).toFixed(2)}deg)`;
  }

  const r = bench.getBoundingClientRect();
  if (r.bottom < -50 || r.top > vh + 50) return;
  if (narrow.matches) {                                     // no camera move: the near things only slide apart
    const t = clamp((vh - r.top) / (vh + r.height)) - .5;
    for (const e of Object.values(planes)) e.style.transform = "";
    planes.maquette.style.transform = `translate3d(${(t * -34).toFixed(1)}px, 0, 0)`;
    planes.jar.style.transform = `translate3d(${(t * 34).toFixed(1)}px, 0, 0)`;
    title.style.opacity = title.style.visibility = note.style.opacity = "";
    return;
  }
  const p = clamp(-r.top / (r.height - vh)), k = ease(clamp(p / .72));
  const fw = Math.max(innerWidth, vh * 16 / 9), fh = fw * 9 / 16;
  const full = Math.min(innerWidth * .94 / (fw * .41985), (vh - top.offsetHeight) * .93 / (fh * .43856));   // the screen fills what the header leaves
  const z = 1 + (full - 1) * k, down = (top.offsetHeight / 2 + .0075 * fh) * k;
  // each plane grows around the middle of the monitor's screen, the nearer the faster; cx, cy: its middle in the frame
  const move = (e, cx, cy, s) => {
    const x = (cx - .5) * fw * (s - 1), y = (cy - .4925) * fh * (s - 1) + down;
    e.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
  };
  move(planes.wall, .5, .5, 1 + (z - 1) * .45);
  move(planes.table, .5, .8868, 1 + (z - 1) * 1.15);
  move(planes.monitor, .5, .5425, z);
  move(planes.maquette, .1963, .6841, 1 + (z - 1) * 1.75);
  move(planes.jar, .8147, .6989, 1 + (z - 1) * 1.6);
  title.style.opacity = clamp(1 - p / .22).toFixed(3);
  title.style.visibility = p > .23 ? "hidden" : "";
  note.style.opacity = clamp((p - .5) / .12).toFixed(3);
}
function ask() { if (!asked) { asked = true; requestAnimationFrame(scrolled); } }
addEventListener("scroll", ask, { passive: true });
addEventListener("resize", ask);
ask();
