import type { FlowerKind, Point } from '../content/types';
import { stoneOutline } from '../content/stoneShapes';
import { caveCrystals, caveExit, caveX } from '../content/cave';
import { ledges, peakRings, terraceOutline } from '../content/mountain';
import { glade, mountain, water, worldBounds, zones } from '../content/world';

export interface Marker { at: Point; type: 'npc' | FlowerKind | 'danger' | 'spent' }
const size = 192, half = size / 2, scale = 6.3;
const [left, right, north, south] = worldBounds;
const markerColor = { npc: '#f8deb2', blue: '#638de1', yellow: '#f1bd53', pink: '#f196b6', danger: '#b86b62', spent: '#dbc691' };

export class Minimap {
  private readonly context: CanvasRenderingContext2D;
  private readonly terrain = document.createElement('canvas');
  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is unavailable.');
    this.context = context;
    canvas.width = canvas.height = size;
    this.terrain.width = Math.ceil((right - left) * scale);
    this.terrain.height = Math.ceil((south - north) * scale);
    this.drawTerrain();
  }

  private drawTerrain() {
    const ctx = this.terrain.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, -left * scale, -north * scale);
    ctx.fillStyle = '#82acaf';
    ctx.fillRect(left, north, right - left, south - north);
    for (let z = water.north + 1; z < water.south; z += 2) {
      ctx.fillStyle = '#94bec0'; ctx.fillRect(left, z, right - left, 0.12);
    }
    for (const zone of zones) {
      const [x, right] = zone.bounds;
      ctx.fillStyle = '#87ae86';
      for (const [start, end] of zone.ground) ctx.fillRect(x, start, right - x, end - start);
      if (zone === glade) {
        ctx.fillStyle = '#a8b678';
        ctx.fillRect(x, zone.bounds[2], right - x, zone.bounds[3] - zone.bounds[2]);
      }
      if (zone === mountain) {
        const contour = (outline: Point[], color: string) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          outline.forEach(([x, z], i) => i ? ctx.lineTo(x, z) : ctx.moveTo(x, z));
          ctx.closePath(); ctx.fill();
        };
        peakRings.forEach((ring, i) => contour(terraceOutline(ring),
          ['#768f73', '#809879', '#8d9d83', '#a4aa8c', '#bfb799', '#b8b199', '#c9bf9f', '#d6c8a4'][i]));
        ledges.forEach((ledge, i) => contour(terraceOutline(ledge, true), i < 3 ? '#b3ae88' : '#c9bd9b'));
      }
      ctx.strokeStyle = '#dfcda1'; ctx.lineWidth = 1.55; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (const path of zone.paths) {
        ctx.beginPath(); path.forEach(([x, z], index) => index ? ctx.lineTo(x, z) : ctx.moveTo(x, z)); ctx.stroke();
      }
      ctx.fillStyle = '#72905e';
      for (const [x, z] of zone.trees) {
        ctx.beginPath(); ctx.arc(x, z, 0.92, 0, Math.PI * 2); ctx.fill();
      }
      for (const obstacle of zone.obstacles) {
        ctx.fillStyle = obstacle.look === 'stone' ? '#c8c8ac' : '#819370';
        ctx.beginPath();
        if (obstacle.look === 'stone') {
          const [x, z] = obstacle.at;
          for (const [i, [dx, dz]] of stoneOutline(obstacle).entries()) {
            if (i === 0) ctx.moveTo(x + dx, z + dz);
            else ctx.lineTo(x + dx, z + dz);
          }
          ctx.closePath();
        } else ctx.ellipse(...obstacle.at, obstacle.size[0] / 2, obstacle.size[2] / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

  }

  drawCave(x: number, z: number, facing: number) {
    const ctx = this.context, ratio = 4.05;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#445260'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#707b7a'; ctx.fillRect(half - 5.5 * ratio, 17, 11 * ratio, 157);
    ctx.fillStyle = '#e1b0e6';
    for (const { at: [cx, cz] } of caveCrystals) {
      const col = half + (cx - caveX) * ratio, row = 22 + (cz - caveExit[1]) * ratio;
      ctx.beginPath();
      ctx.moveTo(col, row - 2.7); ctx.lineTo(col + 2, row); ctx.lineTo(col, row + 2.7); ctx.lineTo(col - 2, row);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#efd99c'; ctx.fillRect(half - 6, 18, 12, 5);
    const px = half + (x - caveX) * ratio, py = 22 + (z - caveExit[1]) * ratio;
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - facing);
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(-5, 5);
    ctx.closePath(); ctx.fillStyle = '#fff2cd'; ctx.fill();
    ctx.restore();
  }

  draw(px: number, pz: number, facing: number, markers: Marker[], target: Point | undefined) {
    const ctx = this.context;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#87ae86'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#82acaf';
    ctx.fillRect(0, half + (water.north - pz) * scale, size, (water.south - water.north) * scale);
    ctx.drawImage(this.terrain, half - (px - left) * scale, half - (pz - north) * scale);

    for (const { at, type } of markers) {
      ctx.beginPath(); ctx.arc(half + (at[0] - px) * scale, half + (at[1] - pz) * scale, type === 'npc' ? 5 : type === 'danger' || type === 'spent' ? 3.8 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = markerColor[type];
      ctx.fill(); ctx.lineWidth = 1.7; ctx.strokeStyle = '#f8f0d7'; ctx.stroke();
    }
    if (target) {
      const dx = (target[0] - px) * scale, dy = (target[1] - pz) * scale;
      const radius = Math.hypot(dx, dy);
      const clamped = Math.min(1, (half - 12) / (radius || 1));
      ctx.save(); ctx.translate(half + dx * clamped, half + dy * clamped);
      ctx.rotate(Math.PI / 4); ctx.strokeStyle = '#fffbdb'; ctx.fillStyle = '#e7af56';
      if (clamped < 1) ctx.fillRect(-4, -4, 8, 8);
      ctx.lineWidth = 1.8; ctx.strokeRect(-7, -7, 14, 14); ctx.restore();
    }
    ctx.save(); ctx.translate(half, half); ctx.rotate(Math.PI - facing);
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(6, 6); ctx.lineTo(0, 3.5); ctx.lineTo(-6, 6); ctx.closePath();
    ctx.fillStyle = '#274c3d'; ctx.strokeStyle = '#fef4dc'; ctx.lineWidth = 2.25; ctx.fill(); ctx.stroke(); ctx.restore();
  }
}
