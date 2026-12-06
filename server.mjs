import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const media = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
};
const publicPath = /^(\/index\.html|\/(?:styles|workshop)\.css|\/src\/[a-z]+\/[a-z-]+\.mjs)$/;

export function createWorkshopServer() {
  return createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const path = request.url.split('?')[0];
    const file = path === '/' ? '/index.html' : path;
    if (!publicPath.test(file)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(new URL('.' + file, import.meta.url));
      response.writeHead(200, { 'Content-Type': media[extname(file)] });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '127.0.0.1';
  createWorkshopServer().listen(port, host, () => {
    console.log(`Stringbed http://${host}:${port}`);
  });
}
