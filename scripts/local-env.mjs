import fs from 'node:fs';
import { execSync } from 'node:child_process';

// Only export the local API URL and browser-safe key. Never persist service-role credentials.
const status = execSync('supabase status -o env', { encoding: 'utf8' });
const read = (name) => status.match(new RegExp('^' + name + '="([^"]+)"', 'm'))?.[1];
const url = read('API_URL');
const key = read('PUBLISHABLE_KEY') || read('ANON_KEY');
if (!key || !/^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(url))
  throw Error('Local Supabase is unavailable.');
fs.writeFileSync('.env.local', 'SUPABASE_URL=' + url + '\nSUPABASE_PUBLISHABLE_KEY=' + key + '\n');
console.log('Local browser config ready.');
