import { createServer } from 'node:http';
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../../dist/', import.meta.url)));
const mount = '/arcade/floral-meow/';
const types = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css', json: 'application/json',
  wasm: 'application/wasm', mp3: 'audio/mpeg', webm: 'video/webm', webp: 'image/webp', png: 'image/png', glb: 'model/gltf-binary',
  woff2: 'font/woff2', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8' };
createServer((request, response) => {
  let path;
  try { path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400).end(); return; }
  if (path === '/fixture') {
    response.setHeader('content-type', 'text/html');
    response.end('<iframe title="Floral Meow" style="border:0;position:fixed;inset:0;width:100%;height:100%" sandbox="allow-scripts allow-same-origin" src="' + mount + '?debug"></iframe>');
    return;
  }
  if (!path.startsWith(mount)) { response.writeHead(404).end(); return; }
  try {
    const candidate = resolve(root, path.slice(mount.length) || 'index.html');
    if (!candidate.startsWith(root + sep)) { response.writeHead(404).end(); return; }
    const target = realpathSync(candidate);
    if (!target.startsWith(root + sep)) { response.writeHead(404).end(); return; }
    const file = statSync(target);
    if (!file.isFile()) { response.writeHead(404).end(); return; }
    response.setHeader('content-type', types[target.split('.').pop()] ?? 'application/octet-stream');
    response.setHeader('content-length', file.size);
    const stream = createReadStream(target);
    stream.on('error', error => response.destroy(error));
    response.on('close', () => stream.destroy());
    stream.pipe(response);
  } catch { response.writeHead(404).end(); }
}).listen(4173, '127.0.0.1');
