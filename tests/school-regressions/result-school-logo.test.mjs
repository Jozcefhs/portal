import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {resultLetterhead} from '../../functions/lib/academic-result-letterhead.js';
import {onRequestGet} from '../../functions/api/document-logo.js';
import {objectToFirestoreFields} from '../../functions/lib/firestore.js';

// A school saves a crest, then desktop sync sends the bundled Dynamax logo.
// Staff preview a Primary result in Main and a parent opens its print/PDF copy.
test('staff and parents see the saved school crest when the document logo is a platform default', async t => {
  const env = {ORGANISATION_EDITION:'school', DYNAMAX_WORKSPACE_ID:'school-test',
    FIREBASE_PROJECT_ID:'school-test', FIREBASE_CLIENT_EMAIL:'test@example.invalid',
    FIREBASE_PRIVATE_KEY:generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'})};
  const scope = {WorkspaceId:'school-test', OrganisationEdition:'school'};
  const data = bytes => 'data:image/png;base64,'+bytes.toString('base64');
  const platform = readFileSync(new URL('../../images/Logo.png',import.meta.url));
  const crest = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const docs = {documentBranding:{...scope,DocumentLogoDataUrl:data(platform)},
    webBranding:{...scope,WebLogoDataUrl:data(crest)}};
  t.mock.method(globalThis,'fetch',async url=>{
    if (url==='https://oauth2.googleapis.com/token') return Response.json({access_token:'fixture'});
    const name = new URL(url).pathname.split('/').at(-1);
    assert.ok(docs[name]);
    return Response.json({name,fields:objectToFirestoreFields(docs[name])});
  });
  const readLogo = async path => {
    const response = await onRequestGet({env,request:new Request(new URL(path,'https://school.test'))});
    assert.equal(response.status,200);
    return Buffer.from(await response.arrayBuffer());
  };
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../../js/academic-result-template.js',import.meta.url),'utf8'),ctx);
  const profile = resultLetterhead({SchoolName:'Example School'},'main',null);
  for (const staffPreview of [true,false]) {
    const html = ctx.DynamaxAcademicResultTemplate.render({ClassName:'Primary 4 / Gold'},
      {Status:staffPreview?'Approved':'Published'}, {profile,staffPreview,origin:'https://school.test'});
    const src = html.match(/<img class="logo" src="([^"]+)"/)[1];
    assert.ok((await readLogo(src)).equals(crest),'The printed header used the platform symbol instead of the school crest');
  }
  assert.ok((await readLogo('/api/document-logo')).equals(platform),'other document types retain their own logo');
  docs.webBranding.WorkspaceId = 'other';
  assert.ok((await readLogo(profile.DocumentLogoUrl)).equals(platform),'never borrow a different workspace logo');
  docs.webBranding.WorkspaceId = scope.WorkspaceId;
  const custom = Buffer.concat([crest,Buffer.from('custom')]);
  docs.documentBranding.DocumentLogoDataUrl = data(custom);
  assert.ok((await readLogo(profile.DocumentLogoUrl)).equals(custom),'keep an intentional custom document logo');
  docs.documentBranding.DocumentLogoDataUrl = '';
  assert.ok((await readLogo(profile.DocumentLogoUrl)).equals(crest));
});
