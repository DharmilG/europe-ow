#!/usr/bin/env node
// Step 4 apps/web build: bundles src/main.ts with esbuild (chosen in
// Step 3) to dist/apps-web/main.js. JS bundle only — this script never
// generates any index.html (the slice gate stays closed; a host page is
// a separate, gated step). Output under dist/ is gitignored.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url)); // apps/web
const root = join(here, '..', '..');

await esbuild.build({
  entryPoints: [join(here, 'src', 'main.ts')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  loader: { '.wgsl': 'text' },
  outfile: join(root, 'dist', 'apps-web', 'main.js'),
  logLevel: 'info',
});
console.log('apps/web build ok: dist/apps-web/main.js');
