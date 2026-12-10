import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSchoolFixHistory, checkRegressionRun } from '../scripts/school-fix-regressions.mjs';

const commit = 'a'.repeat(40);
const next = 'b'.repeat(40);
const changed = 'M\tfunctions/api/backend.js';
const added = 'A\ttests/school-regressions/class-save.test.mjs';
const cases = new Set(['class-save.test.mjs']);
const entry = (sha, message, changes) => '\x1e' + sha + '\x1f' + message + '\n\x1f\n' + changes + '\n';

test('a later release cannot hide a portal change with missing regression evidence', () => {
  const missing = entry(commit, 'Change the save action', changed);
  assert.throws(() => checkSchoolFixHistory(missing + entry(next, 'Update help', 'M\tdocs/help.md'), cases), /reproduction test/);
  checkSchoolFixHistory(missing + entry(next, 'School-Fix-For: ' + commit + ' class-save', added), cases);
  checkSchoolFixHistory(missing + entry(next, 'School-Nonfix-For: ' + commit + ' new report feature', ''), cases);
  checkSchoolFixHistory(entry(commit, 'School-Nonfix: church-only wording', changed), cases);
});

test('a fixed case must exist, remain in the suite, and cannot stand in for an unrelated later fix', () => {
  const fixed = entry(commit, 'Save class', changed + '\n' + added);
  checkSchoolFixHistory(fixed, cases);
  checkSchoolFixHistory(entry(commit, 'School-Fix: class-save', changed), cases);
  assert.throws(() => checkSchoolFixHistory(fixed, new Set()), /Missing permanent/);
  assert.throws(() => checkSchoolFixHistory(fixed + entry(next, 'School-Fix: class-save', changed), cases), /distinct regression/);
});

test('failed, empty, skipped and pending reproductions block the release', () => {
  const stdout = '# tests 1\n# skipped 0\n# todo 0\n';
  checkRegressionRun({status:0, stdout});
  assert.throws(() => checkRegressionRun({status:1, stdout}));
  for (const [before, after] of [['skipped 0','skipped 1'], ['todo 0','todo 1'], ['tests 1','tests 0']]) {
    assert.throws(() => checkRegressionRun({status:0, stdout:stdout.replace(before, after)}));
  }
  assert.throws(() => checkRegressionRun({status:0, stdout:'# Subtest: tests/school-regressions/empty.test.mjs\n' + stdout}));
});

test('school provisioning and existing school releases use the same regression gate', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const provision = read('scripts/provision-tenant-projects.mjs').slice(read('scripts/provision-tenant-projects.mjs').indexOf('async function main()'));
  const gate = provision.indexOf("'test:school-deployment'");
  assert.ok(gate > provision.indexOf("if (edition === 'school')") && gate < provision.indexOf('preparePagesDeployment()'));
  const scripts = JSON.parse(read('package.json')).scripts;
  assert.match(scripts['test:school-deployment'], /^npm run test:school-regressions &&/);
  assert.match(scripts['test:school-regressions'], /school-fix-regressions\.mjs/);
});
