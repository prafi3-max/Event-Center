import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../dist/assets/js/config.js';

const root = path.resolve('dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
};
const headers = Object.fromEntries(
  (await fs.readFile(path.join(root, '_headers'), 'utf8'))
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(': '))
);
const port = Number(process.argv[2] || process.env.PORT || 3173);
const notFound = await fs.readFile(path.join(root, '404.html'));
http
  .createServer(async (req, res) => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
      const uri = decodeURIComponent(req.url.split('?')[0]);
      const target = path.resolve(root, '.' + (uri === '/' ? '/index.html' : uri));
      const type = types[path.extname(target)];
      if (!target.startsWith(root + path.sep) || !type) throw Error('missing');
      const bytes = await fs.readFile(target);
      res.writeHead(200, { ...headers, 'Content-Type': type, 'Cache-Control': 'no-store' }).end(bytes);
    } catch {
      res.writeHead(404, { ...headers, 'Content-Type': types['.html'] }).end(notFound);
    }
  })
  .listen(port, '127.0.0.1', async () => {
    console.log('EventCenter at http://127.0.0.1:' + port);
    if (port === 3173 && config.key && config.url === 'http://127.0.0.1:54321') {
      const { watch } = await import('./mail.mjs');
      await watch();
    }
  });
