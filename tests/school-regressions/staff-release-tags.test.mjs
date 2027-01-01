import test from 'node:test';
import { readFileSync } from 'node:fs';
import { assertWebReleaseMetadata } from '../../scripts/check-web-release-metadata.mjs';

test('staff page and service worker agree before a portal update', () => {
  const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
  assertWebReleaseMetadata(read('admin.html'), read('sw.js'));
});
