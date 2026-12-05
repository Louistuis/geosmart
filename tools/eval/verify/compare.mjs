// Re-derive the answer key two ways and compare with tasks.json.
// Run from the repo root: node tools/eval/verify/compare.mjs
// Exit code 1 if any verified task disagrees with either derivation. Object tasks compare their check.expect spec.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { check } from '../check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const a = JSON.parse(execFileSync('node', [join(here, 'key_node.mjs')], { encoding: 'utf8' }));
const b = JSON.parse(execFileSync('python3', ['-I', join(here, 'key_py.py')], { encoding: 'utf8' }));
const tasks = JSON.parse(readFileSync(join(here, '..', 'tasks.json'), 'utf8'));
const J = JSON.stringify;
let bad = 0, ok = 0, unverified = 0;
const ids = new Set();
for (const t of tasks) {
  if (ids.has(t.id)) { console.log(`DUP  ${t.id}`); bad++; }
  ids.add(t.id);
  if (!t.verified) { unverified++; continue; }
  if (t.check.type === 'object') {
    // the page check's expected objects must come out the same from both derivations
    if (!t.check.expect) { unverified++; console.log(`UNVERIFIED ${t.id}: custom js check, no expect spec`); continue; }
    const want = J(t.check.expect);
    if (J(a[t.id]) === want && J(b[t.id]) === want) ok++;
    else { bad++; console.log(`BAD  ${t.id} expect=${want} node=${J(a[t.id])} py=${J(b[t.id])}`); }
    continue;
  }
  const sameA = J(a[t.id]) === J(t.answer), sameB = J(b[t.id]) === J(t.answer);
  // the key must also pass its own checker when written plainly
  const plain = Array.isArray(t.answer) ? `$\\boxed{${t.answer.join(', ')}}$` : `$\\boxed{${t.answer}}$`;
  const self = check(t, plain).pass;
  if (sameA && sameB && self) ok++;
  else { bad++; console.log(`BAD  ${t.id} key=${J(t.answer)} node=${J(a[t.id])} py=${J(b[t.id])} selfcheck=${self}`); }
}
console.log(`${ok} ok, ${bad} bad, ${unverified} unverified, ${tasks.length} tasks`);
process.exit(bad ? 1 : 0);
