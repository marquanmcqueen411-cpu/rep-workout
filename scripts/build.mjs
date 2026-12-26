// Copies the static app into dist/, then builds the isolated tester edition into dist/tester/.
import { cpSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { checkTesterBundle } from './check-tester-bundle.mjs';

rmSync('dist', { recursive: true, force: true }); mkdirSync('dist');
for (const p of ['index.html', 'styles.css', 'manifest.json', 'sw.js', 'src', 'icons', 'vendor']) {
  cpSync(p, `dist/${p}`, { recursive: true });
}
writeFileSync('dist/.nojekyll', '');
const versionJson = JSON.stringify({ version: JSON.parse(readFileSync('package.json', 'utf8')).version }) + '\n';
writeFileSync('dist/version.json', versionJson);


const T = 'dist/tester';
mkdirSync(T, { recursive: true });
for (const p of ['index.html', 'styles.css', 'manifest.json', 'sw.js', 'src', 'icons', 'vendor']) {
  cpSync(p, `${T}/${p}`, { recursive: true });
}

writeFileSync(`${T}/version.json`, versionJson);
writeFileSync(`${T}/src/edition.js`, readFileSync('scripts/tester/edition.js'));
writeFileSync(`${T}/src/injection.js`, readFileSync('scripts/tester/injection.js'));
writeFileSync(`${T}/src/tester.js`, readFileSync('scripts/tester/tester.js'));
writeFileSync(`${T}/src/supp-schedule.js`, readFileSync('scripts/tester/supp-schedule.js')); // personal supplement schedule stays out of the tester

// Tester icons: same plate-F mark with a TEST tag, same filenames as the personal set.
for (const name of readdirSync('scripts/tester/icons')) {
  cpSync(`scripts/tester/icons/${name}`, `${T}/icons/${name}`);
}

// Program: generic name/targets, no personal comments, amount instead of dose.
let program = readFileSync(`${T}/src/program.js`, 'utf8');
program = program
  .replace(/PROGRAM FILE — Coach Brooke's locked program for Marquan\./, 'PROGRAM FILE — default Upper/Lower 4-day program.')
  .replace("id: 'brooke-ul4-v3'", "id: 'ul4-v3'")
  .replace("name: \"Coach Brooke — Upper/Lower 4-day (final v2)\"", "name: 'Upper/Lower 4-day'")
  .replace('// Daily targets from Coach Brooke (editable in Settings).', '// Daily targets (editable in Settings).')
  .replace(/kcal: 1800,/, 'kcal: 2000,')
  .replace(/protein: 210,   \/\/ g/, 'protein: 160,   // g')
  .replace(/fat: 55,        \/\/ g \(approx\.\)/, 'fat: 70,        // g (approx.)')
  .replace(/carbs: 125,     \/\/ g \(approx\.\)/, 'carbs: 180,     // g (approx.)')
  .replace(/start: \{ date: '2026-10-23', lb: 255 \}/, 'start: null')
  .replace(/goal: 200,/, 'goal: 170,')
  .replace(/\/\/ Marquan's daily supplements[\s\S]*?Electrolytes live in the pre-workout check.\n/, '// Daily supplements (editable in Settings).\n')
  .replace(/dose: '5 g'/, "amount: '5 g'")
  .replace(/dose: '1 shake'/, "amount: '1 shake'");
writeFileSync(`${T}/src/program.js`, program);

// Service worker: own cache, only handles /tester/, never deletes the personal cache.
let sw = readFileSync(`${T}/sw.js`, 'utf8');
const cacheVer = (sw.match(/const VERSION = 'rep-v([^']+)'/) || [])[1];
if (!cacheVer) throw new Error('Could not read personal SW cache version');
sw = sw.replace(`const VERSION = 'rep-v${cacheVer}';`, `const VERSION = 'rep-tester-v${cacheVer}';`);
sw = sw.replace(
  "ks.filter(k => k.startsWith('rep-v') && k !== VERSION)",
  "ks.filter(k => k.startsWith('rep-tester') && k !== VERSION)"
);
sw = sw.replace(
  "if (url.pathname.includes('/tester/')) return;",
  "if (!url.pathname.includes('/tester/')) return;"
);
writeFileSync(`${T}/sw.js`, sw);

// Manifest + HTML
const man = JSON.parse(readFileSync(`${T}/manifest.json`, 'utf8'));
man.name = 'Forge (Tester)';
man.short_name = 'Forge Test';
man.description = 'Tester edition of Forge — a workout, food, and recovery tracker.';
man.id = './?edition=tester';
man.start_url = './';
man.scope = './';
writeFileSync(`${T}/manifest.json`, JSON.stringify(man, null, 2) + '\n');

let html = readFileSync(`${T}/index.html`, 'utf8');
html = html
  .replace('<title>Forge — Workout</title>', '<title>Forge (Tester)</title>')
  .replace('content="Forge"', 'content="Forge Test"');
writeFileSync(`${T}/index.html`, html);

// Safety net: strip leftover personal comments/strings from tester copies.
const BANNED_SUBS = [
  [/Coach Brooke's/g, "the program's"],
  [/Coach Brooke/g, 'your coach'],
  [/\bBrooke\b/g, 'your coach'],
  [/\bMarquan\b/g, 'you'],
  [/\bFernholt\b/g, ''],
];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.(js|css|html|json|txt|svg)$/.test(extname(p))) continue;
    // Do not rewrite the already-clean overlays in a way that touches emails later
    let text = readFileSync(p, 'utf8');
    let next = text;
    for (const [re, to] of BANNED_SUBS) next = next.replace(re, to);
    if (next !== text) writeFileSync(p, next);
  }
}
walk(T);

const report = checkTesterBundle(T);
if (!report.ok) {
  console.error('Tester bundle still contains banned strings:');
  for (const hit of report.hits) console.error('  ' + hit);
  process.exit(1);
}
console.log('Built dist/ and dist/tester/ (bundle check clean)');
