import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const file = name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const server = await file('functions/lib/academic-management.js');
const client = await file('js/admin.js');
const extract=(source,name)=>source.match(new RegExp('async function '+name+'\\([\\s\\S]*?\\n}'))[0];
const clean = x=>String(x??'').trim();

test('daily history pages keep the branch, class and term filters and a stable exclusive cursor',async()=>{
  const calls=[];
  let teacher=false;
  const now=new Date().toISOString();
  const records=Array.from({length:701},(_,i)=>({__id:'row'+i,SchoolSection:i===0?'secondary':'primary'}));
  const page=vm.runInNewContext(extract(server,'getDailyRegisterPage')+';getDailyRegisterPage',{clean,
    requireCapability:(_,cap)=>{assert.equal(cap,'canManageTimetables');return {teacherView:teacher};},
    academicScope:async()=>({section:'primary',branchId:'garden'}), failure:message=>Error(message),nowIso:()=>now,
    ACADEMIC_MANAGEMENT_COLLECTIONS:{studentAttendance:'marks'},scopedAcademicRows:(rows,s)=>rows.filter(r=>r.SchoolSection===s.section),
    publicRecord:r=>({id:r.__id}),queryCollection:async(_,key,o)=>{assert.equal(key,'marks');calls.push(o);return o.startAfterName?records.slice(700):records.slice(0,700);}
  });
  const input={SessionId:'s',TermId:'t',ClassId:'c'},env={FIREBASE_PROJECT_ID:'p'};
  const first=await page(env,{},input),last=await page(env,{},{...input,After:first.next,ReadTime:first.readTime});
  assert.equal(first.records.length,699);
  assert.equal(last.records.length,1);
  assert.equal(last.next,'');
  assert.deepEqual(Object.fromEntries(calls[0].filters.map(f=>[f.field,f.value])),{BranchId:'garden',SessionId:'s',TermId:'t',Mode:'Daily',ClassId:'c'});
  assert.equal(calls[1].readTime,now);
  assert.equal(calls[1].startAfterName,'projects/p/databases/(default)/documents/marks/row699');
  teacher=true;await assert.rejects(page(env,{},input),/branch attendance access/);
});

test('register loading completes all pages before exposing marks and propagates page failure',async()=>{
  const fn=extract(client,'academicManagementRequest');
  const calls=[],sig=new AbortController().signal;
  let fail=false;
  const ctx={clean,currentUser:{username:'register-tester'},selectedBranchId:'garden',academicManagementData:null,academicManagementView:'presence',
    staffWorkspaceReadScope:()=>'garden-user',staffSessionAbortController:{signal:sig},DOMException,
    mergeAcademicScorebookSnapshot:data=>data,
    staffFetch:async(url,options)=>{
      const input=JSON.parse(options.body);calls.push(input);
      if(input.action==='bootstrap')return Response.json({ok:true,studentAttendance:[],dailyRegisterPages:{SessionId:'s',TermId:'t',ClassId:'c'}});
      assert.equal(options.dynamaxRetrySafe,true);
      if(fail&&input.After)return Response.json({ok:false,message:'Still unavailable'},{status:503});
      return Response.json({ok:true,readTime:'snapshot',next:input.After?'':'one',records:[{
        StudentRef:'p',AttendanceDate:input.After?'2026-12-04':'2026-12-03'
      }]});
    }};
  const load=vm.runInNewContext(fn+';academicManagementRequest',ctx);
  const result=await load('bootstrap');
  assert.deepEqual([...result.studentAttendance.map(r=>r.AttendanceDate)],['2026-12-04','2026-12-03']);
  assert.equal(calls[2].ReadTime,'snapshot');
  fail=true;await assert.rejects(load('bootstrap'),/Still unavailable/);
});
