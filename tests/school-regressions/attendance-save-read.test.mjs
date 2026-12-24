import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {academicWorkspaceRecordFilters} from '../../functions/lib/academic-management.js';
const source=name=>readFileSync(new URL('../../functions/lib/'+name+'.js',import.meta.url),'utf8');

test('Main branch teacher saves daily attendance and reads only the selected register before writing',async()=>{
  const input={SessionId:'s',TermId:'t',ClassId:'c',ArmId:'a',AttendanceDate:'2026-12-04',Mode:'Daily',Entries:[{StudentRef:'test',Status:'Present'}]};
  let filters;
  const ctx={academicOperationalContext:async(env,user,form,cap,options)=>{
    assert.equal(cap,'canMarkAttendance');
    filters=academicWorkspaceRecordFilters('studentAttendance','main',options?.scoreReadScope);
    throw Error('stop before write');
  }};
  vm.runInNewContext(source('academic-management').match(/export async function saveAcademicStudentAttendance\([\s\S]*?\n}/)[0].replace('export ',''),ctx);
  await assert.rejects(ctx.saveAcademicStudentAttendance({},{username:'teacher'},input),/stop before write/);
  assert.deepEqual(Object.fromEntries((filters||[]).map(f=>[f.field,f.value])),
    {BranchId:'main',SessionId:'s',TermId:'t',ClassId:'c',ArmId:'a',AttendanceDate:'2026-12-04'});
});

test('teacher refresh after save retries a truncated register page without replaying the save or losing earlier rows',async()=>{
  const limits=[],ctx=vm.createContext({TextEncoder,TextDecoder,URLSearchParams,fetch:async(url,options)=>{
    assert.ok(url.endsWith(':runQuery'));
    const {structuredQuery:q,readTime}=JSON.parse(options.body);
    assert.equal(readTime,'2026-12-04T12:00:00Z');
    limits.push(q.limit);
    const ids=limits.length===1?[1,2,3,4]:limits.length===3?[5]:[];
    return {ok:true,status:200,json:async()=>{
      if(limits.length===2)throw new SyntaxError('Truncated response');
      if(limits.length===3)assert.match(JSON.stringify(q.startAt),/attendance\/4/);
      return ids.map(i=>({document:{name:'projects/test/databases/(default)/documents/attendance/'+i,fields:{}}}));
    }};
  }});
  vm.runInContext(source('firestore').replace(/^export /gm,''),ctx);
  ctx.getFirestoreAccessToken=async()=>'test';
  const rows=await ctx.queryCollectionPages({FIREBASE_PROJECT_ID:'test',FIREBASE_CLIENT_EMAIL:'fake',FIREBASE_PRIVATE_KEY:'fake'},'attendance',{pageSize:4,readTime:'2026-12-04T12:00:00Z'});
  assert.deepEqual(Array.from(rows,r=>r.__id),['1','2','3','4','5']);
  assert.deepEqual(limits,[4,4,2]);
  let attempts=0;
  ctx.fetch=async()=>{attempts++;return {ok:true,status:200,json:async()=>{throw new SyntaxError('Truncated');}};};
  await assert.rejects(ctx.queryCollectionPages({FIREBASE_PROJECT_ID:'test',FIREBASE_CLIENT_EMAIL:'fake',FIREBASE_PRIVATE_KEY:'fake'},
    'academicTimetableEntries',{readTime:'2026-12-04T12:00:00Z'}),{code:'FIRESTORE_RESPONSE_INVALID'});
  assert.equal(attempts,3);
});
