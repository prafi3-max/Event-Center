import fs from 'node:fs/promises';
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { parseEnv } from 'node:util';

const production = process.argv.includes('--production');
const envFile = production ? '.env.cloud' : '.env.local';
const defaultPublicSite = 'https://prafi3-max.github.io/Event-Center/';
const env = {
  ...(existsSync(envFile) ? parseEnv(await fs.readFile(envFile, 'utf8')) : {}),
  ...process.env,
};
const url = env.SUPABASE_URL || 'http://127.0.0.1:54321';
const key = env.SUPABASE_PUBLISHABLE_KEY || '';
const site = new URL(
  (env.SITE_URL || (production ? defaultPublicSite : 'http://127.0.0.1:3173')).replace(/\/?$/, '/')
);
const support = env.SUPPORT_EMAIL || '';
const local = /^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(url);
if (!local && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw Error('Invalid Supabase URL');
if (
  key &&
  !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) &&
  !(local && JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64')).role === 'anon')
)
  throw Error('Only a publishable key is allowed');
if (support && !/^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(support)) throw Error('Invalid support address');
if (
  site.username ||
  site.password ||
  site.search ||
  site.hash ||
  !['http:', 'https:'].includes(site.protocol)
)
  throw Error('SITE_URL must be the website base URL without credentials, query or fragment.');
if (
  production &&
  (site.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname))
)
  throw Error('Set a public HTTPS SITE_URL for deployment.');
if ((production || site.protocol === 'https:') && (!key || local))
  throw Error('Set a hosted Supabase URL and publishable key before deployment.');
if (!key) console.warn('No backend configured. Run npm run db:start to connect local Supabase.');
export const out = production ? 'dist-production/' : 'dist/';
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
  'export default ' + JSON.stringify({ url, key, support, production }) + ';\n'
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
  await fs.writeFile(out + f, (await fs.readFile(f, 'utf8')).replaceAll(defaultPublicSite, site.href));

if (production) {
  // Static hosts may ignore _headers. Include the document-level directives in HTML too.
  const policy = csp.split('; frame-ancestors')[0];
  const metadata =
    '<meta name="referrer" content="no-referrer">\n' +
    '<meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '">';
  for (const file of await fs.readdir(out, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    let html = (await fs.readFile(out + file, 'utf8')).replace('<head>', '<head>\n' + metadata);
    if (file === '404.html') html = html.replace('href="/"', 'href="' + site.pathname + '"');
    if (file === 'index.html')
      html = html.replace('</head>', '<meta property="og:url" content="' + site.href + '">\n</head>');
    await fs.writeFile(out + file, html);
  }
  console.log('Production build ready in ' + out + ' for ' + site.href);
}
