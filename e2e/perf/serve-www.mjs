// Serves a production build (`www/browser`, or the folder itself) for `PERF_WWW` in
// playwright.perf.config.ts: files as they are, every other path gets index.html like the app's
// routes on a device. Usage: node e2e/perf/serve-www.mjs <www folder> <port>
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const [folder, port] = process.argv.slice(2);
const www = resolve(folder);
const root = existsSync(join(www, 'browser', 'index.html'))
  ? join(www, 'browser')
  : www;
if (!existsSync(join(root, 'index.html'))) {
  console.error(`no index.html in ${root}`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
};

createServer((request, response) => {
  let path;
  try {
    path = normalize(
      decodeURIComponent(new URL(request.url, 'http://x').pathname),
    );
  } catch {
    response.writeHead(400).end();
    return;
  }
  let file = join(root, path);
  if (
    !file.startsWith(root + sep) ||
    !existsSync(file) ||
    statSync(file).isDirectory()
  ) {
    file = join(root, 'index.html');
  }
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
  });
  createReadStream(file).pipe(response);
}).listen(Number(port), 'localhost');
