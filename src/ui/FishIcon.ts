import type { Fish } from '../content/fish';

export function drawFish(canvas: HTMLCanvasElement, fish: Fish) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const tall = [11, 8, 15, 6][fish.shape];
  g.lineWidth = 1.4;
  g.lineJoin = 'round';
  g.strokeStyle = '#555140';
  g.fillStyle = fish.fins;
  g.beginPath();
  g.moveTo(47, 25); g.lineTo(66, 24 - tall); g.lineTo(63, 27); g.lineTo(66, 29 + tall);
  g.lineTo(47, 31); g.closePath(); g.fill(); g.stroke();
  g.beginPath();
  g.moveTo(20, 25); g.lineTo(26, 25 - tall - 6); g.lineTo(43, 27 - tall); g.lineTo(46, 25);
  g.moveTo(28, 31); g.lineTo(34, 33 + tall); g.lineTo(46, 31);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = fish.tint;
  g.beginPath();
  g.moveTo(6, 29);
  g.bezierCurveTo(7, 27 - tall, 36, 20 - tall, 55, 26);
  g.lineTo(55, 30);
  g.bezierCurveTo(40, 35 + tall, 15, 31 + tall, 6, 29);
  g.closePath(); g.fill(); g.stroke();
  g.save();
  g.clip();
  g.globalAlpha = 0.44;
  g.fillStyle = fish.fins;
  for (let i = 0; i < 5; i++) {
    const x = 27 + i * 4.8, y = 24 + Math.sin(i * 1.95 + fish.id.length) * 7;
    g.beginPath(); g.ellipse(x, y, fish.shape === 2 ? 1.8 : 1.25, fish.rarity === 'legendary' ? 3.7 : 2.4, -0.25, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  g.fillStyle = '#333b37';
  g.beginPath(); g.arc(17, 25, 2.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff8de';
  g.beginPath(); g.arc(16.3, 24.25, 0.93, 0, Math.PI * 2); g.fill();
}
