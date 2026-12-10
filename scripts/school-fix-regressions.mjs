import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const caseDirectory = 'tests/school-regressions';
// The last main revision before adoption. Earlier fixes have legacy test suites.
const adoptionBase = '9f64ef6d9c8779c8618f23ebf113cf21dfee222f';
const caseName = /^[a-z0-9]+(?:-[a-z0-9]+)*\.test\.mjs$/;
const productionFile = /^(?:(?:js|css|functions|vendor|images)\/|[^/]+\.html$|(?:sw\.js|manifest\.webmanifest|_routes\.json|_headers|firebase\.school\.json|firestore\.school\.indexes\.json|package(?:-lock)?\.json)$)/;

export function checkSchoolFixHistory(history, cases) {
  const used = new Set();
  const entries = history.split('\x1e').filter(Boolean).map(entry => entry.split('\x1f'));
  const followups = new Map();
  const nonfixFollowups = new Set();
  for (const [, message] of entries) {
    for (const [, target, issue] of message.matchAll(/^School-Fix-For:[ \t]+([a-f0-9]{40})[ \t]+([a-z0-9-]+)[ \t]*$/gm)) {
      if (!followups.has(target)) followups.set(target, []);
      followups.get(target).push(issue + '.test.mjs');
    }
    for (const [, target] of message.matchAll(/^School-Nonfix-For:[ \t]+([a-f0-9]{40})[ \t]+\S[^\n]*$/gm)) nonfixFollowups.add(target);
  }
  for (const [sha, message, changes] of entries) {
    if (changes === undefined) throw new Error('Could not read the school change history.');
    const paths = changes.trim().split('\n').map(line => line.split('\t'));
    const added = paths.filter(([status, path]) => status === 'A' && path?.startsWith(caseDirectory + '/'))
      .map(([, path]) => path.slice(caseDirectory.length + 1)).filter(name => caseName.test(name));
    const declared = [...message.matchAll(/^School-Fix:[ \t]*([a-z0-9-]+)[ \t]*$/gm)].map(match => match[1] + '.test.mjs');
    const fixes = new Set([...added, ...declared, ...(followups.get(sha) || [])]);
    const affectsPortal = paths.some(([, path]) => productionFile.test(path));
    const nonfix = nonfixFollowups.has(sha) || /^School-Nonfix:[ \t]*\S[^\n]*$/m.test(message);
    if (affectsPortal && !fixes.size && !nonfix) {
      throw new Error(`${sha.slice(0, 10)} changes portal behaviour. Add its reproduction test, reference its School-Fix case, or explain a genuine non-fix with School-Nonfix.`);
    }
    for (const name of fixes) {
      if (!cases.has(name)) throw new Error(`Missing permanent school regression case ${name} (${sha.slice(0, 10)}).`);
      if (affectsPortal && used.has(name)) throw new Error(`Add a distinct regression case for this fix. ${name} already covered a previous change.`);
      if (affectsPortal) used.add(name);
    }
  }
}

export function checkRegressionRun(result) {
  if (result.error) throw result.error;
  const tap = result.stdout.replaceAll('\r\n', '\n').replaceAll('\\', '/');
  // Node also reports an empty file as a successful subtest named after its path.
  if (result.status !== 0 || /^# Subtest: .*school-regressions\/+[^/\n]+\.test\.mjs$/m.test(tap) ||
      !/^# tests [1-9]\d*$/m.test(tap) || !/^# skipped 0$/m.test(tap) || !/^# todo 0$/m.test(tap)) {
    throw new Error('Every school regression must run and pass before publication.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const files = readdirSync(caseDirectory).sort();
  if (!files.length || files.some(file => !caseName.test(file))) {
    throw new Error('Expected one named .test.mjs file per issue in ' + caseDirectory);
  }
  execFileSync('git', ['merge-base', '--is-ancestor', adoptionBase, 'HEAD']);
  const history = execFileSync('git', ['log', '--reverse', '--first-parent', '--diff-merges=first-parent',
    '--format=%x1e%H%x1f%B%x1f', '--name-status', '--no-renames', adoptionBase + '..HEAD'], {encoding:'utf8', maxBuffer:32 * 1024 * 1024});
  checkSchoolFixHistory(history, new Set(files));
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files.map(name => caseDirectory + '/' + name)],
    {encoding:'utf8', maxBuffer:32 * 1024 * 1024});
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  checkRegressionRun(result);
}
