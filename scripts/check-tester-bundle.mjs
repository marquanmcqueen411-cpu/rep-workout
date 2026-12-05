import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

// Banned in the tester edition: medication tracker + personal names.
// "dose" is matched as a whole word (supplement "amount" is used instead).
// "shot"/"shots" as whole words (not "Snapshot").
const BANNED = /\b(tirzepatide|trizepitde|trizep|medication|shots?|dose)\b|\b(Marquan|Brooke|Fernholt)\b|prescriber/i;

export function checkTesterBundle(root) {
  const hits = [];
  function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(js|css|html|json|txt|svg|xml)$/.test(extname(p))) continue;
      const text = readFileSync(p, 'utf8');
      const lines = text.split(/\n/);
      lines.forEach((line, i) => {
        if (BANNED.test(line)) hits.push(`${p}:${i + 1}: ${line.trim().slice(0, 160)}`);
      });
    }
  }
  walk(root);
  return { ok: hits.length === 0, hits };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('check-tester-bundle.mjs')) {
  const root = process.argv[2] || 'dist/tester';
  const r = checkTesterBundle(root);
  if (!r.ok) {
    console.error('FAIL');
    r.hits.forEach(h => console.error(h));
    process.exit(1);
  }
  console.log('TESTER BUNDLE CLEAN');
}
