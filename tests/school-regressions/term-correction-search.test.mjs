import test from 'node:test';
import assert from 'node:assert/strict';
import * as history from '../../functions/lib/academic-audit-log.js';
test('Main Secondary reviewer searches exact admission across subjects in one term then refreshes',()=>{
 const base={BranchId:'main',SchoolSection:'secondary',SessionId:'s',TermId:'t'};
 const sheets=['math','art'].map(id=>({...base,SheetId:id,SubjectId:id}));
 const event=(id,ref)=>({...base,RecordType:'scoreSheet',RecordId:id,Actor:'Teacher',ScoreCorrections:[{StudentRef:ref,Cells:[{CellId:'ca1',Before:{RawScore:0},After:{RawScore:5}}]}]});
 const events=[event('math','D/1'),event('art','D/10'),event('other','D/1'),{...event('math','D/1'),BranchId:'other'},{...event('art','D/1'),TermId:'old'}];
 const run=()=>history.termCorrectionRows(base,sheets,events,' d/1 ',new Map([['math','Mathematics'],['art','Art']]));
 assert.deepEqual(run().map(x=>x.subject),['Mathematics']);
 events.push(event('art','D/1'));
 assert.deepEqual(run().map(x=>x.subject),['Mathematics','Art']);
 assert.equal(run()[0].before,0);
});
