// Shared downloader for the update scripts. Retries, falls back to curl (some servers drop
// Node's connections on some networks), and can save or replay raw downloads for tests.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const UA = 'aus-debt-clock-data-bot (+https://github.com/mandrews76a/aus-debt-clock)';

/** Returns get(name, url, { binary }) -> string | Buffer. rawDir: replay saved files; saveRaw: save each download. */
export function makeGetter({ rawDir = null, saveRaw = null } = {}) {
  return async function get(name, url, { binary = false } = {}) {
    const file = (dir) => path.join(dir, name);
    if (rawDir) {
      const b = fs.readFileSync(file(rawDir));
      return binary ? b : b.toString('utf8');
    }
    const done = (buf) => {
      if (saveRaw) {
        fs.mkdirSync(saveRaw, { recursive: true });
        fs.writeFileSync(file(saveRaw), buf);
      }
      return binary ? buf : buf.toString('utf8');
    };
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return done(Buffer.from(await res.arrayBuffer()));
      } catch (e) {
        lastErr = e;
        if (/^HTTP 4/.test(e.message)) break; // a refusal will not change on retry
        try {
          return done(execFileSync('curl', ['-sSfL', '-m', '120', '-A', UA, url], { maxBuffer: 200 * 1024 * 1024 }));
        } catch (e2) {
          lastErr = new Error(`${e.message}; curl: ${String(e2.stderr || e2.message).trim()}`);
        }
        if (attempt < 3) await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
    throw new Error(`${name}: ${lastErr.message}`);
  };
}
