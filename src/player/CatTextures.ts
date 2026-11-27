import { mix, smooth, texture, tileNoise } from '../world/Textures';
import type { RGB } from '../world/Textures';

const tau = 2 * Math.PI;
const fur: RGB = [156, 129, 125];
const dark: RGB = [88, 68, 72];
const cream: RGB = [238, 215, 200];

function sphere(u: number, v: number) {
  const latitude = (v - 0.5) * Math.PI, radius = Math.cos(latitude);
  return { x: -Math.cos(u * tau) * radius, y: Math.sin(latitude), z: Math.sin(u * tau) * radius };
}

function gaussian(x: number, y: number) { return Math.exp(-(x * x + y * y)); }
function ellipse(x: number, y: number, rx: number, ry: number, edge = 0.1) {
  const length = Math.hypot(x / rx, y / ry);
  return 1 - smooth(length, 1 - edge, 1 + edge);
}
function grain(u: number, v: number) {
  return tileNoise(u, v, 12, 15) * 0.06 + tileNoise(u, v, 79, 54) * 0.06;
}

const head = texture('Kitten · painted tabby face', 256, (u, v) => {
  const { x, y, z } = sphere(u, v), ax = Math.abs(x);
  const front = smooth(z, 0.32, 0.72);
  const warp = (tileNoise(u, v, 13, 10) - 0.5) * 0.065;
  const cheekStripe = 0.72 * gaussian((y + 0.34 + ax * 0.18 + warp) / 0.12, (ax - 0.72) / 0.35)
    + 0.72 * gaussian((y + 0.01 + ax * 0.22 + warp) / 0.126, (ax - 0.8) / 0.31);
  const forehead = smooth(y, -0.01, 0.60) * (
    0.96 * gaussian((ax + warp - (0.022 + y * 0.025)) / 0.125, 0)
    + 0.61 * gaussian((ax + warp - (0.19 + y * 0.20)) / 0.081, 0)
    + 0.45 * gaussian((ax + warp - (0.43 + y * 0.17)) / 0.106, 0)
  );
  const backStripe = (1 - front) * 0.56 * (0.5 + 0.5 * Math.cos(tau * (y * 1.75 + ax * 0.36 + warp)));
  let color = mix(fur, dark, Math.min(1, cheekStripe + forehead + backStripe));
  const bridge = 0.43 * gaussian(x / 0.18, (y + 0.25) / 0.30);
  const muzzle = 0.84 * gaussian((ax - 0.14) / 0.38, (y + 0.60) / 0.237);
  color = mix(color, cream, front * Math.min(0.96, bridge + muzzle));
  color = mix(color, [221, 180, 163], front * 0.31 * gaussian((ax - 0.52) / 0.16, (y + 0.43) / 0.16));
  color = mix(color, [222, 187, 170], grain(u, v));

  const ex = ax - 0.383, ey = y + 0.165 - ex * 0.22;
  const eye = ellipse(ex, ey, 0.211, 0.207, 0.13);
  const upperLid = ellipse(ex - 0.006, ey - 0.028, 0.249, 0.234, 0.29) * smooth(ey, -0.08, 0.19);
  color = mix(color, [84, 59, 61], front * upperLid * 0.58);
  const lowerLid = ellipse(ex, ey + 0.017, 0.254, 0.238, 0.19) * (1 - smooth(ey, -0.20, 0.057));
  color = mix(color, [244, 214, 196], front * lowerLid * 0.76);
  color = mix(color, [51, 37, 41], front * eye);
  const iris = ellipse(ex - 0.005, ey + 0.026, 0.187, 0.176, 0.17) * (1 - smooth(ey, -0.09, 0.20));
  color = mix(color, [105, 76, 69], front * iris * 0.86);
  color = mix(color, [28, 22, 29], front * ellipse(ex + 0.01, ey - 0.008, 0.154, 0.165, 0.16));
  const glint = ellipse(x - Math.sign(x) * 0.383 + 0.064, ey - 0.07, 0.037, 0.036, 0.55);
  color = mix(color, [255, 230, 220], front * glint * 0.82);
  color = mix(color, [187, 161, 154], front * ellipse(ex - 0.066, ey + 0.092, 0.038, 0.027, 0.58) * 0.33);


  const noseWidth = 0.012 + 0.105 * smooth(y, -0.558, -0.469);
  const nose = (1 - smooth(ax, noseWidth * 0.71, noseWidth * 1.14))
    * smooth(y, -0.559, -0.532) * (1 - smooth(y, -0.476, -0.437));
  color = mix(color, [121, 77, 76], nose * front);
  color = mix(color, [220, 160, 153], nose * gaussian(x / 0.078, (y + 0.47) / 0.023) * 0.59 * front);
  const philtrum = (1 - smooth(ax, 0.007, 0.025)) * smooth(y, -0.64, -0.617) * (1 - smooth(y, -0.527, -0.5));
  const mouthY = -0.623 - ax * 0.23 + ax * ax * 0.45;
  const mouth = (1 - smooth(Math.abs(y - mouthY), 0.008, 0.022)) * (1 - smooth(ax, 0.055, 0.183));
  color = mix(color, [111, 80, 77], Math.max(philtrum, mouth) * front * 0.65);
  for (const [dotX, dotY] of [[0.244, -0.53], [0.319, -0.58], [0.345, -0.52]]) {
    color = mix(color, [138, 105, 105], front * ellipse(ax - dotX, y - dotY, 0.014, 0.016, 0.7) * 0.51);
  }
  for (const [height, slope] of [[-0.53, 0.10], [-0.595, 0.015], [-0.65, -0.07]]) {
    const whisker = (1 - smooth(Math.abs(y - height - (ax - 0.34) * slope), 0.003, 0.011))
      * smooth(ax, 0.33, 0.45) * (1 - smooth(ax, 0.68, 0.95));
    color = mix(color, [232, 211, 199], whisker * smooth(z, 0.12, 0.5) * 0.63);
  }

  return color;
});

const body = texture('Kitten · coat and belly', 64, (u, v) => {
  const { x, y, z } = sphere(u, v);
  const stripe = smooth(Math.cos(tau * (y * 1.6 + Math.abs(x) * 0.18 + tileNoise(u, v, 7) * 0.12)), -0.3, 0.86);
  const belly = smooth(z, 0.43, 0.77) * gaussian(x / 0.53, (y + 0.04) / 0.94);
  return mix(mix(mix(fur, dark, stripe * 0.54), cream, belly * 0.94), cream, grain(u, v));
});

const paws = texture('Kitten · soft paw tips', 64, (u, v) => {
  const { y, z } = sphere(u, v);
  const stripe = smooth(Math.cos(tau * (y + 0.53 + tileNoise(u, v, 7) * 0.12)), -0.13, 0.9);
  const tip = (1 - smooth(y, -0.48, 0.41)) * 0.61;
  const front = smooth(z, 0.33, 0.88) * smooth(y, -0.34, 0.77) * 0.32;
  return mix(mix(fur, dark, stripe * 0.22 * (1 - tip)), cream, tip + front + grain(u, v));
});

const tail = texture('Kitten · striped tail', 32, (u, v) => {
  const band = smooth(Math.cos(tau * (u * 4 + 0.17 + Math.sin(v * tau) * 0.06)), -0.31, 0.8);
  return mix(mix(fur, dark, band * 0.77), cream, grain(u, v));
});

export const catCoat = { head, body, paws, tail };
