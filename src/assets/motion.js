// Brings three of the illustrations to life: the wire head talks, the bust turns a little and her hair
// sways, the jacket breathes with the torso under it.
//   <img data-motion="mouth | hair | cloth" ...>
// The picture is drawn on a canvas through a small WebGL shader that moves its pixels; nothing is
// pre-rendered. Without WebGL, or with reduced motion asked for, the picture stays as it is.
// Runs before home.js (both deferred, in order), so the canvas takes over the picture's data-tilt.

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const probe = document.createElement("canvas");
const gl0 = !still && (probe.getContext("webgl", { premultipliedAlpha: true }) || probe.getContext("experimental-webgl"));
const pictures = gl0 ? [...document.querySelectorAll("img[data-motion]")] : [];

const VERT = `attribute vec2 p; varying vec2 uv;
void main() { uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;

// uv runs from the top left; every mode works out where each pixel comes from (src) and samples there
const FRAG = `precision mediump float;
uniform sampler2D img, mask; uniform float mode, t, aspect, a, b; varying vec2 uv;
vec2 turn(vec2 p, vec2 c, float r) {
  p -= c; p.x *= aspect; p = mat2(cos(r), sin(r), -sin(r), cos(r)) * p; p.x /= aspect; return p + c;
}
float band(float x, float a0, float a1, float b0, float b1) { return smoothstep(a0, a1, x) * (1. - smoothstep(b0, b1, x)); }
void main() {
  vec2 src = uv;
  if (mode < .5) {
    // the wire head: the clay chin drops open (a), the upper lip lifts a hair, the brow lumps rise (b)
    float across = band(uv.x, .07, .14, .38, .46);
    float chin = band(uv.y, .468, .496, .62, .70);
    float lip = band(uv.y, .40, .44, .465, .485);
    float brow = band(uv.x, .16, .24, .55, .64) * band(uv.y, .12, .16, .22, .27);
    src.y -= across * (a * (.016 * chin - .0035 * lip)) - brow * b * .007;
  } else if (mode < 1.5) {
    // the bust: the head turns a little on the neck, the hair swings from the crown down
    float head = 1. - smoothstep(.50, .80, uv.y);
    src = turn(src, vec2(.40, .76), -(.022 * sin(t * .55) + .006 * sin(t * 1.4 + 1.)) * head);
    float hair = texture2D(mask, uv).r * smoothstep(.18, .95, uv.y);
    src.x -= hair * (.013 * sin(t * 1.2 - uv.y * 5.) + .004 * sin(t * 2.3 - uv.y * 11.));
    src.y -= hair * .004 * sin(t * 1.2 - uv.y * 5. + 1.2);
  } else {
    // the jacket: the torso breathes (a), the linen swings, the open front most of all
    src -= (uv - vec2(.48, .98)) * .014 * a * (1. - smoothstep(.55, .98, uv.y));
    float cloth = texture2D(mask, uv).r * smoothstep(.28, 1., uv.y);
    float front = 1. - smoothstep(.24, .36, uv.x);
    src.x -= cloth * (.0045 + .011 * front) * sin(t * 1.4 - uv.y * 4.);
  }
  if (src.x < 0. || src.y < 0. || src.x > 1. || src.y > 1.) { gl_FragColor = vec4(0.); return; }
  gl_FragColor = texture2D(img, src);
}`;

// which pixels may swing: the dark green hair, or the linen (warmer than the clay under it)
const masks = {
  hair: (r, g, b) => (r + g + b) / 3 < 70,
  cloth: (r, g, b) => r - g > 4 && (r + g + b) / 3 > 115,
};

function shader(gl, type, text) {
  const s = gl.createShader(type);
  gl.shaderSource(s, text);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function texture(gl, unit, source) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
                        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return tex;
}

// a soft mask, small: it only says roughly where the hair or the cloth is
function maskOf(image, test) {
  const w = image.naturalWidth, h = image.naturalHeight;
  const full = document.createElement("canvas");
  full.width = w; full.height = h;
  const g = full.getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const px = g.getImageData(0, 0, w, h), d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const on = d[i + 3] > 128 && test(d[i], d[i + 1], d[i + 2]) ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = on; d[i + 3] = 255;
  }
  g.putImageData(px, 0, 0);
  const small = document.createElement("canvas");
  small.width = Math.ceil(w / 10); small.height = Math.ceil(h / 10);
  const s = small.getContext("2d");
  s.filter = "blur(2px)";
  s.drawImage(full, 0, 0, small.width, small.height);
  return small;
}

// the wire head's voice: syllables in phrases, with pauses between
function talk(t) {
  const phrase = Math.max(0, Math.min(1, (Math.sin(t * .8) + .5 * Math.sin(t * .31 + 1) + .15) / .5));
  const syllable = Math.pow(Math.max(0, Math.sin(t * 8.5)), .7) * (.6 + .4 * Math.sin(t * 3.1));
  return [phrase * syllable, phrase * (.5 + .5 * Math.sin(t * 1.7))];
}

function animate(img) {
  const mode = img.dataset.motion;
  const canvas = document.createElement("canvas");
  canvas.width = +img.getAttribute("width");
  canvas.height = +img.getAttribute("height");
  canvas.className = img.className;
  if ("tilt" in img.dataset) canvas.dataset.tilt = "";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", img.alt);
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true });
  if (!gl) return;
  img.replaceWith(canvas);

  let program, start = performance.now(), running = false, seen = false, ready = false;
  const frame = (now) => {
    if (!running) return;
    const t = (now - start) / 1000;
    const [a, b] = mode === "mouth" ? talk(t) : [Math.sin(t * 1.1), 0];
    gl.uniform1f(gl.getUniformLocation(program, "t"), t);
    gl.uniform1f(gl.getUniformLocation(program, "a"), a);
    gl.uniform1f(gl.getUniformLocation(program, "b"), b);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame(frame);
  };
  const play = (on) => {
    if (on === running || !ready) return;
    running = on;
    if (on) requestAnimationFrame(frame);
  };

  const source = new Image();
  source.decoding = "async";
  source.onload = () => {
    program = gl.createProgram();
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    texture(gl, 0, source);
    texture(gl, 1, masks[mode] ? maskOf(source, masks[mode]) : source);
    gl.uniform1i(gl.getUniformLocation(program, "img"), 0);
    gl.uniform1i(gl.getUniformLocation(program, "mask"), 1);
    gl.uniform1f(gl.getUniformLocation(program, "mode"), { mouth: 0, hair: 1, cloth: 2 }[mode]);
    gl.uniform1f(gl.getUniformLocation(program, "aspect"), canvas.width / canvas.height);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    ready = true;
    play(seen);
  };

  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (seen && !source.src) source.src = img.currentSrc || img.src;
    play(seen);
  }, { rootMargin: "300px 0px" }).observe(canvas);
}

for (const img of pictures) {
  try { animate(img); } catch (err) { console.warn("motion:", err); }
}
