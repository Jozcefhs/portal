import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('desktop installer fallback and signed-off manifest agree before publication',()=>{
  const read = name => readFileSync(new URL('../../'+name,import.meta.url),'utf8');
  const manifest=JSON.parse(read('version.json'));
  assert.ok(read('index.html').includes('href="'+manifest.installer_url+'"'));
  assert.ok(manifest.installer_url.endsWith('/Dynamax_Setup_v'+manifest.version+'.exe'));
});
