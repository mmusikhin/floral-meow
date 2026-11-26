import type { Point } from '../content/types';
import { gate, water, zones } from '../content/world';

interface Marker { at: Point; type: 'npc' | 'blue' | 'yellow' }
const size = 192, half = size / 2, scale = 6.3;
const [left, right, , south] = zones[0].bounds;
const north = Math.min(...zones.map(zone => zone.bounds[2]));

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
      ctx.fillStyle = zone.id === 'meadow' ? '#9dba7d' : '#87ae86';
      for (const [start, end] of zone.ground) ctx.fillRect(x, start, right - x, end - start);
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
        ctx.beginPath(); ctx.ellipse(...obstacle.at, obstacle.size[0] / 2, obstacle.size[2] / 2, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.strokeStyle = '#968263'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(left, gate.z); ctx.lineTo(-gate.halfWidth, gate.z);
    ctx.moveTo(gate.halfWidth, gate.z); ctx.lineTo(right, gate.z); ctx.stroke();
  }

  draw(px: number, pz: number, facing: number, markers: Marker[], target: Point | undefined, open: boolean) {
    const ctx = this.context;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#799874'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.terrain, half - (px - left) * scale, half - (pz - north) * scale);
    if (!open) {
      ctx.strokeStyle = '#986c51'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(half + (-gate.halfWidth - px) * scale, half + (gate.z - pz) * scale);
      ctx.lineTo(half + (gate.halfWidth - px) * scale, half + (gate.z - pz) * scale); ctx.stroke();
    }
    for (const { at, type } of markers) {
      ctx.beginPath(); ctx.arc(half + (at[0] - px) * scale, half + (at[1] - pz) * scale, type === 'npc' ? 5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = type === 'npc' ? '#f8deb2' : type === 'blue' ? '#638de1' : '#f1bd53';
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
