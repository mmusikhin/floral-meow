import type { FlowerKind, Point } from '../content/types';
import { stoneOutline } from '../content/stoneShapes';
import { caveBackZ, caveCrystals, caveExit, caveEndDepth, caveFrontZ, caveOpeningX, caveOpeningZ, caveWallX, caveX } from '../content/cave';
import { ledges, peakRings, terraceOutline } from '../content/mountain';
import { glade, mountain, pipGarden, water, worldBounds, zones } from '../content/world';

export interface Marker { at: Point; type: 'npc' | FlowerKind | 'danger' | 'spent' }
const size = 192, half = size / 2, scale = 6.3, density = 1.25;
const [left, right, north, south] = worldBounds;
const meadow = '#bcd18e', stream = '#78b9be';
const markerColor = { npc: '#ffd36e', blue: '#899bef', yellow: '#ffd159', pink: '#f48aaa', danger: '#c75b48', spent: '#afa680' };

export class Minimap {
  private readonly context: CanvasRenderingContext2D;
  private readonly terrain = document.createElement('canvas');
  private readonly cavern = document.createElement('canvas');
  private readonly caveScale = 7;
  private lastDraw?: { x: number; z: number; facing: number; markers?: readonly Marker[]; target?: Point };
  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is unavailable.');
    this.context = context;
    canvas.width = canvas.height = size * density;
    context.scale(density, density);
    this.terrain.width = Math.ceil((right - left) * scale * density);
    this.terrain.height = Math.ceil((south - north) * scale * density);
    this.drawTerrain();
    const k = this.caveScale;
    this.cavern.width = size;
    this.cavern.height = Math.ceil((caveFrontZ - caveBackZ) * k);
    const cave = this.cavern.getContext('2d')!;
    cave.setTransform(k, 0, 0, k, half, -caveBackZ * k);
    const wall = caveWallX - caveX;
    cave.fillStyle = '#847994';
    cave.fillRect(wall, caveBackZ + caveEndDepth / 2, -2 * wall, caveFrontZ - caveBackZ - caveEndDepth);
    cave.fillStyle = '#e9c88b';
    cave.fillRect(caveOpeningX - caveX, caveOpeningZ - 1, caveWallX - caveOpeningX, 2);
    cave.fillStyle = '#ffd2de';
    for (const { at: [cx, cz] } of caveCrystals) {
      cave.beginPath(); cave.arc(cx - caveX, cz, 0.21, 0, Math.PI * 2); cave.fill();
    }
  }

  private drawTerrain() {
    const ctx = this.terrain.getContext('2d')!;
    ctx.scale(scale * density, scale * density);
    ctx.translate(-left, -north);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = stream;
    ctx.fillRect(left, north, right - left, south - north);
    ctx.strokeStyle = '#c9ebe1'; ctx.lineWidth = 0.19;
    for (let z = water.north + 1; z < water.south; z += 2.8) {
      for (let x = left + 4 * Math.sin(z); x < right; x += 6.5) {
        ctx.beginPath(); ctx.moveTo(x, z);
        ctx.quadraticCurveTo(x + 0.5, z + 0.34, x + 1, z);
        ctx.quadraticCurveTo(x + 1.5, z + 0.34, x + 2, z); ctx.stroke();
      }
    }
    for (const zone of zones) {
      const [x, right] = zone.bounds;
      ctx.fillStyle = meadow;
      for (const [start, end] of zone.ground) {
        ctx.fillStyle = '#f6dfad'; ctx.fillRect(x, start, right - x, end - start);
        ctx.fillStyle = meadow; ctx.fillRect(x, start + 0.52, right - x, end - start - 1.04);
      }
      if (zone === glade) {
        ctx.fillStyle = '#b1c984';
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
      for (const path of zone.paths) {
        ctx.beginPath(); path.forEach(([x, z], index) => index ? ctx.lineTo(x, z) : ctx.moveTo(x, z));
        ctx.strokeStyle = '#bea56b'; ctx.lineWidth = 1.74; ctx.stroke();
        ctx.strokeStyle = '#ffecb6'; ctx.lineWidth = 1.36; ctx.stroke();
      }
      for (const [x, z] of zone.trees) {
        ctx.fillStyle = '#897345'; ctx.fillRect(x - 0.19, z, 0.38, 0.85);
        ctx.beginPath(); ctx.moveTo(x, z - 1.65);
        ctx.bezierCurveTo(x + 0.46, z - 1.65, x + 1.26, z - 0.46, x + 0.94, z + 0.11);
        ctx.quadraticCurveTo(x, z + 0.76, x - 0.94, z + 0.11);
        ctx.bezierCurveTo(x - 1.26, z - 0.46, x - 0.46, z - 1.65, x, z - 1.65);
        ctx.fillStyle = '#559771'; ctx.fill(); ctx.strokeStyle = '#35624d'; ctx.lineWidth = 0.24; ctx.stroke();
        ctx.beginPath(); ctx.arc(x - 0.26, z - 0.75, 0.33, 0, Math.PI * 2);
        ctx.fillStyle = '#a5c977'; ctx.fill();
      }
      for (const obstacle of zone.obstacles) {
        ctx.fillStyle = obstacle.look === 'stone' ? '#f5e5c4' : '#958866';
        ctx.beginPath();
        if (obstacle.look === 'stone') {
          const [x, z] = obstacle.at;
          for (const [i, [dx, dz]] of stoneOutline(obstacle).entries()) {
            if (i === 0) ctx.moveTo(x + dx, z + dz);
            else ctx.lineTo(x + dx, z + dz);
          }
          ctx.closePath();
        } else ctx.ellipse(...obstacle.at, obstacle.size[0] / 2, obstacle.size[2] / 2, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.strokeStyle = '#7c765b'; ctx.lineWidth = 0.13; ctx.stroke();
      }
    }
    const { beds, width, depth } = pipGarden;
    for (const [x, z] of beds) {
      ctx.fillStyle = '#b59268'; ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
      ctx.fillStyle = '#829453'; ctx.fillRect(x - width / 2 + 0.17, z - depth / 2 + 0.17, width - 0.34, depth - 0.34);
    }
  }

  // Marker positions come from the world data. A plant can change type while the player stands still.
  private needsDraw(x: number, z: number, facing: number, markers?: readonly Marker[], target?: Point) {
    const last = this.lastDraw;
    if (last && last.x === x && last.z === z && last.facing === facing && last.target === target) {
      const previous = last.markers;
      if (markers === previous || (markers && previous && markers.length === previous.length &&
        markers.every((marker, i) => marker.at === previous[i].at && marker.type === previous[i].type))) return false;
    }
    this.lastDraw = { x, z, facing, markers, target };
    return true;
  }

  drawCave(x: number, z: number, facing: number) {
    if (!this.needsDraw(x, z, facing)) return;
    const ctx = this.context, k = this.caveScale;
    ctx.fillStyle = '#394c53'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.cavern, (caveX - x) * k, half - (z - caveBackZ) * k);
    this.goal((caveExit[0] - x) * k, (caveExit[1] - z) * k);
    this.player(facing);
  }

  private player(facing: number) {
    const ctx = this.context;
    ctx.save(); ctx.translate(half, half);
    ctx.lineJoin = 'round'; ctx.lineWidth = 2.2; ctx.strokeStyle = '#563c2b';
    ctx.save(); ctx.rotate(Math.PI - facing);
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(6, -8); ctx.lineTo(-6, -8);
    ctx.closePath(); ctx.fillStyle = '#f87953'; ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-10, -1); ctx.lineTo(-9, -10); ctx.lineTo(-4, -6);
    ctx.quadraticCurveTo(0, -7, 4, -6); ctx.lineTo(9, -10); ctx.lineTo(10, -1);
    ctx.bezierCurveTo(12, 12, -12, 12, -10, -1);
    ctx.fillStyle = '#fff6db'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#51372b';
    for (const x of [-4, 4]) { ctx.beginPath(); ctx.arc(x, 1, 1.55, 0, 2 * Math.PI); ctx.fill(); }
    ctx.restore();
  }

  draw(px: number, pz: number, facing: number, markers: readonly Marker[], target: Point | undefined) {
    if (!this.needsDraw(px, pz, facing, markers, target)) return;
    const ctx = this.context;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = meadow; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = stream;
    ctx.fillRect(0, half + (water.north - pz) * scale, size, (water.south - water.north) * scale);
    ctx.drawImage(this.terrain, half - (px - left) * scale, half - (pz - north) * scale,
      this.terrain.width / density, this.terrain.height / density);

    for (const { at, type } of markers) {
      ctx.beginPath(); ctx.arc(half + (at[0] - px) * scale, half + (at[1] - pz) * scale, type === 'npc' ? 5 : type === 'danger' || type === 'spent' ? 3.8 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = markerColor[type];
      ctx.fill(); ctx.lineWidth = 1.7; ctx.strokeStyle = '#574531'; ctx.stroke();
    }
    if (target) this.goal((target[0] - px) * scale, (target[1] - pz) * scale);
    this.player(facing);
  }

  private goal(dx: number, dy: number) {
    const ctx = this.context;
    // The north badge covers part of the top edge, particularly on narrow screens.
    const inset = 17 + (dy < 0 ? Math.max(0, 17 - 32 * Math.abs(dx / dy)) : 0);
    const clamped = Math.min(1, (half - inset) / Math.max(1, Math.abs(dx), Math.abs(dy)));
    ctx.save(); ctx.translate(half + dx * clamped, half + dy * clamped);
    ctx.strokeStyle = '#6f452d'; ctx.fillStyle = '#ffcc5a'; ctx.lineJoin = 'round';
    if (clamped < 1) {
      ctx.rotate(Math.atan2(dy, dx));
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-5, 8); ctx.lineTo(-5, -8); ctx.closePath();
      ctx.fill(); ctx.lineWidth = 2.2; ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, 2 * Math.PI); ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = '#fffbdb'; ctx.lineWidth = 2.2; ctx.stroke();
    }
    ctx.restore();
  }
}
