// node run.mjs [play|rules|net ...] [--shots] [--only=ttt,five]   — exits non-zero if anything fails.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { serve, ROOT } from './lib.mjs';

const args = process.argv.slice(2), flags = args.filter(a => a.startsWith('--')), want = args.filter(a => !a.startsWith('--'));
const suites = want.length ? want : ['load', 'rules', 'play', 'net'];
const only = (flags.find(f => f.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const list = k => (flags.find(f => f.startsWith(`--${k}=`)) || '').slice(k.length + 3).split(',').filter(Boolean), views = list('views'), files = list('files');
const pickFile = f => !files.length || files.some(x => f.includes(x));
const srv = await serve(), results = [];
const script = (name, file, extra = []) => new Promise(done => {
  const p = spawn(process.execPath, [path.join(ROOT, 'tests', file), srv.url, ...extra]); let out = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  const kill = setTimeout(() => p.kill(), 600000);
  p.on('close', status => { clearTimeout(kill);
    const bad = out.split('\n').filter(l => /FAIL|NOT |never|errors \[.+\]|Error:/.test(l));
    if (status !== 0 && !bad.length) bad.push('exited with ' + status + ': ' + out.slice(-300));
    done({ fails: bad.map(l => `${name}: ${l.trim().slice(0, 260)}`), notes: [out.trim().split('\n').length + ' lines of checks'] }); });
});

for (const s of suites) {
  const t = Date.now(); let res;
  if (s === 'play') res = await (await import('./play.mjs')).run(srv.url, { only: only.length ? only : null, shots: flags.includes('--shots'), views: views.length ? views : null });
  else if (s === 'load') {            // how much a visitor has to download before they can play
    const files = ['index.html', ...[...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/(?:src|href)="([a-z.]+\.(?:js|css))\?v=(\d+)"/g)].map(m => m[1])];
    const vs = new Set([...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/\?v=(\d+)"/g)].map(m => m[1])), ver = (fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8').match(/const VERSION = (\d+)/) || [])[1];
    const kb = files.reduce((n, f) => n + fs.statSync(path.join(ROOT, f)).size, 0) / 1024, fails = [];
    if (kb > 700) fails.push(`load: the site's own files weigh ${Math.round(kb)} KB (limit 700)`);
    if (vs.size !== 1 || !vs.has(ver)) fails.push(`load: version numbers disagree: index.html has ${[...vs].join(', ')} and game.js has ${ver}`);
    res = { fails, notes: [`${Math.round(kb)} KB in ${files.length} files, version ${ver}`] };
  }
  else if (s === 'rules') { res = { fails: [], notes: [] }; for (const f of fs.readdirSync(path.join(ROOT, 'tests')).filter(f => /^rules-.*\.mjs$/.test(f) && pickFile(f))) { const r = await script(f.replace(/\.mjs$/, ''), f); res.fails.push(...r.fails); res.notes.push(f + ' ' + r.notes[0]); } }
  else if (s === 'net') { res = { fails: [], notes: [] }; for (const f of fs.readdirSync(path.join(ROOT, 'tests')).filter(f => /^net-.*\.mjs$/.test(f) && pickFile(f))) { const r = await script(f.replace(/\.mjs$/, ''), f); res.fails.push(...r.fails); res.notes.push(f + ' ' + r.notes[0]); } }
  else { console.log('unknown suite ' + s); continue; }
  results.push({ s, ...res, secs: ((Date.now() - t) / 1000).toFixed(0) });
}
srv.close();
let bad = 0;
for (const r of results) {
  console.log(`\n${r.fails.length ? '✗' : '✓'} ${r.s}  (${r.secs}s; ${r.notes.join('; ')})${r.fails.length ? '  ' + r.fails.length + ' problems' : ''}`);
  const groups = {};
  for (const f of r.fails) { const i = f.indexOf(': '), k = f.slice(i + 2); (groups[k] = groups[k] || []).push(f.slice(0, i)); }
  for (const [k, where] of Object.entries(groups).sort((a, b) => b[1].length - a[1].length)) console.log(`   ${String(where.length).padStart(3)}×  ${k}\n         ${where.slice(0, 4).join(' | ')}${where.length > 4 ? ' | …' : ''}`);
  bad += r.fails.length;
}
console.log(bad ? `\nFAILED: ${bad} problems` : '\nALL PASSED');
process.exit(bad ? 1 : 0);
