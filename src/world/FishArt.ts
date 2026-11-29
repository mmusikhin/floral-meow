import type { Fish } from '../content/fish';

export const fishArtWidth = 168;
export const fishArtHeight = 86;
type Point = readonly [number, number];
type Section = readonly [x: number, top: number, bottom: number];
export const eelCurl: Point[] = [[125, 34], [143, 38], [151, 46], [151, 56], [141, 64],
  [127, 67], [109, 69], [118, 62], [134, 58], [142, 52], [135, 45], [125, 43]];

export function fishSections(fish: Fish): Section[] {
  if (fish.form === 'eel') return [
    [13, 51, 53], [19, 44, 59], [29, 38, 61], [43, 32, 59], [59, 27, 54],
    [75, 25, 48], [92, 25, 45], [110, 28, 46], [127, 35, 51], [139, 44, 55],
  ];
  const profile: Section[] = [[10, 44, 47], [15, 37, 53], [26, 30, 59], [41, 23, 65],
    [56, 22, 65], [71, 25, 62], [85, 30, 57], [97, 36, 53], [108, 39, 49], [112, 43, 46]];
  return profile.map(([x, top, bottom]) => [x, 44 + (top - 44) * fish.depth, 44 + (bottom - 44) * fish.depth]);
}

export function fishFins(fish: Fish): { tail: Point[]; fins: Point[][] } {
  if (fish.form === 'eel') return {
    tail: [[125, 34], [151, 39], [156, 48], [153, 61], [137, 71], [112, 72], [95, 83],
      [101, 67], [117, 61], [134, 59], [141, 52], [136, 46]],
    fins: [[[43, 37], [54, 19], [66, 14], [60, 27], [76, 11], [94, 11], [88, 25],
      [108, 17], [129, 23], [123, 32], [144, 30], [148, 43], [122, 37], [81, 36]],
    [[50, 51], [58, 65], [79, 70], [71, 54], [62, 51]]],
  };
  const ornate = fish.form === 'veil', broad = fish.form === 'fan';
  const tail: Point[] = ornate
    ? [[103, 44], [119, 21], [140, 9], [160, 10], [153, 23], [149, 35], [137, 43],
      [153, 51], [153, 63], [162, 77], [140, 77], [124, 67], [104, 52]]
    : broad ? [[99, 45], [126, 17], [147, 17], [147, 33], [156, 47], [149, 64], [141, 74], [119, 60], [99, 49]]
      : [[102, 41], [125, 26], [151, 14], [153, 20], [145, 43], [152, 66], [151, 72], [128, 62], [103, 50]];
  return { tail, fins: [
    [[40, 30], [49, 14], [60, ornate ? 2 : broad ? 9 : 8], [71, 11], [86, 16], [90, 24], [76, 32]],
    [[67, 58], [76, ornate ? 77 : 71], [92, 72], [91, 60], [85, 53]],
    [[49, 51], [52, 66], [64, ornate ? 81 : 74], [70, 73], [65, 59], [56, 52]],
  ] };
}

function rounded(ctx: CanvasRenderingContext2D, points: readonly Point[]) {
  const [lx, ly] = points[points.length - 1], [fx, fy] = points[0];
  ctx.beginPath(); ctx.moveTo((lx + fx) / 2, (ly + fy) / 2);
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  });
  ctx.closePath();
}

function spot(g: CanvasRenderingContext2D, x: number, y: number, sx: number, sy: number, angle = 0) {
  g.beginPath(); g.ellipse(x, y, sx, sy, angle, 0, Math.PI * 2); g.fill();
}

function fin(g: CanvasRenderingContext2D, points: Point[], fish: Fish, tail = false) {
  const gradient = g.createLinearGradient(38, 15, 153, 72);
  gradient.addColorStop(0, fish.fins); gradient.addColorStop(0.60, fish.finLight); gradient.addColorStop(1, fish.fins);
  rounded(g, points); g.fillStyle = gradient; g.fill();
  g.save(); g.clip();
  const [x, y] = points[0];
  g.globalAlpha = 0.28; g.strokeStyle = fish.back; g.lineWidth = 1.7;
  points.slice(1, -1).forEach(([tx, ty], i) => {
    if (!tail && i % 2) return;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo((x + tx) / 2, (y + ty) / 2 - 4, tx, ty); g.stroke();
  });
  g.restore();
}

function markings(g: CanvasRenderingContext2D, fish: Fish) {
  g.fillStyle = fish.ink;
  const spots = [[45, 31, 4, 2.7], [60, 30, 4, 2.6], [76, 34, 3.6, 2.7],
    [51, 43, 3.7, 3.1], [65, 44, 3.5, 2.9], [82, 44, 2.9, 2.6], [94, 42, 2.8, 2.0]];
  if (fish.pattern === 'bands') {
    for (let i = 0; i < 5; i++) spot(g, 46 + i * 10.5, 31, 4.0, 22 - i * 1.7, -0.20);
  } else if (fish.pattern === 'koi' || fish.pattern === 'roan') {
    for (const [i, [x, y, sx]] of spots.entries()) {
      spot(g, x, y - 2, sx + 3, fish.pattern === 'koi' ? 4.9 : 3.8, i * 0.4);
      spot(g, x + 2, y + 3, sx, 4.6, 0.28);
    }
  } else if (fish.pattern === 'scales') {
    g.globalAlpha = 0.62;
    for (let col = 0; col < 5; col++) for (let row = 0; row < 4; row++) {
      g.strokeStyle = row % 2 ? fish.finLight : fish.ink; g.lineWidth = 2.6;
      const x = 44 + col * 10 + row % 2 * 5, y = 33 + row * 7;
      g.beginPath(); g.arc(x, y, 5.1 - col * 0.33, -1.05, 1.02); g.stroke();
    }
    g.globalAlpha = 1;
  } else if (fish.pattern === 'stars') {
    g.strokeStyle = fish.ink; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(54, 35); g.quadraticCurveTo(106, 26, 135, 43); g.stroke();
    for (const [x, y, size] of [[60, 38, 5], [78, 41, 3], [92, 32, 5], [103, 39, 2], [119, 37, 4]]) {
      g.beginPath(); g.moveTo(x - size, y); g.quadraticCurveTo(x - 1, y - 1, x, y - size);
      g.quadraticCurveTo(x + 1, y - 1, x + size, y); g.quadraticCurveTo(x + 1, y + 1, x, y + size);
      g.quadraticCurveTo(x - 1, y + 1, x - size, y); g.fill();
    }
  } else {
    if (fish.pattern === 'stripe') {
      g.strokeStyle = fish.fins; g.lineWidth = 5;
      g.beginPath(); g.moveTo(38, 45); g.quadraticCurveTo(73, 49, 107, 44); g.stroke();
    }
    for (const [i, [x, y, sx, sy]] of spots.entries()) {
      if (fish.pattern === 'opal') {
        g.fillStyle = i % 2 ? fish.ink : '#9edbf0';
        spot(g, x - 3, y + (i % 3) * 4, sx + 2.0, sy + 1.0, -0.28);
      } else {
        g.globalAlpha = i < 3 ? 0.82 : 0.53;
        spot(g, x, y - (fish.pattern === 'stripe' ? 4 : 0), sx, sy, 0.19);
      }
    }
    g.globalAlpha = 1;
  }
}

function fishBarbels(g: CanvasRenderingContext2D, fish: Fish) {
  if (!('barbels' in fish)) return;
  const y = fish.form === 'eel' ? 56 : 49;
  g.strokeStyle = fish.fins; g.lineWidth = 1.6; g.lineCap = 'round';
  for (let i = 0; i < (fish.form === 'eel' ? 2 : 3); i++) {
    g.beginPath(); g.moveTo(15 + i * 3, y - 1); g.quadraticCurveTo(8 + i * 4, y + 3, 4 + i * 8, y + 9 + i * 2); g.stroke();
  }
}

export function drawFish(canvas: HTMLCanvasElement, fish: Fish, bodyOnly = false) {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(canvas.width / fishArtWidth, 0, 0, canvas.height / fishArtHeight, 0, 0);
  g.clearRect(0, 0, fishArtWidth, fishArtHeight);
  const sections = fishSections(fish), { tail, fins } = fishFins(fish);
  if (!bodyOnly) {
    fin(g, tail, fish, true);
    if (fish.form === 'eel') {
      const curl = g.createLinearGradient(130, 38, 137, 68);
      curl.addColorStop(0, fish.back); curl.addColorStop(1, fish.tint);
      rounded(g, eelCurl); g.fillStyle = curl; g.fill();
    }
    fins.slice(0, -1).forEach(points => fin(g, points, fish));
  }
  const outline = sections.map(([x, top]): Point => [x, top]).concat(sections.slice().reverse().map(([x, , bottom]) => [x, bottom]));
  const gradient = g.createLinearGradient(0, 21, 0, 67);
  gradient.addColorStop(0, fish.back); gradient.addColorStop(0.47, fish.tint); gradient.addColorStop(1, fish.belly);
  if (bodyOnly) {
    // The model supplies the silhouette. Paint to the edges so UV filtering cannot pick up transparency.
    g.fillStyle = gradient; g.fillRect(0, 0, fishArtWidth, fishArtHeight);
  } else {
    rounded(g, outline); g.fillStyle = gradient; g.fill();
  }
  g.save();
  if (!bodyOnly) g.clip();
  markings(g, fish);
  g.restore();
  if (!bodyOnly) { fin(g, fins[fins.length - 1], fish); fishBarbels(g, fish); }
  const eel = fish.form === 'eel', ex = 30, ey = eel ? 50 : 40;
  g.beginPath(); g.moveTo(ex + 6, ey - 9); g.quadraticCurveTo(ex + 14, ey + 3, ex + 5, ey + 10);
  g.strokeStyle = fish.back; g.globalAlpha = 0.45; g.lineWidth = 1.3; g.stroke();
  g.globalAlpha = 1;
  g.fillStyle = eel ? '#d999ed' : '#592b1e'; spot(g, ex, ey, 3.5, 4.1);
  g.fillStyle = '#fff1cf'; g.globalAlpha = 0.7; spot(g, ex - 1.0, ey - 1.3, 0.9, 1.0);
  g.globalAlpha = 1;
}
