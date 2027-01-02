import { queryCollection, getDocuments } from './firestore.js';
import { scopedCollectionPath } from './school-scope.js';
import { securityAuditDisplayLabels } from './security-audit-labels.js';
import { withStudentDisplayName } from './student-display-name.js';
import { applyBranchProfileOverrides } from './branch-profile-settings.js';

const clean = value => String(value ?? '').trim();
const fail = message => Object.assign(new Error(message), {status:400, code:'ACADEMIC_AUDIT_FILTER_INVALID'});
const COLLECTION = 'academicManagementAudit';
const studentId = value => clean(value).replace(/[\/\\?#\[\]]/g,'-').replace(/\s+/g,'_').replace(/_+/g,'_').replace(/-+/g,'-').slice(0,140);
const personName = row => clean(row?.DisplayName || row?.ApplicantName || row?.StudentName || row?.FullName
  || [row?.FirstName,row?.MiddleName,row?.Surname || row?.LastName].filter(Boolean).join(' '));
export async function academicAuditRecordLabels(env, scope, rows, read = getDocuments) {
  const enriched = rows.map(row=>({...row}));
  const sameScope = row => row && clean(row.BranchId || 'main') === scope.branchId
    && clean(row.SchoolSection || 'secondary').toLowerCase() === scope.section;
  for (const [type,collection] of [['studentattendance','academicStudentAttendance'],['scoresheet','academicScoreSheets']]) {
    const targets=enriched.filter(row=>clean(row.RecordType).toLowerCase()===type && !row.RecordLabel && !row.StudentRef && row.RecordId);
    const ids=[...new Set(targets.map(row=>row.RecordId))];
    if(!ids.length) continue;
    let records=[]; try {records=await read(env,collection,ids);} catch {}
    for(const row of targets) {
      const source=records[ids.indexOf(row.RecordId)]; if(!sameScope(source)) continue;
      if(source.StudentRef) row.StudentRef=source.StudentRef;
      else row.RecordLabel=[source.ClassId,source.ArmId,source.SubjectId].filter(Boolean).join(' · ');
    }
  }
  const refs=[...new Set(enriched.map(row=>clean(row.StudentRef)).filter(Boolean))];
  const people=new Map(), statuses=new Map();
  if(refs.length) {
    let records=[]; try {records=await read(env,scopedCollectionPath('students',scope.branchId,scope.section),refs.map(studentId));} catch {}
    const missing=refs.filter((_ref,i)=>!records[i]);
    if(missing.length) try {
      const legacy=await read(env,'students',missing.map(studentId));
      missing.forEach((ref,i)=>{records[refs.indexOf(ref)]=legacy[i];});
    } catch {}
    // Imported aliases can outlive a correction to FirstName/Surname. Use the
    // same current-profile formatter as the pupil register, with this branch's
    // name order. Only two settings documents, once per requested page/report.
    let profile = {};
    if(records.some(row=>sameScope(row) && (row.FirstName || row.Surname || row.MiddleName))) {
      const [defaults, overrides] = await Promise.all([
        read(env,'settings',['schoolProfile']),
        read(env,'branchProfileOverrides',[scope.branchId])
      ]);
      profile = applyBranchProfileOverrides(defaults[0] || {}, overrides[0] || null, scope.branchId);
    }
    refs.forEach((ref,i)=>{if(sameScope(records[i])) {
      const name = personName(withStudentDisplayName(records[i],profile));
      if(name) people.set(ref,name);
      statuses.set(ref,clean(records[i].Status || records[i].status));
    }});
  }
  return enriched.map(row=>({...row,...(statuses.has(clean(row.StudentRef)) ? {StudentStatus:statuses.get(clean(row.StudentRef))} : {}),RecordLabel:people.get(clean(row.StudentRef)) || row.RecordLabel || row.StudentRef
    || (/^(?:student|class|subject|arm|session|term)__/.test(clean(row.RecordId)) ? row.RecordId
      : clean(row.RecordType).replace(/([a-z])([A-Z])/g,'$1 $2') || 'Academic record')}));
}
export function academicAuditPeriod(input = {}) {
  const from = clean(input.FromDate), to = clean(input.ToDate);
  for (const date of [from, to]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`))
      || new Date(`${date}T00:00:00Z`).toISOString().slice(0,10) !== date) throw fail('Choose valid From and To dates before loading academic history.');
  }
  if (from > to) throw fail('The From date must not be after the To date.');
  return {from, to, start:new Date(`${from}T00:00:00+01:00`).toISOString(), end:new Date(`${to}T23:59:59.999+01:00`).toISOString()};
}

// Permission and scope are supplied only by the checked Academic Management
// handler. One explicit page, never a scan or a write on opening the module.
export async function loadAcademicAuditLog(env, scope, input = {}, dependencies = {}) {
  const db = {queryCollection, securityAuditDisplayLabels, academicAuditRecordLabels, ...dependencies};
  const period = academicAuditPeriod(input);
  const context = [scope.branchId, scope.section, period.from, period.to].join('|');
  const cursor = input.Cursor;
  if (cursor && (cursor.context !== context
    || !/^projects\/[^/]+\/databases\/[^/]+\/documents\/academicManagementAudit\/[^/]+$/.test(clean(cursor.name))
    || !Number.isFinite(Date.parse(cursor.timestamp)) || cursor.timestamp < period.start || cursor.timestamp > period.end)) {
    throw fail('The audit page does not match these dates and branch. Load the first page again.');
  }
  const raw = await db.queryCollection(env, COLLECTION, {
    filters:[{field:'BranchId',op:'==',value:scope.branchId},
      {field:'Timestamp',op:'>=',value:period.start},{field:'Timestamp',op:'<=',value:period.end}],
    orderBy:[{field:'Timestamp',direction:'DESCENDING'},{field:'__name__',direction:'DESCENDING'}], limit:51,
    ...(cursor ? {startAfterName:cursor.name,startAfterFieldValue:cursor.timestamp} : {})
  });
  const page = raw.slice(0,50);
  const configuredSections = [...new Set((scope.structure?.Sections || []).filter(value => ['primary','secondary'].includes(value)))];
  const sectionFor = row => ['primary','secondary'].includes(clean(row.SchoolSection).toLowerCase())
    ? clean(row.SchoolSection).toLowerCase() : configuredSections.length === 1 ? configuredSections[0] : 'secondary';
  const visible = page.filter(row => row.BranchId === scope.branchId && sectionFor(row) === scope.section);
  const named = await db.academicAuditRecordLabels(env, scope, visible);
  const rows = await db.securityAuditDisplayLabels(env, named.map(row => ({
    AuditId:row.AuditId || row.__id, Timestamp:row.Timestamp, Action:row.Action, RecordType:row.RecordType,
    Subject:row.RecordLabel || row.RecordId, EntityId:row.RecordId, StudentRef:row.StudentRef || '',
    BranchId:row.BranchId, SchoolSection:sectionFor(row), Actor:row.Actor || row.ActorUsername,
    Details:row.Details, Summary:row.Summary, Changes:row.Changes
  })));
  const last = page.at(-1);
  return {ok:true, academicAudit:{rows, from:period.from, to:period.to, scanned:page.length,
    nextCursor:raw.length > 50 && last ? {context,name:last.__name,timestamp:last.Timestamp} : null}};
}

export function termCorrectionRows(scope,sheets,events,ref,names){
  const matches=row=>row.BranchId===scope.BranchId && row.SchoolSection===scope.SchoolSection &&
    (!row.TermId||row.TermId===scope.TermId) && (!row.SessionId||row.SessionId===scope.SessionId);
  const groups=new Map(),key=clean(ref).toLowerCase();
  for(const row of events){
    if(!matches(row)||row.RecordType!=='scoreSheet') continue;
    if(!groups.has(row.RecordId)) groups.set(row.RecordId,[]);
    const selected=c=>clean(c.StudentRef).toLowerCase()===key;
    groups.get(row.RecordId).push(key?{...row,ScoreCorrections:(row.ScoreCorrections||[]).filter(selected),Changes:(row.Changes||[]).filter(selected)}:row);
  }
  return sheets.filter(s=>matches(s)&&s.TermId===scope.TermId&&s.SessionId===scope.SessionId).flatMap(s=>
    scoreCorrectionHistory(groups.get(s.__id||s.SheetId)||[],s.AssessmentComponents,s)
      .map(row=>({...row,subject:names.get(s.SubjectId)||s.SubjectName||'Unnamed subject'})))
    .sort((a,b)=>String(b.changedAt).localeCompare(String(a.changedAt)));
}

export function scoreCorrectionHistory(events, components = [], sheet = {}) {
  // Track the latest event even when a change is hidden as a duplicate or initial entry.
  const latest=new Map();
  const keyFor=(ref,id)=>JSON.stringify([clean(ref).toLowerCase(),id]);
  const fields=new Map();
  for(const component of components||[]){
    for(const part of component.ScoreParts?.length?component.ScoreParts:[null]){
      const label=[component.Name||component.Id,part?.Id].filter(Boolean).join(' / ');
      fields.set(label,fields.has(label)?null:[component.Id,part?.Id].filter(Boolean).join(':'));
    }
  }
  function track(event,ref,id){
    if(!id)return;
    const key=keyFor(ref,id),stamp=event.__createTime||event.Timestamp;
    const old=latest.get(key);
    if(!old||stamp>old.stamp)latest.set(key,{stamp});
  }
  for(const event of events){
    for(const pupil of event.ScoreCorrections||[])for(const cell of pupil.Cells||[])track(event,pupil.StudentRef,cell.CellId);
    for(const c of event.Changes||[])track(event,c.StudentRef,fields.get(c.Field));
  }
  function candidate(event,ref,id,before,after){
    const stamp=event.__createTime||event.Timestamp;
    if(!id||!stamp||!event.AuditId||!sheet.__updateTime||sheet.Status!=='Draft'||sheet.ScoreEditingReactivated!==true||
      latest.get(keyFor(ref,id))?.stamp!==stamp || !Number.isFinite(before)||!Number.isFinite(after)||before===after)return {};
    return {reversal:{SheetId:sheet.SheetId,SheetRevisionToken:sheet.__updateTime,ClassId:sheet.ClassId,ArmId:sheet.ArmId,
      SubjectId:sheet.SubjectId,StudentRef:ref,CellId:id,AuditId:event.AuditId,Before:before,After:after}};
  }
  const identity = value => clean(value).toLowerCase();
  const reactivations = new Map();
  for (const event of events) {
    if (!['REACTIVATE_SCORE_EDITING','REACTIVATE_CLASS_SCORE_EDITING'].includes(event.Action)) continue;
    for (const name of [event.ActorUsername, event.Actor].filter(Boolean)) {
      reactivations.set(JSON.stringify([identity(name), event.Timestamp]), event);
    }
  }
  const history = [];
  const detailed=new Map();
  const batchKey=(event,ref,before,after)=>JSON.stringify([event.__createTime,identity(ref),String(before),String(after)]);
  for (const event of events) {
    for (const pupil of event.ScoreCorrections || []) {
      for (const cell of pupil.Cells || []) {
        const [id, part] = clean(cell.CellId).split(':');
        const label = components?.find(component => component.Id === id)?.Name || id.toUpperCase();
        const user = cell.ReactivatedByUsername || cell.ReactivatedBy || cell.AuthorisedBy;
        const match = reactivations.get(JSON.stringify([identity(user), cell.ReactivatedAt || cell.AuthorisedAt]));
        const selfAuthorised = cell.AuthorisedBy && identity(cell.AuthorisedBy) === identity(event.ActorUsername);
        if(event.__createTime){
          const key=batchKey(event,pupil.StudentRef,cell.Before?.RawScore??cell.Before?.State,cell.After?.RawScore??cell.After?.State);
          detailed.set(key,(detailed.get(key)||0)+1);
        }
        history.push({
          ...candidate(event,pupil.StudentRef,cell.CellId,cell.Before?.RawScore,cell.After?.RawScore),
          studentRef:pupil.StudentRef, assessment:[label,part].filter(Boolean).join(' · '),
          before:cell.Before?.RawScore ?? cell.Before?.State ?? 'Unrecorded',
          after:cell.After?.RawScore ?? cell.After?.State ?? 'Unrecorded',
          reactivatedBy:match?.Actor || cell.ReactivatedBy || cell.ReactivatedByUsername || '',
          reactivatedAt:cell.ReactivatedAt || match?.Timestamp || '',
          reactivationReason:cell.ReactivationReason || match?.Details || '',
          authorisedBy:(match && identity(cell.AuthorisedBy) === identity(user) ? match.Actor : '') ||
            (selfAuthorised ? event.Actor : '') || cell.AuthorisedBy || '',
          authorisedAt:cell.AuthorisedAt || '',
          changedBy:cell.CorrectedBy || event.Actor || event.ActorUsername,
          changedAt:cell.CorrectedAt || event.Timestamp, reason:cell.Reason || ''
        });
      }
    }
  }
  for(const event of events){
    if(!['ENTER_SCORE_CHANGES','IMPORT_SCORE_CHANGES','ROLLBACK_SCORE_CHANGES','SYNC_SCORE_CHANGES','MIGRATE_SCORE_CHANGES'].includes(event.Action)) continue;
    for(const c of event.Changes||[]){
      if(!c.StudentRef||!c.Field||(!c.Reason&&(c.Before==null||['','missing'].includes(identity(c.Before))))||String(c.Before)===String(c.After)) continue;
      const key=batchKey(event,c.StudentRef,c.Before,c.After);
      if(detailed.get(key)){detailed.set(key,detailed.get(key)-1);continue;}
      history.push({...candidate(event,c.StudentRef,fields.get(c.Field),c.Before,c.After),studentRef:c.StudentRef,assessment:c.Field,before:c.Before,after:c.After??'Missing',
        reason:c.Reason,reactivatedBy:c.ReactivatedBy,reactivatedAt:c.ReactivatedAt,reactivationReason:c.ReactivationReason,
        changedBy:event.Actor||event.ActorUsername,changedAt:event.Timestamp,source:'Activity log · '+event.Action.split('_')[0].toLowerCase()});
    }
  }
  return history.sort((a,b) => String(b.changedAt).localeCompare(String(a.changedAt)));
}
