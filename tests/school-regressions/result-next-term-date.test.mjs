import test from 'node:test';
import assert from 'node:assert/strict';
import {publicAcademicResult} from '../../functions/lib/academic-result-access.js';
import '../../js/academic-result-template.js';

test('Branch staff set next term, then parent reloads and prints an existing result without republication',()=>{
  const scope={BranchId:'west',SchoolSection:'primary',SessionId:'s'};
  const record={...scope,TermId:'a',Term:'First Term',Status:'Published',Subjects:[]};
  const current={...scope,TermId:'a',Name:'First Term',StartDate:'2026-09-01',EndDate:'2026-12-04'};
  const next={...scope,TermId:'b',Name:'Second Term',Status:'Planned',StartDate:'2027-01-11'};
  const third={...scope,TermId:'c',Name:'Third Term',StartDate:'2027-04-12',EndDate:'2027-07-20'};
  const terms=[current,third,{...next,BranchId:'east',StartDate:'2027-01-04'},
    {...next,SchoolSection:'secondary',StartDate:'2027-01-06'}];
  const load=()=>publicAcademicResult(record,{Allowed:true},{},terms);
  const print=()=>globalThis.DynamaxAcademicResultTemplate.render({},load());
  assert.match(print(),/Next term begins[^]*Not yet set/);
  terms.push(next);
  assert.match(print(),/Next term begins[^]*11 Jan 2027/);
  next.StartDate='2027-01-18';
  assert.equal(load().NextTermStartDate,'2027-01-18');
  assert.equal(publicAcademicResult(record,{Allowed:false},{},terms).NextTermStartDate,undefined);
  terms.push({...current,TermId:'d',SessionId:'next',StartDate:'2027-09-06',EndDate:'2027-12-10'});
  assert.equal(publicAcademicResult({...record,TermId:'c',Term:'Third Term'},{Allowed:true},{},terms).NextTermStartDate,'2027-09-06');
  assert.equal(record.NextTermStartDate,undefined);
});
