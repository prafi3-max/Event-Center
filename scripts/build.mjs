import fs from 'node:fs/promises';
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { parseEnv } from 'node:util';

const env = {
  ...(existsSync('.env.local') ? parseEnv(await fs.readFile('.env.local', 'utf8')) : {}),
  ...process.env,
};
const url = env.SUPABASE_URL || 'http://127.0.0.1:54321';
const key = env.SUPABASE_PUBLISHABLE_KEY || '';
const site = new URL((env.SITE_URL || 'http://127.0.0.1:3173').replace(/\/?$/, '/'));
const support = env.SUPPORT_EMAIL || '';
const local = /^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(url);
if (!local && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw Error('Invalid Supabase URL');
if (
  key &&
  !key.startsWith('sb_publishable_') &&
  !(local && JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64')).role === 'anon')
)
  throw Error('Only a publishable key is allowed');
if (support && !/^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(support)) throw Error('Invalid support address');
if (site.protocol === 'https:' && (!support || !key || local))
  throw Error('Set remote URL, publishable key and support email before deployment.');
if (!key) console.warn('No backend configured. Run npm run db:start to connect local Supabase.');
const out = 'dist/';
await fs.rm(out, { recursive: true, force: true });
for (const dir of ['pages', 'assets/js', 'assets/css']) await fs.cp(dir, out + dir, { recursive: true });
for (const file of ['index.html', '404.html', 'favicon.svg']) await fs.copyFile(file, out + file);
await fs.mkdir(out + 'assets/vendor', { recursive: true });
await fs.copyFile(
  'node_modules/@supabase/supabase-js/dist/umd/supabase.js',
  out + 'assets/vendor/supabase.js'
);
await fs.writeFile(
  out + 'assets/js/config.js',
  'export default ' + JSON.stringify({ url, key, support }) + ';\n'
);
const images = 'assets/images/services/';
await fs.mkdir(out + images, { recursive: true });
for (const f of await fs.readdir(images)) {
  if (f.endsWith('.png'))
    await sharp(images + f)
      .webp({ quality: 82 })
      .toFile(out + images + f.replace('.png', '.webp'));
}
const csp =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' " +
  url +
  "; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export const headers = {
  'Content-Security-Policy': csp,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
await fs.writeFile(
  out + '_headers',
  '/*\n' +
    Object.entries(headers)
      .map(([k, v]) => '  ' + k + ': ' + v)
      .join('\n') +
    '\n'
);
for (const f of ['robots.txt', 'sitemap.xml'])
  await fs.writeFile(
    out + f,
    (await fs.readFile(f, 'utf8')).replaceAll('https://prafi3-max.github.io/Event-Center/', site.href)
  );
