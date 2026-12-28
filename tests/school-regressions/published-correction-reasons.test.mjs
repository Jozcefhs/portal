import test from 'node:test';
import assert from 'node:assert/strict';
import * as service from '../../functions/lib/academic-management.js';
import {scoreCorrectionHistory} from '../../functions/lib/academic-audit-log.js';

test('Primary teacher edits two pupils after publication and reactivation, supplies reasons and reloads history',async()=>{
 const sheet={ScoreEditingReactivated:true,ScoreEditingReactivationReason:'Wrong input',AssessmentComponents:[{Id:'exam',Name:'Exam'}]};
 const row=(StudentRef,RawScore)=>({StudentRef,ComponentScores:[{ComponentId:'exam',RawScore,State:'Numeric'}]});
 const changes=['A','B','C','D'].map(ref=>({previous:row(ref,0),record:row(ref,ref==='D'?0:4),corrections:[]}));
 const load=async()=>['A','B','D'].map(StudentRef=>({StudentRef,Status:'Published'}));
 const run=CorrectionReasons=>service.requirePublishedReasons({},sheet,changes,{CorrectionReasons},load);
 await assert.rejects(run([]),e=>e.code==='PUPIL_REASONS_REQUIRED'&&e.issues.join(',')==='A,B');
 const first={StudentRef:'A',Reason:'Verified exam script'};
 await assert.rejects(run([first]),/reason/i);
 await run([first,{StudentRef:'B',Reason:'Recounted page two'}]);
 const writes=[];
 service.appendMarkHistory(writes,{username:'teacher'},'ENTER_SCORE_CHANGES',sheet,changes);
 const rows=scoreCorrectionHistory(writes.map(w=>w.data));
 assert.equal(rows.find(r=>r.studentRef==='B').reason,'Recounted page two');
 assert.equal(rows.find(r=>r.studentRef==='A').before,0);
 assert.ok(!rows.find(r=>r.studentRef==='C').reason);
});
