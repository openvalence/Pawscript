// British spellings must not return, in names or in text: every word of every identifier, key, id, string, comment and
// doc line, checked with the word map dev/rename-us applies (src/lib/us-spelling.js). Skipped: lines marked
// us-spelling:keep (the old names a migration test loads), URLs, third-party and fixture folders.
// american-spelling.allow.json maps a file to the words kept on purpose (third-party or quoted text only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { usName } from '../src/lib/us-spelling.js';

const ROOTS = ['src', 'docs', 'trackers/pawtrack', 'trackers/tests', 'trackers/eval', 'src-tauri/src', 'dev', 'tools', 'test', 'mobile/src'];
const EXT = new Set(['.js', '.mjs', '.svelte', '.css', '.md', '.py', '.json', '.html', '.rs', '.ps1', '.txt', '.cs']);
const SKIP = [/^src\/lib\/us-spelling\.js$/, /^dev\/rename-us\//, /^dev\/share\/LICENSES\//, /^test\/fixtures\//, /\/vendor\//, /^test\/american-spelling\.allow\.json$/];
const allow = JSON.parse(readFileSync(new URL('./american-spelling.allow.json', import.meta.url), 'utf8'));
// only files in the repo: the owner's own untracked data (toy and body files, eval output) is not checked
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean);
const inRoots = (f) => ROOTS.some((r) => f.startsWith(r + '/')) && EXT.has(extname(f));
const topDocs = (f) => /^trackers\/[^/]+\.md$/.test(f) || f === 'src-tauri/API.md' || /^[^/]+\.md$|^NOTICE$/.test(f);
const files = tracked.filter((f) => (inRoots(f) || topDocs(f)) && !/(^|\/)(node_modules|__pycache__|target|\.venv)\//.test(f) && !SKIP.some((r) => r.test(f)));
const URL_RE = /\bhttps?:\/\/[^\s'"`)<>\]]+/g;

test('no British spellings in names or text outside the allowlist', () => {
  const bad = [];
  for (const f of files) {
    const ok = new Set(allow[f] || []);
    for (const [i, line] of readFileSync(f, 'utf8').split('\n').entries()) {
      if (line.includes('us-spelling:keep')) continue;
      for (const run of line.replace(URL_RE, ' ').match(/[A-Za-z]+/g) || []) {
        if (usName(run) !== run && !ok.has(run.toLowerCase())) bad.push(`${f}:${i + 1}: ${run} (${usName(run)})`);
      }
    }
  }
  assert.deepEqual(bad.slice(0, 30), []);
});
