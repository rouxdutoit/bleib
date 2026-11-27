import { createServer } from 'node:http';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fixture } from '../test/fixtures.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
// BLEIB_PREVIEW_PORT runs a second preview beside another one (for example 54300–54399).
const port = Number(process.env.BLEIB_PREVIEW_PORT ?? 4400);
const origin = `http://localhost:${port}`;
const files = join(project, 'dist/preview');
const stream = new Set();
const media = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.js': 'application/javascript', '.woff2': 'font/woff2', '.png': 'image/png' };

function rebuild() {
  return new Promise((resolve, reject) => {
    const worker = spawn(process.execPath, ['build.mjs'], {
      cwd: project, env: { ...process.env, BLEIB_PREVIEW: '1', BLEIB_PREVIEW_ORIGIN: origin }, stdio: 'inherit',
    });
    worker.on('error', reject);
    worker.on('exit', code => code === 0 ? resolve() : reject(new Error('Preview build failed')));
  });
}

function scripts(html, content = '') {
  return html.replace('<head>', '<head><script src="/_preview/shim.js"></script>' + content).replace(
    '<meta http-equiv="Content-Security-Policy"', '<meta data-preview-policy="Content-Security-Policy"');
}

const server = createServer(async (request, response) => {
  if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host) || request.method !== 'GET') {
    response.writeHead(403).end();
    return;
  }
  const url = new URL(request.url, origin);
  if (url.pathname === '/_preview/reload') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    response.write(': ready\n\n');
    stream.add(response);
    response.on('close', () => stream.delete(response));
    return;
  }
  try {
    let body;
    let type = media[extname(url.pathname)] ?? 'application/octet-stream';
    if (url.pathname === '/') {
      type = 'text/html';
      body = await readFile(join(project, 'preview/index.html'));
    } else if (/^\/(chatgpt|claude|gemini)\//u.test(url.pathname)) {
      type = 'text/html';
      body = scripts(fixture(url), '<script defer src="/content.js"></script>');
    } else {
      if (url.pathname.slice(1).split('/').some(part => !/^[\w.-]+$/u.test(part) || part.startsWith('.'))) throw new Error('Invalid path');
      body = await readFile(join(files, url.pathname));
      if (type === 'text/html') body = scripts(body.toString());
    }
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Preview page unavailable');
  }
});
await rebuild();
server.listen(port, '127.0.0.1', () => console.log(`bleib preview at ${origin}/`));
let debounce;
let update = Promise.resolve();
for (const path of ['src', 'preview', '../wallet/src']) {
  const handle = watch(join(project, path), { recursive: true }, () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      update = update.then(async () => {
        await rebuild();
        for (const response of stream) response.write('event: reload\ndata: changed\n\n');
      }).catch(error => console.error(error.message));
    }, 100);
  });
  server.on('close', () => handle.close());
}


function stop() {
  clearTimeout(debounce);
  for (const response of stream) response.end();
  server.close();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
