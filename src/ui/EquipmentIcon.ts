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
    case 'rod':
      line('#724e38', 4.3, 10, 39, 35, 10);
      line('#aa7c52', 2.2, 26, 20, 36, 9);
      line('#617578', 1, 36, 9, 40, 30);
      dot('#f8e0af', 40, 31, 3.6); dot('#b76164', 40, 33, 2.9);
      dot('#b78654', 20, 31, 4.7); dot('#645344', 20, 31, 2.3);
      break;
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
    case 'frog':
      dot('#527642', 13, 34, 7); dot('#527642', 35, 34, 7);
      dot('#668849', 24, 27, 14); dot('#668849', 16, 17, 8); dot('#668849', 32, 17, 8);
      dot('#9fc379', 24, 27, 11); dot('#cde690', 16, 17, 5.3); dot('#cde690', 32, 17, 5.3);
      dot('#28392b', 17, 17, 2.5); dot('#28392b', 31, 17, 2.5);
      g.beginPath(); g.moveTo(18, 26); g.quadraticCurveTo(24, 31, 30, 26);
      g.strokeStyle = '#47603c'; g.lineWidth = 1.5; g.stroke();
  }
  g.restore();
}

