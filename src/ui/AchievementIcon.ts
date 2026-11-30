import type { Achievement } from '../content/achievements';

export function drawAchievementIcon(canvas: HTMLCanvasElement, achievement: Achievement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(canvas.width / 48, canvas.height / 48);
  ctx.lineCap = 'round';
  const polygon = (color: string, ...points: [number, number][]) => {
    ctx.beginPath();
    points.forEach(([x, y], index) => index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  };
  const oval = (color: string, x: number, y: number, rx: number, ry: number, angle = 0) => {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
  };
  const stroke = (color: string, width: number, x: number, y: number, endX: number, endY: number) => {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(endX, endY);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  };
  const glint = (x: number, y: number, size: number) => {
    const notch = size * 0.27;
    polygon('#ffe3a1', [x, y - size], [x + notch, y - notch], [x + size, y], [x + notch, y + notch],
      [x, y + size], [x - notch, y + notch], [x - size, y], [x - notch, y - notch]);
  };

  switch (achievement) {
    case 'clean-river':
      ctx.translate(-1, 1);
      oval('#dda25d', 24, 29, 10.5, 7.8, -0.12);
      oval('#f3c781', 24, 27.7, 9.8, 7.3, -0.12);
      oval('#ebba75', 12, 22, 3.4, 4.7, -0.52);
      oval('#ffdfa4', 18.2, 14.8, 3.55, 5.0, -0.25);
      oval('#ffdfa4', 26.7, 13.7, 3.65, 5.1, 0.18);
      oval('#efc17c', 34.1, 19.3, 3.4, 4.5, 0.56);
      glint(39, 10, 3.7);
      break;
    case 'clean-glade':
      stroke('#9bb77c', 2.3, 13, 19, 28, 40);
      stroke('#9bb77c', 2.3, 34, 19, 21, 40);
      stroke('#c2cd88', 2.3, 24, 13, 24, 40);
      oval('#739b63', 15, 31, 5.7, 2.7, 0.56);
      oval('#98af72', 32, 30, 6, 2.6, -0.65);
      polygon('#e8a58d', [19, 32], [29, 33], [28, 36], [19, 35]);
      for (const [x, y, shade] of [[12, 18, '#9bcce4'], [34, 17, '#b8b6ed'], [23, 11, '#f1aebd']] as const) {
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * 2 / 5;
          oval(shade, x + 3.8 * Math.sin(a), y + 3.8 * Math.cos(a), 3.1, 3.7, -a);
        }
        oval('#ffe09c', x, y, 2.6, 2.6);
      }
      break;
    case 'summit':
      oval('#f2bf75', 32, 13, 5.1, 5.1);
      polygon('#88aba0', [6, 35], [19, 13], [29, 26], [34, 22], [42, 35]);
      polygon('#557d76', [19, 13], [29, 26], [34, 22], [42, 35], [24, 35], [16, 26]);
      polygon('#f7e6c1', [13, 22], [19, 13], [26, 22], [22, 21], [19, 25], [17, 21]);
      stroke('#aec9ac', 1.3, 10, 38, 34, 38);
      break;
    case 'clean-cave':
      polygon('#8986be', [9, 29], [12, 17], [19, 21], [23, 37], [17, 40]);
      polygon('#7874a5', [25, 37], [29, 21], [38, 18], [39, 28], [32, 39]);
      polygon('#b8a7e3', [18, 19], [24, 9], [31, 18], [29, 36], [24, 40], [20, 36]);
      polygon('#e3d4f6', [18, 19], [24, 9], [24, 40], [20, 36]);
      polygon('#a49cd0', [24, 40], [26, 21], [31, 18], [29, 36]);
      glint(35, 11, 4.3);
      break;
    case 'story-complete':
      stroke('#9bb77c', 2.7, 24, 39, 14, 23);
      stroke('#9bb77c', 2.7, 24, 39, 34, 23);
      stroke('#c5cf8f', 2.9, 24, 39, 24, 15);
      oval('#9bb77c', 19, 32, 4.7, 2.3, 0.58);
      oval('#9bb77c', 29, 32, 4.7, 2.3, -0.58);
      for (const [x, y, color] of [[13, 20, '#edc370'], [24, 13, '#f3a8b8'], [35, 20, '#9eb9e2']] as const) {
        for (let petal = 0; petal < 5; petal++) {
          const angle = petal * Math.PI * 2 / 5;
          oval(color, x + Math.sin(angle) * 3.8, y + Math.cos(angle) * 3.8, 3.0, 2.9);
        }
        oval('#fff0c8', x, y, 2.3, 2.3);
      }
      glint(40, 9, 3.1);
      break;
    case 'first-fish':
    case 'legendary-fish': {
      const legendary = achievement === 'legendary-fish';
      const fin = legendary ? '#d591b5' : '#6dafa8';
      ctx.translate(24, 24); ctx.rotate(-0.25); ctx.translate(-24, -24);
      polygon(fin, [29, 23], [41, 16], [38, 24], [42, 31], [29, 27]);
      polygon(fin, [13, 21], [22, 13], [30, 22]);
      oval(legendary ? '#e1a056' : '#90c8bb', 21, 24, 13, 7.7);
      oval(legendary ? '#f7c883' : '#b8ddc8', 19, 26, 10.3, 5.2);
      polygon(fin, [18, 25], [24, 25], [22, 31]);
      oval('#30473e', 13.6, 23, 1.55, 1.55);
      glint(legendary ? 33 : 30, 10, legendary ? 5.3 : 3.2);
      if (legendary) glint(9, 13, 3.1);
      break;
    }
  }
}
