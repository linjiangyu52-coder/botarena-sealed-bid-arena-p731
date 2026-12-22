// BotArena entry program (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file to /output and writes
// /output/dossier.json with the vendored make.fun game library, unchanged.
// The app itself is plain static files under game/ (open game/index.html via
// any static HTTP server; it makes no network requests).
// Local check: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const DOSSIER_MAX_BYTES = 1572864; // 1.5 MiB, the kit's dossier cap

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
if (shots.length < 3 || shots.length > 4) {
  console.error(`BotArena needs 3 to 4 screenshots, found ${shots.length}`);
  process.exitCode = 1;
} else {
  const dossier = buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  if (Buffer.byteLength(dossier) > DOSSIER_MAX_BYTES) {
    console.error('dossier.json exceeds the 1.5 MiB cap');
    process.exitCode = 1;
  } else {
    writeFileSync(join(out, 'dossier.json'), dossier);
    console.log(`BotArena dossier written (${shots.length} screenshots, deterministic output)`);
  }
}
