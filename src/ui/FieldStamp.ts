import type { Animal } from '../content/types';

// Draw once when a page opens. The same ink and petal shapes appear on the title and field notes.
export function drawFieldStamp(canvas: HTMLCanvasElement, animal: Animal | 'cat') {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ink = '#594a41', cream = '#fff1d2';
  const coat = { cat: '#b7a09c', fox: '#dd9466', rabbit: '#dfcfbb', squirrel: '#c79471' }[animal];
  ctx.save();
  ctx.scale(canvas.width / 80, canvas.height / 80);
  const oval = (x: number, y: number, rx: number, ry: number, angle: number, fill: string) => {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  };
  for (const sign of [-1, 1]) {
    ctx.save(); ctx.translate(40 + sign * 15, 35); ctx.scale(sign, 1);
    ctx.beginPath(); ctx.moveTo(-8, 1);
    if (animal === 'rabbit') ctx.bezierCurveTo(-8, -31, 5, -42, 8, -25);
    else ctx.quadraticCurveTo(8, -26, 12, -20);
    ctx.quadraticCurveTo(16, 1, 7, 9); ctx.closePath(); ctx.fillStyle = coat; ctx.fill();
    oval(4, -7, 3.2, animal === 'rabbit' ? 13 : 7, .23, '#ce9690'); ctx.restore();
  }
  oval(40, 43, 26, 20, 0, coat);
  for (const sign of [-1, 1]) {
    oval(40 + sign * 8, 50, 11, 7, sign * -.19, cream);
    oval(40 + sign * 11, 42, 2.4, 3.3, 0, ink);
    oval(40 + sign * 11 - .5, 41, .8, .8, 0, '#fff');
    oval(40 + sign * 18, 48, 4, 2, 0, '#d99f91');
  }
  oval(40, 47, 3, 2, 0, ink);
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5;
    oval(18 + Math.sin(a) * 4.7, 31 + Math.cos(a) * 4.7, 3.5, 4.8, -a, '#fff3d4');
  }
  oval(18, 31, 3.2, 3.2, 0, '#dbad5e');
  ctx.restore();
}
