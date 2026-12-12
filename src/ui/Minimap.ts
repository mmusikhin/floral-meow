import type { FlowerKind, Point } from '../content/types';
import { stoneOutline } from '../content/stoneShapes';
import { caveBackZ, caveCrystals, caveEndDepth, caveFrontZ, caveOpeningX, caveOpeningZ, caveWallX, caveX } from '../content/cave';
import { ledges, peakRings, terraceOutline } from '../content/mountain';
import { glade, mountain, pipGarden, water, worldBounds, zones } from '../content/world';

export interface Marker { at: Point; type: 'npc' | FlowerKind | 'danger' | 'spent' }
const size = 192, half = size / 2, scale = 6.3;
const [left, right, north, south] = worldBounds;
const meadow = '#526f55', stream = '#5c8790';
const markerColor = { npc: '#fff4dc', blue: '#9daee2', yellow: '#edbc68', pink: '#e5a1b3', danger: '#b76a62', spent: '#b8ab80' };

export class Minimap {
  private readonly context: CanvasRenderingContext2D;
  private readonly terrain = document.createElement('canvas');
  private readonly cavern = document.createElement('canvas');
  private readonly caveScale = 7;
  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is unavailable.');
    this.context = context;
    canvas.width = canvas.height = size;
    this.terrain.width = Math.ceil((right - left) * scale);
    this.terrain.height = Math.ceil((south - north) * scale);
    this.drawTerrain();
    const k = this.caveScale;
    this.cavern.width = size;
    this.cavern.height = Math.ceil((caveFrontZ - caveBackZ) * k);
    const cave = this.cavern.getContext('2d')!;
    cave.setTransform(k, 0, 0, k, half, -caveBackZ * k);
    const wall = caveWallX - caveX;
    cave.fillStyle = '#717e80';
    cave.fillRect(wall, caveBackZ + caveEndDepth / 2, -2 * wall, caveFrontZ - caveBackZ - caveEndDepth);
    cave.fillStyle = '#e9c88b';
    cave.fillRect(caveOpeningX - caveX, caveOpeningZ - 1, caveWallX - caveOpeningX, 2);
    cave.fillStyle = '#dfb1c8';
    for (const { at: [cx, cz] } of caveCrystals) {
      cave.beginPath(); cave.arc(cx - caveX, cz, 0.21, 0, Math.PI * 2); cave.fill();
    }
  }

  private drawTerrain() {
    const ctx = this.terrain.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, -left * scale, -north * scale);
    ctx.fillStyle = stream;
    ctx.fillRect(left, north, right - left, south - north);
    for (let z = water.north + 1; z < water.south; z += 2) {
      ctx.fillStyle = '#7aa3a7'; ctx.fillRect(left, z, right - left, 0.12);
    }
    for (const zone of zones) {
      const [x, right] = zone.bounds;
      ctx.fillStyle = meadow;
      for (const [start, end] of zone.ground) ctx.fillRect(x, start, right - x, end - start);
      if (zone === glade) {
        ctx.fillStyle = '#71845a';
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
      ctx.fillStyle = '#354f42';
      for (const [x, z] of zone.trees) {
        ctx.beginPath(); ctx.arc(x, z, 0.92, 0, Math.PI * 2); ctx.fill();
      }
      for (const obstacle of zone.obstacles) {
        ctx.fillStyle = obstacle.look === 'stone' ? '#c8c8ac' : '#75856a';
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
    const { beds, width, depth } = pipGarden;
    for (const [x, z] of beds) {
      ctx.fillStyle = '#b59268'; ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
      ctx.fillStyle = '#829453'; ctx.fillRect(x - width / 2 + 0.17, z - depth / 2 + 0.17, width - 0.34, depth - 0.34);
    }
  }

  drawCave(x: number, z: number, facing: number) {
    const ctx = this.context, k = this.caveScale;
    ctx.fillStyle = '#394c53'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.cavern, (caveX - x) * k, half - (z - caveBackZ) * k);
    const px = half, py = half;
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - facing);
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(-5, 5);
    ctx.closePath(); ctx.fillStyle = '#fff2cd'; ctx.fill();
    ctx.restore();
  }

  draw(px: number, pz: number, facing: number, markers: Marker[], target: Point | undefined) {
    const ctx = this.context;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = meadow; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = stream;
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
    ctx.fillStyle = '#fff4dc'; ctx.strokeStyle = '#283f34'; ctx.lineWidth = 2.25; ctx.fill(); ctx.stroke(); ctx.restore();
  }
}
