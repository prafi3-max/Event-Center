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
const address = 'http://127.0.0.1:' + port;
const notFound = await fs.readFile(path.join(root, '404.html'));

async function handleListenError(error) {
  if (error.code !== 'EADDRINUSE') throw error;

  // Check the existing listener without following redirects or stopping other processes.
  try {
    const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(2000) });
    const home = await fs.readFile(path.join(root, 'index.html'), 'utf8');
    if (
      response.ok &&
      response.headers.get('content-security-policy') === headers['Content-Security-Policy'] &&
      (await response.text()) === home
    ) {
      console.log('EventCenter is already running. Open ' + address + '/');
      return;
    }
  } catch {
    // A busy port may belong to a non-HTTP service.
  }
  console.error('Cannot start EventCenter. Port ' + port + ' is in use by another or outdated server.');
  console.error('Check the process using that port before restarting EventCenter.');
  process.exitCode = 1;
}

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
  .on('error', handleListenError)
  .listen(port, '127.0.0.1', async () => {
    console.log('EventCenter at ' + address + '/');
    if (port === 3173 && config.key && config.url === 'http://127.0.0.1:54321') {
      const { watch } = await import('./mail.mjs');
      await watch();
    }
  });
