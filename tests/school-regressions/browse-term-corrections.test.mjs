import test from 'node:test';
import assert from 'node:assert/strict';
import * as history from '../../functions/lib/academic-audit-log.js';
test('Reviewer selects all subjects and searches without a pupil to see every correction in the selected term',()=>{
 const scope={BranchId:'main',SchoolSection:'primary',SessionId:'s',TermId:'t'};
 const sheets=['a','b'].map(SheetId=>({...scope,SheetId,SubjectId:SheetId}));
 const events=sheets.map((s,i)=>({...s,RecordType:'scoreSheet',RecordId:s.SheetId,ScoreCorrections:[{StudentRef:'P/'+i,Cells:[{CellId:'exam'}]}]}));
 events.push({...events[0],TermId:'other'},{...events[1],SchoolSection:'secondary'});
 assert.deepEqual(history.termCorrectionRows(scope,sheets,events,'',new Map()).map(r=>r.studentRef),['P/0','P/1']);
});

test('Older mark edits remain searchable without reporting initial entries or duplicate detailed corrections',()=>{
 const edit={Action:'ENTER_SCORE_CHANGES',Actor:'Teacher',__createTime:'batch',Changes:[{StudentRef:'P',Field:'Exam',Before:0,After:4},{StudentRef:'Q',Field:'Exam',Before:'Missing',After:7}]};
 const rows=history.scoreCorrectionHistory([edit]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].before,0);
 assert.equal(rows[0].changedBy,'Teacher');
 const detailed={__createTime:'batch',ScoreCorrections:[{StudentRef:'P',Cells:[{CellId:'exam',Before:{RawScore:0},After:{RawScore:4}}]}]};
 assert.equal(history.scoreCorrectionHistory([edit,detailed]).length,1);
});
