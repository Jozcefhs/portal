import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {resultLetterhead} from '../functions/lib/academic-result-letterhead.js';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../js/academic-result-template.js',import.meta.url),'utf8'),context);
const defaults = {SchoolName:'Academy', SchoolAddress:'Main campus', SchoolEmail:'main@example.test', ResultSignatoryName:'Main officer'};
const branch = {SchoolPhone:'0700',ResultSignatoryName:'Branch head',ResultSignatoryTitle:'Head Teacher'};
const profile = {...defaults, ...branch, BranchOverrideValues:branch};
const image = 'data:image/png;base64,iVBORw0KGgo=';
test('staff preview and printable result use the branch contacts and matching signature', () => {
  const values = {...branch,SchoolAddress:'Branch campus',SchoolEmail:'branch@example.test'};
  const sheet = resultLetterhead({...profile,BranchOverrideValues:values},'garden',{Signer:'Branch head',Image:image});
  for(const staffPreview of [true,false]) {
    const html=context.DynamaxAcademicResultTemplate.render({}, {Status:staffPreview?'Approved':'Published'}, {profile:sheet,staffPreview,origin:'https://example.test'});
    for(const text of Object.values(values)) assert.ok(html.includes(text),text);
    assert.ok(html.includes(image));
    assert.doesNotMatch(html,/Main campus|Main officer|main@example.test|\/api\/document-stamp/);
  }
});
test('missing branch contacts and mismatched signatures never print main campus details', () => {
  for(const signature of [null,{Signer:'Previous head',Image:image}]) {
    const sheet=resultLetterhead(profile,'garden',signature);
    assert.equal(sheet.SchoolAddress,'');assert.equal(sheet.SchoolEmail,'');assert.equal(sheet.DocumentStampUrl,'');
    assert.doesNotMatch(context.DynamaxAcademicResultTemplate.render({}, {}, {profile:sheet,origin:'https://example.test'}),/<img class="stamp"/);
  }
  assert.equal(resultLetterhead(defaults,'main',null).DocumentStampUrl,'/api/document-stamp');
  assert.equal(resultLetterhead(defaults,'main',{Signer:'Main officer',Image:''}).DocumentStampUrl,'');
});

test('result-only contact fields support a shared mailbox and a distinct campus address', () => {
  const overrides = {...branch, ResultAddress:'Garden campus', ResultEmail:defaults.SchoolEmail};
  const sheet = resultLetterhead({...profile,BranchOverrideValues:overrides},'garden',null);
  assert.equal(sheet.SchoolAddress,'Garden campus');assert.equal(sheet.SchoolEmail,defaults.SchoolEmail);
});
