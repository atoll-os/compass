// Build a .deb and .rpm: `node scripts/package.mjs [--arch arm64] [--target deb]`.
//
// `gjsify ship` writes the .desktop file itself and knows no form factor, and without one Phosh and
// GNOME Shell Mobile hide the app. So this stages, puts data/eu.jumplink.Compass.desktop in, and packs.
// It starts from an empty dist/, because ship takes that directory as a whole, test bundles included.

import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const app = dirname(dirname(fileURLToPath(import.meta.url)));
const { values } = parseArgs({
  options: {
    arch: { type: 'string', default: process.arch },
    target: { type: 'string', default: 'deb,rpm' },
  },
});

function gjsify(...args) {
  const { status, error } = spawnSync('gjsify', args, { cwd: app, stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

rmSync(join(app, 'dist'), { recursive: true, force: true });
rmSync(join(app, 'ship', 'stage'), { recursive: true, force: true });
gjsify('ship', 'linux', '--stage', '--arch', values.arch, '--target', values.target);

const stage = join(app, 'ship', 'stage');
const path = 'share/applications/eu.jumplink.Compass.desktop';
copyFileSync(join(app, 'data', 'eu.jumplink.Compass.desktop'), join(stage, path));
const manifestFile = join(stage, '.gjsify-ship-stage.json');
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
const record = manifest.staged.find((file) => file.path === path);
if (!record) throw new Error(`the stage has no ${path}`);
record.bytes = statSync(join(stage, path)).size;
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));

gjsify('ship', '--from-stage', stage, '--expect-target', `linux-${values.arch}`, '--target', values.target);
