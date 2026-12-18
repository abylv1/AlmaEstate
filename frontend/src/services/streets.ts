// Simplified OpenStreetMap vector extract. 1 unit = 10^-5 degree in Web Mercator.
const merc = (lat: number) => (180 / Math.PI) * Math.asinh(Math.tan((lat * Math.PI) / 180));
const origin = merc(43.25);
const cell = 1000;
type Index = Map<number, number[][]>;
let pending: Promise<Index> | undefined;
export function streets() {
  if (!pending)
    pending = fetch('/city.json')
      .then((r) => r.json())
      .then((rows: number[][]) => {
        const index: Index = new Map();
        for (const path of rows) {
          let x1 = Infinity,
            x2 = -Infinity,
            y1 = Infinity,
            y2 = -Infinity;
          for (let i = 1; i < path.length; i += 2) {
            x1 = Math.min(x1, path[i]);
            x2 = Math.max(x2, path[i]);
            y1 = Math.min(y1, path[i + 1]);
            y2 = Math.max(y2, path[i + 1]);
          }
          for (let x = Math.floor(x1 / cell); x <= Math.floor(x2 / cell); x++)
            for (let y = Math.floor(y1 / cell); y <= Math.floor(y2 / cell); y++) {
              const k = x * 10000 + y;
              if (!index.has(k)) index.set(k, []);
              index.get(k)!.push(path);
            }
        }
        return index;
      });
  return pending;
}
export function draw(canvas: HTMLCanvasElement, index: Index, lat: number, lon: number, wide: number) {
  const ctx = canvas.getContext('2d')!,
    w = canvas.width,
    h = canvas.height;
  const scale = w / wide,
    x = (lon - 76.9) * 1e5 - wide / 2,
    y = (origin - merc(lat)) * 1e5 - h / (2 * scale);
  ctx.fillStyle = '#e5ece8';
  ctx.fillRect(0, 0, w, h);
  const found = new Set<number[]>();
  for (let a = Math.max(-30, Math.floor(x / cell)); a <= Math.min(35, Math.floor((x + wide) / cell)); a++)
    for (
      let b = Math.max(-32, Math.floor(y / cell));
      b <= Math.min(30, Math.floor((y + h / scale) / cell));
      b++
    )
      for (const row of index.get(a * 10000 + b) || []) found.add(row);
  const layers = Array.from({ length: 7 }, () => new Path2D());
  for (const path of found) {
    const layer = layers[path[0]];
    if (path[0] === 3 && wide > 4800) continue;
    layer.moveTo((path[1] - x) * scale, (path[2] - y) * scale);
    for (let j = 3; j < path.length; j += 2) layer.lineTo((path[j] - x) * scale, (path[j + 1] - y) * scale);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = '#bfdfca';
  ctx.fill(layers[0]);
  ctx.fillStyle = '#a4d6e0';
  ctx.fill(layers[1]);
  function line(i: number, color: string, width: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.65, Math.min(26, scale * width));
    ctx.stroke(layers[i]);
  }
  line(2, '#a6d9e6', 10);
  line(3, '#f6f9f7', 6);
  for (const i of [4, 5, 6]) line(i, '#cfdbd6', i === 4 ? 16 : i === 5 ? 24 : 32);
  for (const i of [4, 5, 6]) line(i, '#fff', i === 4 ? 12 : i === 5 ? 19 : 26);
}

type Caption = [number, string, number, number, number];
let textRequest: Promise<Caption[]> | undefined;
export async function labelTile(canvas: HTMLCanvasElement, lat: number, lon: number, z: number) {
  if (z < 10) return;
  textRequest ||= fetch('/labels.json').then((r) => r.json());
  const labels = await textRequest;
  const ctx = canvas.getContext('2d')!,
    k = (canvas.width * 2 ** z) / 36000000;
  const cx = (lon - 76.9) * 1e5,
    cy = (origin - merc(lat)) * 1e5;
  const used = new Set<string>(),
    boxes: number[][] = [];
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,.94)';
  ctx.lineWidth = 5;
  for (const [type, name, x, y, a] of labels) {
    if (
      (type === 0 && z > 12) ||
      (type === 1 && (z < 12 || z > 15)) ||
      (type === 2 && z < 13) ||
      (type === 3 && z < 14) ||
      (type === 4 && z < 15)
    )
      continue;
    const dx = (x - cx) * k + 256,
      dy = (y - cy) * k + 256;
    if (dx < 18 || dx > 494 || dy < 18 || dy > 494 || used.has(name)) continue;
    ctx.font = type < 2 ? 'bold 24px Arial' : '21px Arial';
    const width = ctx.measureText(name).width;
    const w = (Math.abs(Math.cos(a)) * width) / 2 + 18,
      h = (Math.abs(Math.sin(a)) * width) / 2 + 18;
    if (
      dx < w ||
      dx + w > 512 ||
      dy < h ||
      dy + h > 512 ||
      boxes.some(([xx, yy, ww, hh]) => Math.abs(dx - xx) < ww + w + 16 && Math.abs(dy - yy) < hh + h + 16)
    )
      continue;
    boxes.push([dx, dy, w, h]);
    used.add(name);
    ctx.fillStyle = type < 2 ? '#456a66' : '#627b75';
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(a);
    ctx.strokeText(name, 0, 0);
    ctx.fillText(name, 0, 0);
    ctx.restore();
    if (used.size >= 5) break;
  }
  ctx.restore();
}
