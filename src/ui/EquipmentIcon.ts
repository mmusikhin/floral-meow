import type { Gift } from '../content/equipment';

export function drawEquipment(canvas: HTMLCanvasElement, item?: Gift | null) {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!item) return;
  g.save();
  g.scale(canvas.width / 48, canvas.height / 48);
  g.lineWidth = 1.75;
  g.lineJoin = g.lineCap = 'round';
  const shape = (fill: string, edge: string, points: number[][]) => {
    g.beginPath();
    points.forEach(([x, y], index) => index === 0 ? g.moveTo(x, y) : g.lineTo(x, y));
    g.closePath(); g.fillStyle = fill; g.strokeStyle = edge; g.fill(); g.stroke();
  };
  const dot = (fill: string, x: number, y: number, radius: number) => {
    g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2);
    g.fillStyle = fill; g.fill();
  };
  const line = (color: string, width: number, x: number, y: number, toX: number, toY: number) => {
    g.beginPath(); g.moveTo(x, y); g.lineTo(toX, toY);
    g.lineWidth = width; g.strokeStyle = color; g.stroke();
  };
  const wood = '#704831';
  switch (item) {
    case 'frog': {
      const ink = '#4c4932';
      const oval = (fill: string, x: number, y: number, w: number, h: number, edge = false) => {
        g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        g.fillStyle = fill; g.fill();
        if (edge) { g.strokeStyle = ink; g.stroke(); }
      };
      for (const x of [10, 38]) oval('#93bd4a', x, 32, 7, 6, true);
      const leaf = '#add65e';
      for (const x of [15, 33]) oval(leaf, x, 15, 8, 8, true);
      oval(leaf, 24, 26, 19, 13, true);
      oval('#fff1bd', 24, 32, 13, 6);
      for (const x of [15, 33]) {
        dot(leaf, x, 16, 6.8);
        dot('#39211b', x, 16, 4.7);
        const inward = x < 24 ? 1 : -1;
        dot('#fff8dc', x + inward, 14.3, 1.24);
        dot('#fff8dc', x - inward * 2.3, 17.4, 0.6);
        oval('#ff9881', x - 3 * inward, 23, 3.2, 1.9);
        oval('#b3d959', x, 37, 4.7, 3.3, true);
      }
      g.beginPath(); g.moveTo(22, 21); g.bezierCurveTo(22, 24, 26, 24, 26, 21);
      g.strokeStyle = '#593927'; g.lineWidth = 1.65; g.stroke();
      break;
    }
    case 'sword':
      g.translate(24, 24); g.rotate(Math.PI / 4); g.translate(-24, -24);
      shape('#a36a42', wood, [[21, 32], [27, 32], [27, 43], [21, 43]]);
      shape('#e2b57c', wood, [[19, 30], [19, 11], [24, 5], [29, 11], [29, 30]]);
      line('#f8d39d', 1.5, 24, 11, 24, 28);
      shape('#ba8353', wood, [[15, 29], [33, 29], [32, 34], [16, 34]]);
      break;
    case 'shield':
      shape('#edc58b', wood, [[24, 5], [39, 11], [38, 26], [34, 35], [24, 43], [14, 35], [10, 26], [9, 11]]);
      shape('#b97d4b', '#986038', [[24, 10], [35, 14], [34, 25], [30, 33], [24, 37], [18, 33], [14, 25], [13, 14]]);
      line('#945f39', 1.5, 20, 13, 20, 32);
      line('#d19a61', 1.5, 28, 13, 28, 32);
      dot('#f3d39a', 24, 23, 4);
      break;
    case 'pogo':
      g.translate(24, 24); g.rotate(0.23); g.translate(-24, -24);
      line('#45514a', 6, 24, 9, 24, 42);
      line('#a8b39a', 2.2, 25, 10, 25, 38);
      line('#a74647', 5, 14, 10, 34, 10);
      line('#b6484f', 4, 16, 31, 32, 31);
      for (let y = 19; y <= 27; y += 4) line('#e3b55d', 2.9, 20, y + 2, 28, y);
      line('#45514a', 4.5, 22, 42, 26, 42);
      break;
    case 'rod': {
      const ink = '#343b43';
      g.beginPath(); g.moveTo(11, 34); g.quadraticCurveTo(23, 8, 39, 8);
      g.strokeStyle = wood; g.lineWidth = 4; g.stroke();
      g.strokeStyle = '#efb476'; g.lineWidth = 2; g.stroke();
      line(ink, 5.5, 7, 42, 13, 31);
      line('#57636b', 1.2, 39, 8, 39, 32);
      line('#57636b', 1.2, 18, 30, 27, 16);
      line('#57636b', 1.2, 27, 16, 39, 8);
      for (const [x, y] of [[19, 21], [27, 13], [35, 9]]) dot(ink, x, y, 1.55);
      dot(ink, 19, 30, 6); dot('#bdd4db', 19, 30, 4.7); dot('#2479a5', 19, 30, 3.4);
      line(ink, 1.8, 19, 30, 23, 34); dot(ink, 23, 34, 1.9);
      dot(ink, 39, 30, 4.7); dot('#287fa9', 39, 30, 3.6);
      g.beginPath(); g.arc(39, 30, 3.6, Math.PI, 2 * Math.PI); g.fillStyle = '#e94e42'; g.fill();
      line('#fff7df', 1.5, 35.6, 30, 42.4, 30);
      break;
    }
    case 'shades':
      line('#30303b', 3.6, 18, 19, 30, 19);
      shape('#333742', '#262530', [[4, 17], [9, 15], [20, 17], [22, 21], [20, 27], [16, 31], [8, 30], [5, 26]]);
      shape('#333742', '#262530', [[44, 17], [39, 15], [28, 17], [26, 21], [28, 27], [32, 31], [40, 30], [43, 26]]);
      line('#828899', 1.25, 8, 19, 14, 18); line('#828899', 1.25, 32, 20, 38, 18);
      break;
    case 'bow':
      shape('#c87f95', '#905c70', [[21, 21], [9, 13], [6, 18], [8, 33], [22, 27]]);
      shape('#d78da2', '#905c70', [[25, 21], [39, 13], [42, 18], [40, 32], [25, 27]]);
      shape('#b97288', '#905c70', [[21, 24], [28, 25], [33, 38], [27, 35], [19, 38]]);
      dot('#ecacb9', 24, 24, 5.1);
      break;
  }
  g.restore();
}

