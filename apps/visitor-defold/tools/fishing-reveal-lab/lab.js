"use strict";

const concepts = [
  { id: "moon", name: "Moonwake", color: "#625caa", reveal: 1.9, bigReveal: 2.2,
    summary: "An eclipse, silver tides, and a constellation finale.", caption: "Moonlit catch" },
  { id: "curtain", name: "Lily Curtain", color: "#678647", reveal: 1.3, bigReveal: 1.72,
    summary: "Flowering pads open into a petal fan.", caption: "From under the lilies" },
  { id: "stamp", name: "Pond Postcard", color: "#b65f4e", reveal: 1.4, bigReveal: 1.83,
    summary: "A midair freeze-frame and a postmark slam.", caption: "Wish you were here" },
  { id: "bubble", name: "Bubble Boop", color: "#c46d9a", reveal: 1.5, bigReveal: 1.86,
    summary: "Iridescent lift, a held breath, then a double pop.", caption: "Freshly popped" },
];

const catches = { puffer: "Puffer", blobfish: "Blobfish", "starry-goldfish": "Starry Goldfish" };
const get = id => document.getElementById(id);
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const width = canvas.width;
const height = canvas.height;
const surface = 405;
const lily = { x: 602, y: 411 };
const landingX = 482;
const result = get("result");
const timeline = get("timeline");
const reel = get("reel");
const motion = get("motion");
const spectacle = get("spectacle");
const catchSelect = get("catch");
const viewSelect = get("view");
const pullSelect = get("pull");
const pulls = {
  comet: { duration: 1.45, note: "Load the rod, then skim across the surface in a gold streak." },
  deep: { duration: 2.15, note: "The float goes under. A shadow turns below the line and rises behind a trail of bubbles." },
  orbit: { duration: 1.9, note: "The fish makes a tight turn around a lily pad. The line flicks free and the pad rocks back." },
};

const art = {};
for (const name of ["scene", "angler-cat", ...Object.keys(catches).map(id => "catch-" + id)]) {
  const img = new Image();
  art[name] = img;
  img.addEventListener("load", () => draw());
  img.src = "../../assets/pond/" + name + ".png";
}

let concept = concepts.find(option => option.id === "moon");
let elapsed = 0;
let playback = "paused";
let lastFrame = 0;
let frameId = 0;
let announced = false;
let activePointer = null;

const lerpPoint = (a, b, n) => ({ x: lerp(a.x, b.x, n), y: lerp(a.y, b.y, n) });
const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => 1 - (1 - clamp(n)) ** 3;
const smooth = n => {
  const u = clamp(n);
  return u * u * (3 - 2 * u);
};
const lerp = (a, b, n) => a + (b - a) * n;
const bigEffects = () => spectacle.checked && !motion.checked;
const revealLength = () => motion.checked ? .35 : (bigEffects() ? concept.bigReveal : concept.reveal);
const pullLength = () => motion.checked ? 1.45 : pulls[pullSelect.value].duration;
const duration = () => pullLength() + revealLength();

function oval(x, y, rx, ry, color, stroke = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (stroke) {
    ctx.lineWidth = stroke;
    ctx.strokeStyle = color;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function sprite(img, x, y, w, maxHeight, angle = 0, squash = 1) {
  if (!img.naturalWidth) return;
  const scale = Math.min(w / img.naturalWidth, maxHeight / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(squash, 1 / squash);
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function glow(x, y, radius, center) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, center);
  light.addColorStop(1, "transparent");
  oval(x, y, radius, radius, light);
}

function star(x, y, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * .18, y - size * .18);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size * .18, y + size * .18);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size * .18, y + size * .18);
  ctx.lineTo(x - size, y);
  ctx.lineTo(x - size * .18, y - size * .18);
  ctx.closePath();
  ctx.fill();
}

function rings(x, y, t, color, radius = 88) {
  if (motion.checked) return;
  for (let i = 0; i < 3; i++) {
    const u = clamp(t - i * .17);
    if (u === 0 || u === 1) continue;
    ctx.globalAlpha = (1 - u) * .9;
    oval(x, y, 8 + u * radius, 3 + u * radius * .24, color, 3 - u * 2);
  }
  ctx.globalAlpha = 1;
}

function burst(x, y, seconds, color, kind) {
  if (motion.checked || seconds < 0 || seconds > .88) return;
  const t = seconds / .88;
  ctx.globalAlpha = 1 - t;
  for (let i = 0; i < 24; i++) {
    const side = i % 2 ? -1 : 1;
    const dx = side * (45 + (i * 17) % 170) * t;
    const dy = -(85 + (i * 53) % 240) * t + 140 * t * t;
    const size = 2 + i % 5;
    if (kind === "star") star(x + dx, y + dy, size * 1.7, color);
    else oval(x + dx, y + dy, size * .62, size, color, kind === "bubble" ? 2 : 0);
  }
  ctx.globalAlpha = 1;
}

function pullPose(p) {
  if (motion.checked) {
    return { x: lerp(675, landingX, p), y: surface, tension: .25 + p * .38, kick: 0 };
  }
  if (pullSelect.value === "comet") {
    const load = smooth(p / .53);
    const dash = clamp((p - .55) / .45);
    const travel = dash ** 2.6;
    return {
      x: lerp(675 + 22 * load, landingX, travel),
      y: surface + 9 * load * (1 - dash) - 23 * Math.sin(Math.PI * travel),
      tension: .26 + .68 * load * (1 - .45 * travel),
      kick: smooth((dash - .67) / .33),
    };
  }
  if (pullSelect.value === "deep") {
    const sink = smooth((p - .12) / .27);
    const turn = smooth((p - .33) / .36);
    const rise = smooth((p - .63) / .37);
    const depth = sink * (1 - rise);
    return {
      x: 675 - 118 * turn - 75 * rise,
      y: surface + 36 * depth - 8 * Math.sin(rise * Math.PI),
      depth,
      tension: .27 + .5 * sink * (1 - turn) + .61 * rise,
      kick: smooth((rise - .72) / .28) * .58,
    };
  }
  const wind = smooth((p - .15) / .58);
  const release = ease((p - .73) / .27);
  const angle = -.25 + wind * Math.PI * 1.62;
  const point = { x: lily.x + Math.cos(angle) * 57, y: lily.y + Math.sin(angle) * 23 };
  const approach = smooth(p / .15);
  const start = lerpPoint({ x: 675, y: surface }, point, approach);
  return {
    ...lerpPoint(start, { x: landingX, y: surface }, release),
    angle,
    wrap: smooth((p - .13) / .13) * (1 - smooth((p - .73) / .12)),
    tension: .26 + .65 * wind * (1 - .63 * release),
    kick: Math.sin(release * Math.PI) * .9 + release * .1,
  };
}

function pullBeat(p) {
  if (motion.checked) return "Reeling";
  if (pullSelect.value === "comet") return p < .55 ? "Loading the rod" : "Surface sprint";
  if (pullSelect.value === "deep") return p < .34 ? "Going under" : (p < .66 ? "Turning below" : "Rising fast");
  return p < .23 ? "Closing in" : (p < .73 ? "Around the lily" : "Line released");
}

function drawRod(pose, first, tucked) {
  ctx.save();
  ctx.globalAlpha = 1 - tucked * .95;
  const recoil = pose.kick * (1 - tucked);
  const base = first ? { x: 822 + recoil * 9, y: 524 + tucked * 55 } : { x: 206, y: 404 };
  const tip = first
    ? { x: 605 - pose.tension * 45, y: 224 + pose.tension * 64 - recoil * 36 + tucked * 65 }
    : { x: 376 + pose.tension * 13, y: 267 + pose.tension * 43 - recoil * 17 };
  const handle = first ? { x: 760, y: 390 - recoil * 17 + tucked * 65 } : { x: 282, y: 245 - recoil * 13 };
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.quadraticCurveTo(handle.x, handle.y, tip.x, tip.y);
  ctx.strokeStyle = "#483227";
  ctx.lineWidth = first ? 13 : 7;
  ctx.stroke();
  ctx.strokeStyle = "#dab07d";
  ctx.lineWidth = first ? 4 : 2;
  ctx.stroke();
  if (first) {
    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(-.52);
    ctx.fillStyle = "#3a6257";
    ctx.beginPath();
    ctx.roundRect(-38, -13, 76, 101, 21);
    ctx.fill();
    oval(-2, -24, 32, 26, "#dcaa7d");
    oval(-19, -39, 12, 10, "#f2c39b");
    oval(22, -45, 21, 21, "#263c3a");
    oval(22, -45, 14, 14, "#bb9c6b", 3);
    if (!motion.checked) {
      ctx.save();
      ctx.translate(22, -45);
      ctx.rotate(-(landingX - pose.x) * .055);
      ctx.fillStyle = "#e2c597";
      ctx.fillRect(-12, -1.5, 24, 3);
      oval(12, 0, 4, 4, "#f2d2a0");
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
  return tip;
}

function drawLily(p) {
  const pull = smooth((p - .24) / .49);
  const unwind = Math.max(0, p - .73);
  const rebound = Math.sin(unwind * 32) * Math.exp(-unwind * 9);
  ctx.save();
  ctx.translate(lily.x - 11 * pull + 19 * smooth(unwind / .22), lily.y);
  ctx.rotate(-.08 - .18 * pull + .35 * rebound);
  ctx.fillStyle = "#2b604b";
  ctx.beginPath();
  ctx.ellipse(0, 3, 43, 16, 0, .32, Math.PI * 2 - .32);
  ctx.lineTo(3, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#699653";
  ctx.beginPath();
  ctx.ellipse(0, 0, 42, 14, 0, .32, Math.PI * 2 - .32);
  ctx.lineTo(3, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#a8ca79";
  ctx.lineWidth = 1.4;
  for (const [x, y] of [[-32, -5], [-27, 7], [18, -9], [18, 8]]) {
    ctx.beginPath();
    ctx.moveTo(3, -2);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    oval(-10 + Math.cos(i * 1.26) * 9, -7 + Math.sin(i * 1.26) * 5, 6, 4, "#ffd6cb");
  }
  oval(-10, -7, 4, 3, "#edb955");
  ctx.restore();
}

function drawDeepShadow(pose, p) {
  if (!pose.depth) return;
  ctx.save();
  ctx.translate(pose.x - 7, surface + 14 + pose.depth * 19);
  ctx.rotate(-.15 - Math.sin(p * Math.PI) * .27);
  ctx.globalAlpha = pose.depth * .68;
  oval(0, 0, 25 + pose.depth * 11, 9 + pose.depth * 3, "#225265");
  ctx.fillStyle = "#225265";
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(47, -12);
  ctx.lineTo(41, 2);
  ctx.lineTo(48, 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWake(p, pose, t) {
  if (motion.checked) return;
  const fade = t < 0 ? 1 : 1 - smooth(t / .54);
  if (!fade) return;
  const style = pullSelect.value;
  ctx.save();
  if (style === "comet") {
    const charge = smooth(p / .55);
    const dash = smooth((p - .55) / .38);
    if (p < .67) rings(pose.x, surface + 8, charge * .68, "#fff1ba", 58);
    for (let i = 20; i > 0 && dash > 0; i--) {
      const back = p - i * .014 - Math.max(t, 0) * .23;
      if (back < .55) continue;
      const tail = pullPose(back);
      const alpha = fade * dash * (1 - i / 21);
      ctx.globalAlpha = alpha * .43;
      oval(tail.x, surface + 8 + i * .38, 10 + i * 1.7, 2.5 + i * .29, "#fff2b2", 1.5);
      ctx.globalAlpha = alpha;
      oval(tail.x, tail.y, 3 + (20 - i) * .39, 1.4 + (20 - i) * .09, "#fff8d9");
      if (i % 4 === 0) star(tail.x + i, tail.y - i * .94, 3 + i * .11, "#ffebaa");
    }
    if (t < 0) {
      ctx.globalAlpha = .6 * charge;
      glow(pose.x, pose.y, 21 + dash * 30, "#ffc973a0");
    } else {
      rings(landingX, surface, .12 + t * 2, "#fff0ab", 135);
    }
  } else if (style === "deep") {
    if (t < 0) {
      drawDeepShadow(pose, p);
      if (p < .58) rings(675, surface, smooth(p / .62), "#d8ffff", 73);
    }
    for (let i = 0; i < 9; i++) {
      const start = .33 + i * .056;
      const age = (p - start) * 4 + Math.max(0, t) * 2;
      if (age <= 0 || age >= 1) continue;
      const from = pullPose(start);
      const x = from.x + Math.sin(i * 2.7 + age * 4) * (5 + age * 6);
      const y = lerp(surface + 18, surface - 12, age);
      ctx.globalAlpha = Math.sin(age * Math.PI) * fade;
      const radius = 2 + i % 3 + 3 * age;
      oval(x, y, radius, radius, "#edffff", 1.5);
      oval(x - radius * .31, y - radius * .29, 1, 1, "#ffffff");
    }
    ctx.globalAlpha = 1;
    if (p > .83) rings(pose.x, surface, (p - .83) * 2 + Math.max(0, t) * 1.8, "#d1f8ff", 104);
  } else {
    if (p > .73) {
      rings(lily.x, lily.y, (p - .73) * 2.6 + Math.max(0, t) * 1.7, "#ebf7c6", 80);
    }
    for (let i = 0; i < 11; i++) {
      const back = p - i * .024 - Math.max(0, t) * .3;
      if (back < .17) break;
      const tail = pullPose(back);
      ctx.globalAlpha = fade * (1 - i / 11) * .55;
      oval(tail.x, tail.y + 4, 4 + i * 1.1, 2 + i * .4, "#efffe8", 1.4);
    }
    ctx.globalAlpha = 1;
    if (t >= 0) rings(landingX, surface, .12 + t * 2, "#edffe1", 100);
  }
  ctx.restore();
}

function drawLine(tip, pose, p, t) {
  const fade = t < 0 ? 1 : 1 - ease(t / .19);
  if (!fade) return;
  const slack = (1 - pose.tension) ** 2 * 46;
  const bobber = { x: pose.x, y: pose.y - Math.max(0, t) * 86 };
  const bend = { x: (tip.x + bobber.x) / 2, y: (tip.y + bobber.y) / 2 + slack };
  const wrap = pose.wrap || 0;
  ctx.save();
  ctx.globalAlpha = fade * (1 - (pose.depth || 0) * .25);
  ctx.lineCap = "round";
  ctx.lineWidth = 1.35 + pose.tension * .75;
  ctx.strokeStyle = pullSelect.value === "comet" && !motion.checked && p > .55 ? "#fff1bf" : "#fffbe7";
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  if (wrap > .001) {
    // Split the free line at its midpoint so taking up or releasing the wrap stays continuous.
    const startControl = lerpPoint(tip, bend, .5);
    const endControl = lerpPoint(bend, bobber, .5);
    const midpoint = lerpPoint(startControl, endControl, .5);
    const touch = lerpPoint(midpoint, { x: lily.x - 29, y: lily.y - 7 }, wrap);
    const inbound = lerpPoint(startControl, { x: lily.x - 65, y: bend.y }, wrap);
    const outbound = lerpPoint(endControl, { x: lily.x + 25, y: lily.y - 22 }, wrap);
    ctx.quadraticCurveTo(inbound.x, inbound.y, touch.x, touch.y);
    ctx.quadraticCurveTo(outbound.x, outbound.y, bobber.x, bobber.y);
  } else {
    ctx.quadraticCurveTo(bend.x, bend.y, bobber.x, bobber.y);
  }
  if (pose.depth > 0) {
    const water = ctx.createLinearGradient(0, surface - 9, 0, surface + 23);
    water.addColorStop(0, "#fffbe7");
    water.addColorStop(1, "#82c6d9a0");
    ctx.strokeStyle = water;
  }
  ctx.stroke();
  ctx.restore();
}

function arc(x, y, rx, ry, start, length, color, weight) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, start, start + length);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function drawWindup(p) {
  const style = pullSelect.value;
  const pose = pullPose(p);
  ctx.save();
  if (style === "comet") {
    const charge = smooth((p - .12) / .43);
    const release = smooth((p - .52) / .45);
    ctx.globalAlpha = charge * (1 - release) * .86;
    for (let i = 0; i < 4; i++) {
      const radius = 30 + i * 21 + 18 * (1 - charge);
      arc(pose.x, surface + 7, radius, radius * .27, p * 8 + i * 1.45, 1.7, "#ffe4a1", 3 - i * .4);
    }
    glow(pose.x, pose.y, 100, "#f5b358a0");
    if (p > .57) {
      const trail = smooth((p - .57) / .38);
      for (let row = -1; row <= 1; row++) {
        ctx.globalAlpha = trail * (.89 - Math.abs(row) * .3);
        ctx.strokeStyle = row === 0 ? "#fff6cc" : "#efa954";
        ctx.lineWidth = row === 0 ? 4 : 2;
        ctx.beginPath();
        for (let i = 0; i < 20; i++) {
          const back = pullPose(Math.max(.55, p - i * .016));
          const y = back.y + row * (3 + i * 1.1) + i * .2;
          if (i === 0) ctx.moveTo(back.x, y);
          else ctx.lineTo(back.x, y);
        }
        ctx.stroke();
      }
    }
  } else if (style === "deep") {
    const depth = pose.depth || 0;
    const lift = smooth((p - .67) / .3);
    ctx.globalAlpha = .82 * depth;
    glow(pose.x, surface + 15, 94, "#14375cac");
    for (let i = 0; i < 4; i++) {
      const radius = 22 + i * 22;
      arc(pose.x, surface + 13, radius, radius * .3, -p * 12 + i * 1.45, 2.5, "#a4eff5", 1.5 + (3 - i) * .4);
    }
    ctx.globalAlpha = .77 * lift;
    glow(pose.x, surface - 9, 82, "#98eefe9e");
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? -1 : 1;
      const drift = (i * 17) % 55;
      const ascent = ((p * 6 + i * .17) % 1) * lift;
      const x = pose.x + side * (7 + drift) * ascent;
      const y = surface - (35 + i * 5) * ascent;
      oval(x, y, 2 + i % 4, 2.5 + i % 4, "#e8ffff", 1.5);
    }
  } else {
    const wrap = pose.wrap || 0;
    ctx.globalAlpha = wrap * .68;
    for (let i = 0; i < 4; i++) {
      const radius = 45 + i * 18;
      arc(lily.x, lily.y, radius, radius * .3, pose.angle - i * .56, 1.54, i % 2 ? "#f3eb9a" : "#d7f5a5", 2.5);
    }
    ctx.globalAlpha = wrap;
    for (let i = 0; i < 7; i++) {
      const angle = pose.angle - i * .47;
      const x = lily.x + Math.cos(angle) * (56 + i * 4);
      const y = lily.y + Math.sin(angle) * (22 + i * 1.9) - i * 2;
      star(x, y, 4 + i % 3 * 2, "#fff2be");
    }
    const snap = (p - .75) / .25;
    if (snap >= 0) {
      ctx.globalAlpha = Math.sin(Math.PI * snap) * .86;
      arc(lily.x - 37, lily.y, 31 + snap * 64, 14 + snap * 12, 3.05, 2.5, "#f9ffd2", 4);
      glow(lily.x - snap * 63, lily.y, 55, "#e2ff996c");
    }
  }
  ctx.restore();
}

function drawImpact(t) {
  if (t < 0 || t >= .84) return;
  const u = t / .84;
  const style = pullSelect.value;
  const color = { comet: "#fff0ae", deep: "#c4fbff", orbit: "#f6ffc7" }[style];
  const reach = ease(u);
  ctx.save();
  ctx.globalAlpha = (1 - u) ** 2 * .88;
  glow(landingX, surface - 15, 62 + reach * 164, color);
  for (let i = 0; i < 3; i++) {
    const spread = smooth((u - i * .095) / .79);
    if (!spread) continue;
    const radius = 18 + spread * (205 - i * 22);
    oval(landingX, surface + i * 4, radius, radius * .23, color, 5 - spread * 3);
  }
  for (let i = 0; i < 30; i++) {
    const side = i % 2 ? -1 : 1;
    const scatter = 37 + (i * 43) % 210;
    const lift = 65 + (i * 71) % 245;
    const x = landingX + side * scatter * reach;
    const y = surface - lift * u + (style === "orbit" ? 76 : 150) * u * u;
    ctx.globalAlpha = (1 - u) * (.51 + i % 4 * .15);
    if (style === "comet") {
      star(x, y, (3 + i % 6) * (1 - u * .54), color);
    } else if (style === "deep") {
      oval(x, y, 2 + i % 4, 4 + i % 6, i % 3 ? color : "#ffffff", i % 4 === 0 ? 1.3 : 0);
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(side * (i + u * 6));
      oval(0, 0, 3 + i % 4, 1.75 + i % 3, i % 3 ? "#edf4ac" : "#ffd0cf");
      ctx.restore();
    }
  }
  ctx.restore();
}

function pushCamera(p, t) {
  const starts = { comet: .16, deep: .29, orbit: .28 };
  const close = smooth((p - starts[pullSelect.value]) / .55);
  const settle = t < 0 ? 0 : ease(t / .51);
  const impact = t < 0 ? 0 : Math.sin(t * 33) * (1 - smooth(t / .32));
  const scale = 1 + close * (1 - settle) * .068;
  ctx.translate(landingX + impact * 4, surface + impact * 5);
  ctx.scale(scale, scale);
  ctx.translate(-landingX, -surface);
}

function pond(p, t) {
  const first = viewSelect.value === "first";
  ctx.fillStyle = "#5d8867";
  ctx.fillRect(0, 0, width, height);
  if (art.scene.naturalWidth) {
    const sceneHeight = width * art.scene.naturalHeight / art.scene.naturalWidth;
    const scale = first ? 1.38 : 1;
    ctx.save();
    ctx.translate(landingX, surface);
    ctx.scale(scale, scale);
    ctx.translate(-landingX, -surface);
    ctx.drawImage(art.scene, 0, 550 - sceneHeight - 4, width, sceneHeight);
    ctx.restore();
  }
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, "#182f3290");
  shade.addColorStop(.7, "#2c4c451b");
  shade.addColorStop(1, "#233b3458");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  const pose = pullPose(p);
  drawWake(p, pose, t);
  if (bigEffects() && t < 0) drawWindup(p);
  if (pullSelect.value === "orbit") {
    const lilyProgress = motion.checked ? 0 : Math.min(1, p + Math.max(0, t) * .26);
    drawLily(lilyProgress);
  }
  if (!first) sprite(art["angler-cat"], 165, 410, 160, 178);
  const tucked = first && t >= 0 ? (motion.checked ? 1 : ease(t / .47)) : 0;
  const tip = drawRod(pose, first, tucked);
  if (!motion.checked || t < 0) drawLine(tip, pose, p, t);
  if (t < 0) {
    ctx.save();
    ctx.globalAlpha = 1 - .96 * (pose.depth || 0);
    ctx.translate(pose.x, pose.y);
    ctx.rotate(-.53 * pose.kick);
    oval(0, 0, 8, 5, "#fff6d9");
    oval(0, -4, 5, 5, "#b84742");
    oval(-1.4, -5.8, 1.5, 1.4, "#f7b6a2");
    ctx.restore();
    ctx.fillStyle = "#19352cd9";
    ctx.fillRect(29, 497, 166, 11);
    ctx.fillStyle = "#fff1bb";
    ctx.fillRect(29, 497, 166 * p, 11);
  }
}

const constellation = [[240, 220], [328, 145], [462, 153], [598, 105], [701, 180], [764, 260]];
function reveal(seconds, u, img) {
  const full = motion.checked;
  const progress = full ? 1 : u;
  const air = ease(progress);
  let x = landingX;
  let y = lerp(surface + 25, 257, air);
  let size = lerp(85, 242, air);
  let angle = 0;
  let squash = 1;

  if (concept.id === "bubble") {
    const lift = ease(progress / .73);
    const pop = progress >= .74;
    const pulse = 1 - clamp((progress - .74) / .26);
    y = lerp(surface + 28, 248, lift);
    size = lerp(60, 173, lift) + (pop ? 49 + 16 * (full ? 0 : pulse) : 0);
    squash = full ? 1 : 1 + Math.sin(progress * 30) * (pop ? .14 * pulse : .08);
    x += full ? 0 : Math.sin(progress * 14) * (1 - progress) * 25;
    if (!pop) {
      const radius = lerp(38, 116, lift);
      glow(x - 22, y - 30, radius * 1.35, "#fff7f2aa");
      oval(x, y, radius * squash, radius / squash, "#acecfc56");
      oval(x, y, radius * squash, radius / squash, "#e9faff", 3);
      oval(x - radius * .42, y - radius * .5, radius * .17, radius * .06, "#ffffffa8");
    }
    burst(x, y, seconds - concept.reveal * .74, "#fff1fe", "bubble");
    rings(landingX, surface, progress, "#fcecff");
  } else if (concept.id === "moon") {
    const night = ease(progress * 1.7);
    ctx.fillStyle = "rgba(15, 22, 56, " + night * .85 + ")";
    ctx.fillRect(0, 0, width, height);
    const rise = ease((progress - .13) / .7);
    y = lerp(surface + 35, 237, rise);
    size = lerp(73, 264, rise);
    glow(x, y, 253, "#7fa6f5a6");
    rings(x, surface, progress * 1.65, "#ddf7ff", 290);
    ctx.strokeStyle = "#dedfff8c";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [i, [px, py]] of constellation.entries()) {
      if (progress < .19 + i * .085) break;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    for (const [i, [px, py]] of constellation.entries()) {
      if (progress >= .19 + i * .085) star(px, py, 7 + i % 3 * 2, "#fff4c3");
    }
    burst(x, surface, seconds - .4, "#e8edff", "star");
  } else if (concept.id === "curtain") {
    const open = ease((progress - .16) / .44);
    const lift = ease((progress - .29) / .61);
    y = lerp(surface + 66, 254, lift);
    size = lerp(86, 218, lift);
    glow(x, y, 132, "#f7f3ac75");
    for (const side of [-1, 1]) {
      const leafX = x + side * (43 + open * 138);
      const leafY = surface - 12 + open * 6;
      ctx.fillStyle = "#467b46";
      ctx.beginPath();
      ctx.ellipse(leafX, leafY, 67, 22, side * .13, .38, Math.PI * 2 - .38);
      ctx.lineTo(leafX, leafY);
      ctx.closePath();
      ctx.fill();
      oval(leafX - 12, leafY - 4, 30, 4, "#a1bf6466");
      for (let i = 0; i < 5; i++) {
        oval(leafX - 15 + i * 7, leafY - 13 + (i % 2) * 4, 7, 5, "#ffbac7");
      }
      oval(leafX, leafY - 13, 6, 4, "#f9d77f");
    }
    burst(x, surface - 13, seconds - .27, "#ffe3bd", "star");
  } else if (concept.id === "stamp") {
    const hop = ease(progress / .46);
    const print = ease((progress - .29) / .53);
    y = lerp(surface + 62, 207, hop) + print * 48;
    x = lerp(landingX, 407, print);
    size = lerp(74, 220, hop) - print * 55;
    burst(landingX, surface, seconds - .1, "#e8ffff");
    if (print > 0) {
      ctx.save();
      ctx.globalAlpha = print;
      ctx.translate(480 + (1 - print) * 170, 249);
      ctx.rotate(.02 - (1 - print) * .24);
      ctx.shadowColor = "#14262070";
      ctx.shadowBlur = 24;
      ctx.fillStyle = "#ffedca";
      ctx.fillRect(-209, -126, 418, 252);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#be7055";
      ctx.lineWidth = 2;
      ctx.strokeRect(-199, -116, 398, 232);
      ctx.fillStyle = "#c8e2cd";
      ctx.fillRect(-178, -90, 210, 179);
      ctx.fillStyle = "#b96b54";
      ctx.fillRect(137, -92, 47, 55);
      star(160, -65, 15, "#ffedca");
      ctx.fillStyle = "#754c3d";
      ctx.font = "italic 20px Georgia";
      ctx.fillText("From the pond", 60, 15);
      ctx.fillRect(61, 38, 102, 1);
      ctx.fillRect(61, 57, 119, 1);
      ctx.restore();
    }
  }
  ctx.save();
  if (progress < .6) {
    ctx.beginPath();
    ctx.rect(0, 0, width, surface);
    ctx.clip();
  }
  ctx.shadowColor = "#14262090";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  sprite(img, x, y, size, size * .88, full ? 0 : angle, squash);
  ctx.restore();
}

function rays(x, y, inner, outer, time, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < 15; i++) {
    const angle = i * Math.PI * 2 / 15 + time;
    const edge = outer * (.6 + .4 * (i % 3) / 2);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle - .035) * inner, y + Math.sin(angle - .035) * inner);
    ctx.lineTo(x + Math.cos(angle - .08) * edge, y + Math.sin(angle - .08) * edge);
    ctx.lineTo(x + Math.cos(angle + .08) * edge, y + Math.sin(angle + .08) * edge);
    ctx.lineTo(x + Math.cos(angle + .035) * inner, y + Math.sin(angle + .035) * inner);
    ctx.closePath();
    ctx.fill();
  }
}

function moonFinale(u, img) {
  const night = smooth(u / .3);
  const lift = smooth((u - .2) / .51);
  const align = smooth((u - .47) / .27);
  const finale = smooth((u - .66) / .18);
  const y = lerp(surface + 62, 239, lift) - 14 * finale;
  ctx.fillStyle = "rgba(12, 17, 51, " + night * .89 + ")";
  ctx.fillRect(-100, -100, width + 200, height + 200);
  ctx.globalAlpha = night;
  const eclipseY = lerp(319, 192, lift);
  glow(landingX, eclipseY, 254, "#78a9f4af");
  oval(landingX, eclipseY, 84, 84, "#d2e5ff", 3);
  oval(landingX + 8, eclipseY - 4, 78, 78, "#222f64");
  ctx.globalAlpha = finale * .72;
  rays(landingX, y, 135, 332, u * .3, "#bac9fd38");
  ctx.globalAlpha = 1;
  rings(landingX, surface, u * 1.45, "#cde6ff", 285);
  rings(landingX, surface, (u - .45) * 2.35, "#dfe9ff", 245);
  const sites = constellation.map(([x, y], i) => ({
    x: lerp(landingX, x, align),
    y: lerp(surface - 4, y, align) - Math.sin(i) * finale * 13,
  }));
  ctx.globalAlpha = align;
  ctx.strokeStyle = "#bad8ff";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const [i, point] of sites.entries()) {
    if (i === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  }
  ctx.stroke();
  for (const [i, { x, y }] of sites.entries()) {
    glow(x, y, 27, "#a7caffe0");
    star(x, y, 7 + 6 * finale + (i % 2) * 4, "#fff5ce");
  }
  ctx.globalAlpha = 1;
  const orbit = u * 6;
  if (lift > 0) {
    arc(landingX, y, 146, 55, orbit, 2.1 * lift, "#bbbfffaa", 2.2);
    arc(landingX, y, 156, 61, orbit + Math.PI, 2.1 * lift, "#deefff", 2.8);
  }
  if (u > .2) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, surface + 6);
    ctx.clip();
    sprite(img, landingX, y, 72 + lift * 188 + finale * 16, 204, -.36 * Math.sin(lift * Math.PI));
    ctx.restore();
  }
  burst(landingX, surface, (u - .64) * 2.15, "#f2e4ff", "star");
}

function curtainLeaf(x, y, side, open, u) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(side * (.54 * (1 - open) - .18 * Math.sin(u * 13) * (1 - open)));
  ctx.fillStyle = "#305a43";
  ctx.beginPath();
  ctx.ellipse(0, 4, 91, 35, 0, .29, Math.PI * 2 - .29);
  ctx.lineTo(8, 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#669c57";
  ctx.beginPath();
  ctx.ellipse(0, 0, 89, 30, 0, .29, Math.PI * 2 - .29);
  ctx.lineTo(8, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#bfd47a";
  ctx.lineWidth = 1.5;
  for (const [px, py] of [[-72, -9], [-50, 18], [-34, -21], [52, -19], [48, 17]]) {
    ctx.beginPath();
    ctx.moveTo(8, -2);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const angle = i * Math.PI * 2 / 7 - u;
    oval(-13 + Math.cos(angle) * 15, -19 + Math.sin(angle) * 11, 9, 6, i % 2 ? "#ffd6b8" : "#ffadba");
  }
  oval(-13, -19, 6, 5, "#fff09d");
  ctx.restore();
}

function curtainFinale(u, img) {
  const preload = Math.sin(Math.PI * clamp(u / .31));
  const open = ease((u - .29) / .42);
  const lift = ease((u - .36) / .39);
  const settle = smooth((u - .77) / .23);
  const x = landingX;
  const y = lerp(surface + 54, 200, lift) + settle * 49;
  const fan = smooth((u - .31) / .37);
  glow(x, y + 33, 228, "#f3f8b5a8");
  ctx.globalAlpha = fan * .7;
  rays(x, y + 35, 86, 271, -u * .17, "#ffedaa70");
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, surface);
  ctx.clip();
  sprite(img, x, y, 88 + lift * 177 - settle * 25, 184, -.43 * Math.sin(lift * Math.PI));
  ctx.restore();
  for (const side of [-1, 1]) {
    const leafX = x + side * (30 - preload * 12 + open * 167);
    const leafY = surface - 17 - Math.sin(open * Math.PI) * 53;
    curtainLeaf(leafX, leafY, side, open, u);
    rings(leafX, surface, (u - .33) * 1.7, "#faffda", 108);
  }
  const petals = clamp((u - .34) / .66);
  if (petals > 0) {
    for (let i = 0; i < 28; i++) {
      const side = i % 2 ? -1 : 1;
      const dx = (42 + (i * 37) % 223) * ease(petals);
      const dy = -((i * 29) % 235 + 44) * Math.sin(petals * 1.45) + petals ** 2 * 82;
      ctx.save();
      ctx.globalAlpha = .94 * (1 - petals) ** .75;
      ctx.translate(x + side * dx, surface - 41 + dy);
      ctx.rotate(side * (i * .6 + petals * 7));
      oval(0, 0, 4 + i % 5, 2 + i % 3, i % 3 ? "#ffb8c9" : "#fff2a9");
      ctx.restore();
    }
  }
}

function postcardFinale(u, img) {
  const hop = ease(u / .36);
  const frame = smooth((u - .3) / .23);
  const stamp = smooth((u - .58) / .15);
  const rebound = Math.sin(Math.PI * clamp((u - .64) / .24));
  const ink = smooth((u - .73) / .2);
  const cardX = lerp(landingX + 126, landingX, frame);
  const cardY = 245 + rebound * 7;
  const cardAngle = lerp(-.21, -.025, frame) + rebound * .027;
  const cardScale = lerp(.76, 1, frame) + rebound * .029;
  const portrait = smooth((u - .36) / .19);
  glow(landingX, 255, 270, "#fce0a380");
  burst(landingX, surface, u * 1.83 - .045, "#e5fffe");
  if (u < .55) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, surface + 4);
    ctx.clip();
    ctx.globalAlpha = 1 - portrait;
    sprite(img, landingX, lerp(surface + 44, 212, hop), 83 + 159 * hop, 195, -.32 * Math.sin(hop * Math.PI));
    ctx.restore();
  }
  if (!frame) return;
  ctx.save();
  ctx.globalAlpha = frame;
  ctx.translate(cardX, cardY);
  ctx.rotate(cardAngle);
  ctx.scale(cardScale, cardScale);
  ctx.shadowColor = "#182723a0";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "#fff2d0";
  ctx.fillRect(-214, -131, 428, 262);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = "#b96752";
  ctx.lineWidth = 2;
  ctx.strokeRect(-204, -121, 408, 242);
  ctx.fillStyle = "#b6d9c2";
  ctx.fillRect(-188, -103, 224, 206);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-188, -103, 224, 206);
  ctx.clip();
  rays(-79, -5, 28, 148, -.2, "#fffbd683");
  for (let row = 0; row < 4; row++) {
    arc(-87 - row * 8, 72 + row * 4, 53 + row * 20, 10 + row * 4, .02, Math.PI * .84, "#e3f5ea", 2);
  }
  ctx.globalAlpha = portrait;
  sprite(img, -78, -8, 184, 153);
  ctx.restore();
  ctx.fillStyle = "#684e3e";
  ctx.font = "italic 21px Georgia";
  ctx.fillText("From the pond", 56, 23);
  ctx.fillRect(59, 45, 112, 1);
  ctx.fillRect(59, 65, 87, 1);
  ctx.save();
  ctx.translate(158 + (1 - stamp) * 75, -68 - (1 - stamp) * 101);
  ctx.rotate(-.12 + (1 - stamp) * .31);
  ctx.scale(1 + (1 - stamp) * .53, 1 + (1 - stamp) * .53);
  ctx.globalAlpha = smooth((u - .55) / .11);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(-28, -32, 56, 64);
  ctx.fillStyle = "#bd6853";
  ctx.fillRect(-22, -26, 44, 52);
  star(0, -5, 15, "#fff4bd");
  for (let i = -22; i <= 22; i += 8) {
    oval(i, -30, 2.5, 2.5, "#e8d5a9");
    oval(i, 30, 2.5, 2.5, "#e8d5a9");
  }
  ctx.restore();
  ctx.globalAlpha = ink;
  oval(137, -54, 34, 27, "#543a52", 2.4);
  oval(137, -54, 27, 20, "#543a52", 1);
  star(137, -54, 9, "#543a52");
  for (let row = 0; row < 3; row++) {
    ctx.beginPath();
    ctx.moveTo(45, -57 + row * 9);
    ctx.bezierCurveTo(66, -71 + row * 9, 81, -44 + row * 9, 108, -57 + row * 9);
    ctx.strokeStyle = "#543a52";
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
  const flash = 1 - clamp((u - .72) / .19);
  if (u >= .72 && flash > 0) {
    ctx.globalAlpha = flash * .78;
    glow(landingX + 156, 185, 95, "#fff5bfbc");
    star(landingX + 184, 155, 12 + flash * 12, "#fff0bb");
    ctx.globalAlpha = 1;
  }
}

function bubbleFinale(u, img) {
  const burstAt = .65;
  const lift = ease(u / .57);
  const squeeze = Math.sin(Math.PI * smooth((u - .48) / (burstAt - .48)));
  const popped = u >= burstAt;
  const pop = clamp((u - burstAt) / .35);
  const x = landingX + Math.sin(u * 15) * 28 * (1 - lift);
  const y = lerp(surface + 44, 238, lift) + 19 * smooth(pop);
  const radius = 39 + 94 * lift + 10 * squeeze;
  const wobble = 1 + Math.sin(u * 25) * .10 + squeeze * .23;
  glow(x, y, 214, "#d4aaf370");
  if (!popped) {
    oval(x, y, radius * wobble, radius / wobble, "#b5dafc59");
    const shell = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    shell.addColorStop(0, "#fff3c1");
    shell.addColorStop(.38, "#ffc5ee");
    shell.addColorStop(.67, "#e5ddff");
    shell.addColorStop(1, "#b6f9ff");
    oval(x, y, radius * wobble, radius / wobble, shell, 4 + squeeze * 3);
    oval(x - radius * .31, y - radius * .46, radius * .19, 5, "#ffffffc9");
    for (let i = 0; i < 6; i++) {
      const angle = u * 8 + i * Math.PI / 3;
      const rx = radius * (1.15 + (i % 3) * .13);
      const bx = x + Math.cos(angle) * rx;
      const by = y + Math.sin(angle) * rx * .7;
      oval(bx, by, 4 + i % 3 * 3, 4 + i % 3 * 3, "#f2e4ff", 2);
    }
  } else {
    for (let i = 0; i < 2; i++) {
      const wave = clamp((pop - i * .22) / .78);
      if (!wave) continue;
      const spread = 91 + 128 * ease(wave);
      ctx.globalAlpha = (1 - wave) * .85;
      oval(x, y, spread, spread * .65, i ? "#d4f9ff" : "#ffd9f7", 6 - wave * 4);
    }
    for (let i = 0; i < 28; i++) {
      const angle = i * Math.PI * 2 / 28 + pop * .48;
      const ring = 88 + ease(pop) * (42 + (i * 17) % 105);
      const px = x + Math.cos(angle) * ring;
      const py = y + Math.sin(angle) * ring * .73 + pop ** 2 * 27;
      ctx.globalAlpha = (1 - pop) * .9;
      if (i % 4) oval(px, py, 3 + i % 6, 3 + i % 6, i % 2 ? "#ffe1f9" : "#d5ffff", 2);
      else star(px, py, 5 + i % 4, "#fff3ce");
    }
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, surface);
  ctx.clip();
  const bounce = Math.sin(pop * Math.PI * 2) * (1 - pop);
  sprite(img, x, y, popped ? 242 + bounce * 35 : 70 + 109 * lift, 197,
    -.22 * (1 - lift) + bounce * .2, popped ? 1 + bounce * .17 : 1 + squeeze * .13);
  ctx.restore();
}

const finales = { moon: moonFinale, curtain: curtainFinale, stamp: postcardFinale, bubble: bubbleFinale };
const labelStarts = {
  calm: { moon: .75, curtain: .62, stamp: .75, bubble: .76 },
  big: { moon: .75, curtain: .63, stamp: .73, bubble: .69 },
};

function draw() {
  const p = clamp(elapsed / pullLength());
  const seconds = elapsed - pullLength();
  const finished = elapsed >= duration();
  const u = finished ? 1 : clamp(seconds / revealLength());
  const caught = seconds >= 0;
  const name = catches[catchSelect.value];
  ctx.save();
  if (bigEffects()) pushCamera(p, seconds);
  pond(p, seconds);
  ctx.restore();
  if (caught) {
    ctx.save();
    if (viewSelect.value === "first" && !motion.checked) {
      // Keep the breach pinned to the water while the fish comes towards the angler.
      const approach = 1 + .17 * ease(u);
      ctx.translate(landingX, surface);
      ctx.scale(approach, approach);
      ctx.translate(-landingX, -surface);
    }
    const fish = art["catch-" + catchSelect.value];
    if (bigEffects()) finales[concept.id](u, fish);
    else reveal(seconds, u, fish);
    ctx.restore();
    if (bigEffects()) drawImpact(seconds);
  }
  get("pull-note").textContent = pulls[pullSelect.value].note + " " + pullLength().toFixed(2) + " s to reel.";

  const labelStart = labelStarts[bigEffects() ? "big" : "calm"][concept.id];
  const showLabel = caught && (motion.checked || u >= labelStart);
  const opacity = motion.checked ? 1 : ease((u - labelStart) / .19);
  result.style.visibility = showLabel ? "visible" : "hidden";
  result.style.opacity = showLabel ? opacity : 0;
  result.dataset.style = concept.id;
  get("fish-name").textContent = name;
  get("caption").textContent = concept.caption;
  if (showLabel && !announced) {
    announced = true;
    get("announcement").textContent = "Caught " + name;
  }

  get("phase").textContent = caught ? (u === 1 ? "Catch landed" : "At the surface") :
    (p > 0 ? pullBeat(p) + " · " + Math.round(p * 100) + "%" : "On the line");
  timeline.value = Math.round(1000 * elapsed / duration());
  timeline.setAttribute("aria-valuetext", elapsed.toFixed(1) + " seconds");
  get("time").textContent = elapsed.toFixed(1) + " s";
  reel.disabled = caught;
  reel.setAttribute("aria-pressed", String(playback === "hold"));
  reel.textContent = playback === "hold" ? "Reeling…" : "Hold to reel";
  get("play").textContent = playback === "auto" ? "Pause preview" : (caught && u === 1 ? "Replay preview" : "Play preview");
}

function stop() {
  cancelAnimationFrame(frameId);
  lastFrame = 0;
  playback = "paused";
}

function reset() {
  stop();
  elapsed = 0;
  announced = false;
  get("announcement").textContent = "";
  draw();
}

function frame(now) {
  const dt = lastFrame ? Math.min(.05, (now - lastFrame) / 1000) : 0;
  elapsed = Math.min(duration(), elapsed + dt);
  lastFrame = now;
  if (playback === "hold" && elapsed >= pullLength()) playback = "reveal";
  if (elapsed >= duration()) stop();
  else frameId = requestAnimationFrame(frame);
  draw();
}

function start(mode) {
  stop();
  playback = mode;
  frameId = requestAnimationFrame(frame);
  draw();
}

function endHold() {
  if (playback === "hold") {
    stop();
    draw();
  }
}

const buttons = concepts.map(option => {
  const button = document.createElement("button");
  button.className = "concept";
  button.style.setProperty("--swatch", option.color);
  button.setAttribute("aria-pressed", String(option === concept));
  button.innerHTML = '<span class="swatch"></span><b>' + option.name +
    '</b><span class="concept-description">' + option.summary + '</span>';
  button.addEventListener("click", () => {
    concept = option;
    for (const entry of buttons) entry.setAttribute("aria-pressed", String(entry === button));
    reset();
  });
  get("concepts").append(button);
  return button;
});

reel.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || activePointer !== null) return;
  activePointer = event.pointerId;
  reel.setPointerCapture(activePointer);
  start("hold");
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  reel.addEventListener(type, event => {
    if (event.pointerId !== activePointer) return;
    activePointer = null;
    endHold();
  });
}
reel.addEventListener("keydown", event => {
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  if (!event.repeat && !reel.disabled) start("hold");
});
reel.addEventListener("keyup", event => {
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  endHold();
});
// Assistive technology can activate the button directly without a pointer or held key.
reel.addEventListener("click", event => {
  if (event.detail === 0 && activePointer === null) start("auto");
});
reel.addEventListener("blur", endHold);
window.addEventListener("blur", endHold);

get("play").addEventListener("click", () => {
  if (playback === "auto") {
    stop();
    draw();
    return;
  }
  if (elapsed >= duration()) reset();
  start("auto");
});
get("reset").addEventListener("click", reset);
catchSelect.addEventListener("change", reset);
viewSelect.addEventListener("change", reset);
pullSelect.addEventListener("change", reset);
timeline.addEventListener("input", () => {
  stop();
  elapsed = duration() * Number(timeline.value) / 1000;
  if (elapsed < pullLength()) {
    announced = false;
    get("announcement").textContent = "";
  }
  draw();
});

const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
motion.checked = systemMotion.matches;
motion.addEventListener("change", reset);
spectacle.addEventListener("change", reset);
systemMotion.addEventListener("change", event => {
  motion.checked = event.matches;
  reset();
});
draw();
