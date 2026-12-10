import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function release(worker) {
  const match = /^const CACHE = '(dynamax-v(\d+)-[a-z0-9-]+)';/m.exec(worker);
  assert.ok(match, 'Cannot identify the school portal release.');
  return { name: match[1], number: Number(match[2]) };
}

export function checkSchoolReleaseOrder({ checkout, main, candidateWorker, liveWorker }) {
  assert.match(main, /^[a-f0-9]{40}$/);
  assert.equal(checkout, main, 'A newer main revision exists. Deploy from the current main branch.');
  const candidate = release(candidateWorker);
  if (liveWorker === null) return; // First publication on a new school project.
  const live = release(liveWorker);
  assert.ok(candidate.number > live.number || candidate.name === live.name,
    `School portal serves ${live.name}. Refusing to overwrite it with ${candidate.name}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const project = process.argv[2];
  assert.match(project || '', /^[a-z0-9][a-z0-9-]*$/);
  const candidateWorker = await readFile('sw.js', 'utf8');
  const response = await fetch(`https://${project}.pages.dev/sw.js?release-check=${Date.now()}`, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000)
  });
  assert.ok(response.ok || response.status === 404, `Could not check the deployed release (HTTP ${response.status}).`);
  const liveWorker = response.status === 404 ? null : await response.text();
  const main = execFileSync('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'], {encoding:'utf8'}).split(/\s+/)[0];
  checkSchoolReleaseOrder({checkout:execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim(), main, candidateWorker, liveWorker});
  console.log(`Confirmed current main and school release order for ${project}.`);
}
