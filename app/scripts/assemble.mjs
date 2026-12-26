// Vercel build: builds the new app and serves it at /app/, next to the existing pages,
// which are copied unchanged. Run from the repo root: node app/scripts/assemble.mjs
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, 'site');
const skip = new Set(['app', 'api', 'rules-tests', 'site', 'node_modules', '.git', '.github', '.vercel',
  'vercel.json', 'firebase.json', 'firestore.rules', 'README.md']);

execSync('npm run build', { cwd: join(root, 'app'), stdio: 'inherit' });

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const name of readdirSync(root)) {
  if (skip.has(name) || name.startsWith('.')) continue;
  cpSync(join(root, name), join(out, name), { recursive: true });
}
cpSync(join(root, 'app', 'dist'), join(out, 'app'), { recursive: true });
console.log('Assembled old pages and the new app into site/');
