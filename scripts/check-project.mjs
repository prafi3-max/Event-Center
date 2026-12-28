import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { out } from './build.mjs';

let count = 0;
for (const root of ['scripts', 'tests', out]) {
  for (const file of fs.readdirSync(root, { recursive: true })) {
    const full = path.join(root, file);
    if (/\.(?:mjs|js)$/.test(full)) execFileSync(process.execPath, ['--check', full]);
    if (!file.endsWith('.html')) continue;
    count++;
    const html = fs.readFileSync(full, 'utf8');
    if (
      (file === 'index.html' || html.includes('data-service=')) &&
      (!html.includes('data-account-nav') || !html.includes('assets/vendor/supabase.js'))
    ) {
      throw Error('Missing account navigation in ' + file);
    }
    if (/\son\w+=|<style>|<script>|style="/i.test(html)) throw Error('Inline code in ' + file);
    for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (ref.startsWith('#') || ref.startsWith('/')) continue;
      if (!fs.existsSync(path.resolve(path.dirname(full), ref.split(/[?#]/)[0])))
        throw Error(file + ' references ' + ref);
    }
  }
}
console.log('Checked scripts and local references in ' + count + ' HTML pages.');
