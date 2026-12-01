#!/usr/bin/env node
/** Zips every folder in ./demos into public/demos/<name>.zip (client-side demo packages). */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const here = dirname(fileURLToPath(import.meta.url));
const demos = join(here, '..', 'demos');
const out = join(here, '..', 'public', 'demos');
mkdirSync(out, { recursive: true });

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

for (const name of readdirSync(demos)) {
  const dir = join(demos, name);
  if (!statSync(dir).isDirectory()) continue;
  const entries = {};
  for (const file of walk(dir).sort()) {
    // Fixed mtime keeps the archives reproducible.
    entries[relative(dir, file).split('\\').join('/')] = [new Uint8Array(readFileSync(file)), { mtime: new Date('2026-01-01T00:00:00Z') }];
  }
  const zip = zipSync(entries, { level: 9 });
  writeFileSync(join(out, `${name}.zip`), zip);
  // Base64 copy for hosts that cannot serve .zip files (the app falls back to it).
  writeFileSync(join(out, `${name}.zip.b64.txt`), Buffer.from(zip).toString('base64'));
  console.log(`public/demos/${name}.zip (${Object.keys(entries).length} files)`);
}
