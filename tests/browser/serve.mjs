import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../dist/', import.meta.url));
const mount = '/arcade/floral-meow/';
const types = { html: 'text/html', js: 'application/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', mp3: 'audio/mpeg' };
createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/fixture') {
    response.setHeader('content-type', 'text/html');
    response.end('<iframe title="Floral Meow" style="border:0;position:fixed;inset:0;width:100%;height:100%" sandbox="allow-scripts allow-same-origin" src="' + mount + '?debug"></iframe>');
    return;
  }
  if (!path.startsWith(mount)) { response.writeHead(404).end(); return; }
  const target = resolve(root, decodeURIComponent(path.slice(mount.length)) || 'index.html');
  try {
    if (!target.startsWith(resolve(root) + sep)) { response.writeHead(404).end(); return; }
    const file = statSync(target);
    if (!file.isFile()) { response.writeHead(404).end(); return; }
    response.setHeader('content-type', types[target.split('.').pop()] ?? 'application/octet-stream');
    response.setHeader('content-length', file.size);
    createReadStream(target).pipe(response);
  } catch { response.writeHead(404).end(); }
}).listen(4173, '127.0.0.1');
