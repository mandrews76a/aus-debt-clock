#!/usr/bin/env node
// Updates data/fx.json: the latest daily US dollar rate for the Australian dollar, from the BIS.
// Run it when the IMF data updates. Usage: node scripts/fetch-fx.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/fx.json]
import fs from 'node:fs';
import { options } from './lib/update-file.mjs';
import { XRU_URL, dailyFx } from './lib/fx-build.mjs';

const { outFile, get } = options('data/fx.json');
const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
const fx = dailyFx(await get('bis-WS_XRU.zip', XRU_URL, { binary: true }), new Date().toISOString().slice(0, 10), prev);
fs.writeFileSync(outFile, JSON.stringify(fx, null, 2) + '\n');
console.log(`Wrote ${outFile}: A$1 = US$${fx.usdPerAud} on ${fx.asAt}.`);
