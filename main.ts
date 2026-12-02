// main.ts — Sunset Ridge Grand Prix entry program (make.fun program/v1).
//
// Hands the game in: copies game/ and screenshots/ from this repository to
// the output directory and writes dossier.json there with buildDossier from
// vendor/makefun-game.ts. Node 22, standard library only, no network.
//
// Run locally:  MAKEFUN_OUTPUT_DIR=out node main.ts
// The grader runs it with /output as the output directory.

import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT: string = resolve(dirname(fileURLToPath(import.meta.url)));
const OUTPUT_DIR: string = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

// Dossier caps from the competition's gate: text 160 KiB, at most 4
// screenshots of 256 KiB each, at most 993 game entries / 48 MiB.
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  throw new Error('main.ts: ' + message);
}

// Step 1 — locate the entry inside this repository.
// The program runs from the repository root, so game/ and screenshots/
// sit beside main.ts. Refuse to run when either is missing.
function locateEntry(): { gameDir: string; shotsDir: string } {
  console.log('[1/5] Locating the entry in ' + REPO_ROOT + ' ...');
  const gameDir = join(REPO_ROOT, 'game');
  const shotsDir = join(REPO_ROOT, 'screenshots');
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    fail('game/ is missing from the repository');
  }
  if (!existsSync(join(gameDir, 'index.html'))) {
    fail('game/index.html is missing');
  }
  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    fail('screenshots/ is missing from the repository');
  }
  console.log('[1/5] Found game/ and screenshots/.');
  return { gameDir, shotsDir };
}

// Step 2 — clear the output directory's contents, never the directory.
// The sandbox mounts the output directory itself, so it must stay put.
function clearOutput(): void {
  console.log('[2/5] Clearing ' + OUTPUT_DIR + ' (contents only) ...');
  mkdirSync(OUTPUT_DIR, { recursive: true });
  for (const name of readdirSync(OUTPUT_DIR)) {
    rmSync(join(OUTPUT_DIR, name), { recursive: true, force: true });
  }
  mkdirSync(join(OUTPUT_DIR, 'game'), { recursive: true });
  mkdirSync(join(OUTPUT_DIR, 'screenshots'), { recursive: true });
  console.log('[2/5] Output directory is empty and ready.');
}

// Step 3 — copy game/ and screenshots/ into the output directory.
// Files land writable (0644) and directories 0755, so nothing downstream
// trips over read-only bits the repository may carry.
function copyTree(srcDir: string, destDir: string): number {
  let files = 0;
  for (const name of readdirSync(srcDir)) {
    const src = join(srcDir, name);
    const dest = join(destDir, name);
    const st = statSync(src);
    if (st.isDirectory()) {
      mkdirSync(dest, { recursive: true });
      chmodSync(dest, 0o755);
      files += copyTree(src, dest);
    } else if (st.isFile()) {
      cpSync(src, dest);
      chmodSync(dest, 0o644);
      files += 1;
    }
  }
  return files;
}

function copyEntry(gameDir: string, shotsDir: string): { gameFiles: number; shotFiles: number } {
  console.log('[3/5] Copying game/ and screenshots/ to the output ...');
  const gameFiles = copyTree(gameDir, join(OUTPUT_DIR, 'game'));
  const shotFiles = copyTree(shotsDir, join(OUTPUT_DIR, 'screenshots'));
  console.log('[3/5] Copied ' + gameFiles + ' game files and ' + shotFiles + ' screenshots.');
  return { gameFiles, shotFiles };
}

// Step 4 — write dossier.json with the kit's own library.
// buildDossier reads game/ and screenshots/ from the output directory and
// writes the canonical dossier the scorer re-derives byte for byte.
function writeDossier(): string {
  console.log('[4/5] Building dossier.json with buildDossier ...');
  const dossier = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
  const dossierPath = join(OUTPUT_DIR, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  console.log('[4/5] dossier.json written (' + dossier.length + ' bytes).');
  return dossierPath;
}

// Step 5 — verify the output is complete and self-consistent.
// The dossier must be exactly what buildDossier writes from the copied
// files, so re-derive it and compare; then print a short summary.
function verifyOutput(dossierPath: string): void {
  console.log('[5/5] Verifying the output ...');
  const again = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
  const written = readFileSync(dossierPath);
  if (!written.equals(again)) {
    fail('dossier.json does not match a fresh buildDossier run');
  }
  const gameCount = countFiles(join(OUTPUT_DIR, 'game'));
  const shotCount = readdirSync(join(OUTPUT_DIR, 'screenshots')).length;
  if (shotCount < 3 || shotCount > 4) {
    fail('expected 3 or 4 screenshots, found ' + shotCount);
  }
  console.log(
    '[5/5] OK: ' + gameCount + ' game files, ' + shotCount +
    ' screenshots, dossier ' + written.length + ' bytes.',
  );
  console.log('main.ts: entry handed in to ' + OUTPUT_DIR);
}

function countFiles(dir: string): number {
  let n = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    n += statSync(p).isDirectory() ? countFiles(p) : 1;
  }
  return n;
}

function main(): void {
  const { gameDir, shotsDir } = locateEntry();
  clearOutput();
  copyEntry(gameDir, shotsDir);
  const dossierPath = writeDossier();
  verifyOutput(dossierPath);
}

main();
