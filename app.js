const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d");

const angleEl = document.getElementById("angle");
const indexEl = document.getElementById("index");
const dispersionEl = document.getElementById("dispersion");
const widthEl = document.getElementById("width");

const angleVal = document.getElementById("angleVal");
const indexVal = document.getElementById("indexVal");
const dispersionVal = document.getElementById("dispersionVal");
const widthVal = document.getElementById("widthVal");

let autoSweep = false;

function syncLabels() {
  angleVal.textContent = `${angleEl.value}deg`;
  indexVal.textContent = Number(indexEl.value).toFixed(2);
  dispersionVal.textContent = Number(dispersionEl.value).toFixed(2);
  widthVal.textContent = widthEl.value;
}

function degToRad(d) {
  return (d * Math.PI) / 180;
}

function refract(incident, normal, n1, n2) {
  const eta = n1 / n2;
  const cosI = -(incident.x * normal.x + incident.y * normal.y);
  const k = 1 - eta * eta * (1 - cosI * cosI);
  if (k < 0) return null;
  return {
    x: eta * incident.x + (eta * cosI - Math.sqrt(k)) * normal.x,
    y: eta * incident.y + (eta * cosI - Math.sqrt(k)) * normal.y
  };
}

function normalize(v) {
  const m = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / m, y: v.y / m };
}

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, "#0a1527");
  grad.addColorStop(1, "#111d30");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 90; i += 1) {
    ctx.fillStyle = `rgba(173, 213, 255, ${0.03 + (i % 4) * 0.01})`;
    ctx.beginPath();
    ctx.arc((i * 157) % canvas.width, (i * 91) % canvas.height, 1 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

function rayLineIntersection(origin, dir, p1, p2) {
  const v1 = { x: origin.x - p1.x, y: origin.y - p1.y };
  const v2 = { x: p2.x - p1.x, y: p2.y - p1.y };
  const cross = dir.x * v2.y - dir.y * v2.x;
  if (Math.abs(cross) < 1e-6) return null;

  const t = (v2.x * v1.y - v2.y * v1.x) / cross;
  const u = (dir.x * v1.y - dir.y * v1.x) / cross;
  if (t < 0 || u < 0 || u > 1) return null;

  return {
    x: origin.x + dir.x * t,
    y: origin.y + dir.y * t,
    t
  };
}

function drawPath(points, color, width = 2.5, alpha = 1) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function simulateWavelength(baseIndex, wavelengthOffset) {
  const prism = [
    { x: canvas.width * 0.45, y: canvas.height * 0.22 },
    { x: canvas.width * 0.38, y: canvas.height * 0.72 },
    { x: canvas.width * 0.62, y: canvas.height * 0.72 }
  ];

  const faces = [
    [prism[0], prism[1]],
    [prism[1], prism[2]],
    [prism[2], prism[0]]
  ];

  const start = { x: 40, y: canvas.height * 0.48 };
  const angle = degToRad(Number(angleEl.value));
  const dir = normalize({ x: Math.cos(angle), y: Math.sin(angle) });

  const hits = faces
    .map(([a, b], idx) => ({ idx, hit: rayLineIntersection(start, dir, a, b), a, b }))
    .filter((x) => x.hit)
    .sort((a, b) => a.hit.t - b.hit.t);

  if (!hits.length) {
    return { prism, path: [start, { x: canvas.width - 20, y: start.y }], internal: [], out: [] };
  }

  const entry = hits[0];
  const edgeVec = normalize({ x: entry.b.x - entry.a.x, y: entry.b.y - entry.a.y });
  const normalIn = normalize({ x: edgeVec.y, y: -edgeVec.x });

  const nAir = 1.0;
  const nGlass = baseIndex + wavelengthOffset;

  let refr = refract(dir, normalIn, nAir, nGlass);
  if (!refr) refr = dir;
  refr = normalize(refr);

  const insideStart = { x: entry.hit.x + refr.x * 0.01, y: entry.hit.y + refr.y * 0.01 };

  const exits = faces
    .filter((_, i) => i !== entry.idx)
    .map(([a, b], idx) => ({ idx, hit: rayLineIntersection(insideStart, refr, a, b), a, b }))
    .filter((x) => x.hit)
    .sort((a, b) => a.hit.t - b.hit.t);

  if (!exits.length) {
    return { prism, path: [start, entry.hit], internal: [entry.hit], out: [] };
  }

  const exit = exits[0];
  const outEdge = normalize({ x: exit.b.x - exit.a.x, y: exit.b.y - exit.a.y });
  const normalOut = normalize({ x: -outEdge.y, y: outEdge.x });

  let refrOut = refract(refr, normalOut, nGlass, nAir);
  if (!refrOut) refrOut = refr;
  refrOut = normalize(refrOut);

  const outEnd = {
    x: exit.hit.x + refrOut.x * 540,
    y: exit.hit.y + refrOut.y * 540
  };

  return {
    prism,
    path: [start, entry.hit],
    internal: [entry.hit, exit.hit],
    out: [exit.hit, outEnd]
  };
}

function render(ts) {
  if (autoSweep) {
    const swing = Math.sin(ts * 0.001) * 42;
    angleEl.value = swing.toFixed(0);
    syncLabels();
  }

  drawBackground();

  const baseIndex = Number(indexEl.value);
  const dispersion = Number(dispersionEl.value);
  const beamWidth = Number(widthEl.value);

  const wavelengths = [
    { name: "red", color: "#ff6c6c", off: -dispersion * 0.4 },
    { name: "orange", color: "#ffad5a", off: -dispersion * 0.2 },
    { name: "yellow", color: "#ffe56d", off: 0 },
    { name: "green", color: "#6cff9a", off: dispersion * 0.15 },
    { name: "blue", color: "#6ab2ff", off: dispersion * 0.35 },
    { name: "violet", color: "#c28cff", off: dispersion * 0.5 }
  ];

  const sim = simulateWavelength(baseIndex, 0);

  // Draw prism
  ctx.beginPath();
  ctx.moveTo(sim.prism[0].x, sim.prism[0].y);
  ctx.lineTo(sim.prism[1].x, sim.prism[1].y);
  ctx.lineTo(sim.prism[2].x, sim.prism[2].y);
  ctx.closePath();
  ctx.fillStyle = "rgba(191, 222, 255, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(167, 206, 255, 0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();

  for (const wl of wavelengths) {
    const ray = simulateWavelength(baseIndex, wl.off);
    drawPath(ray.path, wl.color, beamWidth, 0.28);
    drawPath(ray.internal, "rgba(220,240,255,0.4)", Math.max(1, beamWidth * 0.65), 0.55);
    drawPath(ray.out, wl.color, Math.max(1, beamWidth * 0.9), 0.95);
  }

  ctx.fillStyle = "#d5e8ff";
  ctx.font = "12px sans-serif";
  ctx.fillText("Incident beam", 56, canvas.height * 0.48 - 14);
  ctx.fillText("Prism", sim.prism[0].x - 6, sim.prism[0].y - 10);

  requestAnimationFrame(render);
}

for (const el of [angleEl, indexEl, dispersionEl, widthEl]) {
  el.addEventListener("input", syncLabels);
}

document.getElementById("animate").addEventListener("click", () => {
  autoSweep = !autoSweep;
});

syncLabels();
requestAnimationFrame(render);
