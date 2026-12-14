import { getDocument, listCollection, batchCommitDocuments, queryCollectionPages } from './firestore.js';
import { canonicalSchoolBranchId, normalizeSchoolStructure, invalidateSchoolStructureCache } from './school-scope.js';
import { assignedStaffBranches } from './staff-branch-access.js';
import { accountingJournalsForEdition } from './accounting-edition-scope.js';
import { staffRecordMatchesEdition } from './records-desk.js';
import { sectionAccessFor } from './staff-auth.js';
import { queryStaffAttendanceCollection } from './staff-attendance-storage.js';
import { canReportStaffAttendance } from './staff-time-attendance.js';
import { countCollection } from './firestore.js';
import { churchCollectionPath } from './church-foundation.js';
import { serviceCapabilities } from './church-services.js';

const clean = v => typeof v === 'string' ? v.trim().replace(/\s+/gu,' ') : '';
const key = v => clean(v).toLowerCase();
const reject = (message,status=400) => { throw Object.assign(new Error(message),{status}); };
const db = {get:getDocument,list:listCollection,query:queryCollectionPages,
  commit:(env,writes)=>batchCommitDocuments(env,writes,{literalDocumentIds:true,allowLargeAtomicBatch:true})};
const perms = ['notices','finance','people'];
const versionOf = (tree,root) => [tree?.__updateTime,root?.__updateTime].join('|');
const username = s => key(s.Username || s.username || s.__id);
const role = s => clean(s.AssignedRole || s.Role || s.role);
const active = s => !['no','false','0','inactive','disabled'].includes(String(s.Active ?? s.active ?? true).toLowerCase());
const fields = ['Edition','edition','OrganisationEdition','organisationEdition','OrganizationEdition','organizationEdition','Username','DisplayName','Active','Role','AssignedRole','BranchId','BranchIds','BranchAccess','RegionalManager','RegionalOriginalBranches'];
function eligible(staff) {
  return active(staff) && assignedStaffBranches(staff)?.length > 0 && role(staff)
    && !['Super Admin','Director','External Auditor','Auditor','Sales Personnel','Vendor User'].includes(role(staff));
}
function label(v) {
  const name=clean(v);
  if (!name || name.length>72 || /[",\u0000-\u001f]/.test(name)) reject('Use a level name up to 72 characters without quotes or commas.');
  return name;
}
function write(id,data,row,collectionPath='settings') {
  return {collectionPath,documentId:id,data,restoreJsonTypes:true,updateMask:Object.keys(data),
    ...(row ? {updateTime:row.__updateTime} : {exists:false})};
}

function hierarchy(units) {
  const byId=new Map(units.map(u=>[u.id,u]));
  const paths=new Map();
  for(const unit of units) {
    const path=[];
    let node=unit;
    while(node){
      if(path.length>=6)reject('Check the saved hierarchy.',409);
      path.unshift(node);
      node=byId.get(node.parent);
    }
    paths.set(unit.id,path);
  }
  return {byId,paths};
}

function plan(body,tree,root,staff) {
  const levels=(body.levels ?? tree?.Levels ?? ['Region','State','Area']).map(label);
  if(!levels.length || levels.length>6 || new Set(levels.map(key)).size!==levels.length ||
     levels.some(l=>['branch','branch name'].includes(key(l)))) reject('Choose one to six distinct level names above Branch.');
  const units=structuredClone(tree?.Units || []);
  const {byId,paths}=hierarchy(units);
  if([...paths.values()].some(p=>p.length>levels.length))reject('Keep each level that has saved units.');
  const siblings=new Map(units.map(u=>[u.parent+'|'+key(u.name),u]));
  function add(parent,name,existingOK) {
    const path=paths.get(parent)||[];
    name=clean(name);
    if ((parent && !byId.has(parent)) || path.length>=levels.length || !name || name.length>100) reject('Select a parent level and enter a unit name of up to 100 characters.');
    const alias=parent+'|'+key(name);
    if(siblings.has(alias)){
      if(!existingOK)reject('This unit already exists under the selected parent.');
      return siblings.get(alias);
    }
    const unit={id:crypto.randomUUID(),parent,name,manager:'',permissions:[]};
    byId.set(unit.id,unit);
    siblings.set(alias,unit);
    paths.set(unit.id,[...path,unit]);
    units.push(unit);
    return unit;
  }
  if(body.add)add(body.add.parent||'',body.add.name,false);
  const directory=normalizeSchoolStructure(root||{}).Branches;
  if(root?.Branches?.length && directory.length!==root.Branches.length)reject('Check the existing branch directory for duplicate IDs first.',409);
  const byName=new Map(), byBranch=new Map();
  for(const b of directory){
    const n=key(b.Name);
    byName.set(n,byName.has(n)?null:b);
    byBranch.set(b.Id,b);
  }
  const changed=new Map(),sample=[];
  let created=0,skipped=0;
  function link(b,id) {
    if(id && !byId.has(id))reject('Select a saved unit.');
    if((b.RegionUnit||'')===id){skipped++;return;}
    b.RegionUnit=id;
    changed.set(b.Id,b);
    if(sample.length<12)sample.push(b.Name+' → '+(paths.get(id)?.map(u=>u.name).join(' / ')||'Unassigned'));
  }
  if(body.rows){
    if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>2000)reject('Import 1 to 2,000 rows at once.');
    for(const [i,row] of body.rows.entries()){
      if(!Array.isArray(row)||row.length!==levels.length+1)reject('Check the columns on row '+(i+2)+'.');
      const Name=clean(row[0]),Id=canonicalSchoolBranchId(Name,'');
      if(!Name||Name.length>160||!/[a-z0-9]/.test(Id)||Id==='all'||/^__.*__$/.test(Id)||/[\u0000-\u001f]/.test(Name))
        reject('Invalid branch name on row '+(i+2)+'.');
      let parent='',gap=false;
      for(const value of row.slice(1)){
        if(!clean(value)){gap=true;continue;}
        if(gap)reject('Missing parent on row '+(i+2)+'.');
        parent=add(parent,value,true).id;
      }
      if(!parent)reject('Choose at least one regional level on row '+(i+2)+'.');
      let branch=byName.get(key(Name));
      if(branch===null)reject('More than one branch has this name. Assign it manually.',409);
      if(!branch){
        if(byBranch.has(Id))reject('Row '+(i+2)+' conflicts with '+byBranch.get(Id).Name+'. Use a distinct branch name.',409);
        branch={Id,Name};
        directory.push(branch);byBranch.set(Id,branch);byName.set(key(Name),branch);created++;
      }
      if(branch.RegionUnit && branch.RegionUnit!==parent)reject(Name+' is already assigned elsewhere. Use Move branches to change its region.',409);
      link(branch,parent);
    }
  }
  if(body.move){
    const {ids,unit}=body.move;
    if(!Array.isArray(ids)||!ids.length||ids.length>2000||typeof unit!=='string')reject('Select branches and a destination.');
    for(const id of ids){
      if(!byBranch.has(id))reject('Branch no longer exists.',409);
      link(byBranch.get(id),unit);
    }
  }
  if(body.assignment){
    const {id,manager,permissions}=body.assignment;
    const unit=byId.get(id);
    if(!unit||typeof manager!=='string'||!Array.isArray(permissions)||permissions.some(p=>!perms.includes(p)))reject('Check the unit, manager and permissions.');
    unit.manager=key(manager);
    unit.permissions=unit.manager?[...new Set(permissions)]:[];
  }
  if(new TextEncoder().encode(JSON.stringify(units)).length>570000)reject('The unit directory is full. Existing assignments are unchanged.',413);
  const previous=new Set((tree?.Units||[]).map(u=>u.manager).filter(Boolean));
  const scopes=new Map(units.filter(u=>u.manager).map(u=>[u.manager,new Set()]));
  for(const b of directory){
    for(const u of paths.get(b.RegionUnit)||[]) if(u.manager)scopes.get(u.manager).add(b.Id);
  }
  const staffWrites=[],effects=[];
  const people=new Map();
  for(const s of staff)people.set(username(s),people.has(username(s))?null:s);
  for(const name of new Set([...previous,...scopes.keys()])){
    const person=people.get(name);
    if(!person || !person.__updateTime)reject('Check the saved staff account for '+name+'.',409);
    const original=person.RegionalManager ? person.RegionalOriginalBranches : assignedStaffBranches(person);
    const assigned=scopes.get(name);
    if(!assigned && !person.RegionalManager)reject('The former manager account no longer matches its assignment.',409);
    if(assigned && !eligible(person))reject('Choose an active branch-scoped staff member as manager.',403);
    const ids=assigned?[...assigned]:original;
    if(!ids?.length||!original?.length||ids.some(id=>!byBranch.has(id)))reject('Every manager needs at least one valid branch. Assign branches first or remove the manager before moving the last branch.',409);
    const before=assignedStaffBranches(person)||[];
    if(!!person.RegionalManager===!!assigned && JSON.stringify(ids)===JSON.stringify(before))continue;
    const previousSet=new Set(before),nextSet=new Set(ids);
    effects.push({name,before:before.length,after:ids.length,added:ids.filter(id=>!previousSet.has(id)).length,
      removed:before.filter(id=>!nextSet.has(id)).length});
    staffWrites.push(write(person.__id,{RegionalManager:!!assigned,RegionalOriginalBranches:assigned?original:[],
      BranchAccess:'selected',BranchIds:ids,BranchId:ids[0]},person,'staffUsers'));
  }
  return {units,levels,directory,changed,staffWrites,effects,created,skipped,sample};
}

export async function regionalAction(env,user,body,io=db) {
  const owner=(user.assignedRole||user.role)==='Super Admin' && user.branchAccess==='all' && user.canSwitchBranches===true &&
    !user.assignedBranchId&&!user.assignedBranchIds?.length;
  const actor=key(user.username);
  const action=body?.action;
  if(!body || typeof body!=='object')reject('Choose a regional action.');
  if(!actor||!['school','faith','organization'].includes(user.edition)||!user.subscriptionActive||
     ['External Auditor','Vendor User','Sales Personnel'].includes(user.role))reject('Regional access is unavailable.',403);
  if(!['get','save','preview','notice','report'].includes(action))reject('Choose a regional action.');
  if((['save','preview'].includes(action)&&!owner)||(['save','notice'].includes(action)&&user.subscriptionReadOnly))reject('Organisation-wide write access required.',403);
  const [tree,root]=await Promise.all([io.get(env,'settings','regionalManagement'),io.get(env,'settings','schoolStructure')]);
  if((tree&&!tree.__updateTime)||(root&&(!root.__updateTime || (root.Branches!=null&&!Array.isArray(root.Branches)))))reject('Could not verify the saved directory.',409);
  const version=versionOf(tree,root);
  const units=tree?.Units||[], levels=tree?.Levels||['Region','State','Area'];
  const {paths,byId}=hierarchy(units);
  const allowed=assignedStaffBranches(user);
  const scope=allowed===null?null:new Set(allowed);

  const directory=normalizeSchoolStructure(root||{}).Branches;
  const visible=directory.filter(b=>owner||scope?.has(b.Id)||(!scope&&b.Id===user.branchId));
  const managed=units.filter(u=>u.manager===actor && !!scope);
  const can=(id,p)=>owner || (paths.get(id)||[]).some(u=>u.manager===actor && scope && u.permissions.includes(p));
  const under=(b,id)=>paths.get(b.RegionUnit)?.some(u=>u.id===id);
  const now=new Date().toISOString();
  const stamp={UpdatedBy:actor,UpdatedAt:now};
  if(action==='notice'||action==='report'){
    const id=body.id, branches=visible.filter(b=>under(b,id));
    if(!byId.has(id)||!branches.length)reject('Choose a unit within your scope.',403);
    if(action==='report'){
      if(!can(id,'people')&&!can(id,'finance'))reject('Regional reporting permission required.',403);
      return report(env,io,user,branches,can(id,'people'),can(id,'finance'),body,version);
    }
    const message=clean(body.message);
    if(!can(id,'notices'))reject('You cannot post here.',403);
    if(!message||message.length>600)reject('Enter a notice of 1 to 600 characters.');
    if(!owner&&directory.some(b=>under(b,id)&&!scope?.has(b.Id)))reject('Your branch coverage changed. Reload first.',403);
    const notices=[{id,message,actor,time:now},...(tree.Notices||[])].slice(0,100);
    await io.commit(env,[write('regionalManagement',{Notices:notices,...stamp},tree)]);
    return {ok:true};
  }
  const people=owner && (action!=='get'||!body.pageOnly)
    ? (await io.list(env,'staffUsers',{select:fields})).filter(row=>staffRecordMatchesEdition(row,user)) : [];
  if(action==='save'||action==='preview'){
    if(version!==body.version)reject('The directory has changed. Reload and review it again.',409);
    if(['levels','add','rows','assignment','move'].every(k=>!body[k]))reject('Choose a change to review.');
    if(body.levels&&!Array.isArray(body.levels))reject('Provide a list of level names.');
    const result=plan(body,tree,root,people);
    const {created,skipped,sample,changed,effects,staffWrites}=result;
    const summary={created,skipped,sample,effects,changed:changed.size,addedUnits:result.units.length-units.length};
    if(action==='preview')return summary;
    const writes=[write('regionalManagement',{Units:result.units,Levels:result.levels,...stamp},tree),...staffWrites];
    const old=root?.Branches||[];
    const Branches=result.directory.map((b,i)=>{
      if(i>=old.length)return b;
      if(!changed.has(b.Id))return old[i];
      return {...(typeof old[i]==='object'?old[i]:{}),...b};
    });
    writes.push(write('schoolStructure',{...(changed.size?{Branches}:{}),...stamp},root));
    for(const b of changed.values()) writes.push({collectionPath:'regionalBranches',documentId:b.Id,
      data:{BranchId:b.Id,UnitId:b.RegionUnit,...stamp},restoreJsonTypes:true});
    writes.push({collectionPath:'staffSecurityAudit',documentId:'REGION-'+crypto.randomUUID(),exists:false,
      data:{Timestamp:now,Username:actor,Action:'UPDATE REGIONAL MANAGEMENT',Details:JSON.stringify({...summary,
        assignment:body.assignment||null,previous:body.assignment?byId.get(body.assignment.id):null,levels:result.levels}),
        BranchId:'all',SourcePlatform:'Web'}});
    await io.commit(env,writes);
    invalidateSchoolStructureCache();
    return {...summary,units:result.units};
  }
  const inScope=new Set();
  for(const b of visible)for(const u of paths.get(b.RegionUnit)||[])inScope.add(u.id);
  const filtered=units.filter(u=>owner||inScope.has(u.id));
  const query=key(body.query);
  const matches=visible.filter(b=>(!body.unit || (body.unit==='-'?!b.RegionUnit:under(b,body.unit))) &&
    (!query||key(b.Name+' '+b.Id).includes(query)));
  const offset=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
  const page={total:matches.length,branches:matches.slice(offset,offset+40).map(b=>({id:b.Id,name:b.Name,unit:b.RegionUnit||''}))};
  if(body.pageOnly)return {version,...page};
  return {owner,levels,version,units:filtered.map(u=>({...u,permissions:owner||u.manager===actor?u.permissions:[]})),
    staff:people.filter(eligible).map(s=>({id:username(s),name:s.DisplayName||username(s)})),
    notices:(tree?.Notices||[]).filter(n=>owner||inScope.has(n.id)),managed:managed.map(u=>u.id),
    ...page};
}

export function journalComparison(rows,branches,edition) {
  const totals=new Map(branches.map(b=>[b.Id,{branch:b.Name,postings:0,debits:0,credits:0}]));
  for(const row of accountingJournalsForEdition(rows,edition)){
    const entry=totals.get(key(String(row.BranchId??''))||'main');
    if(!entry||key(row.Status)!=='posted')continue;
    const lines=typeof row.Lines==='string'?JSON.parse(row.Lines):row.Lines;
    if(!Array.isArray(lines)||!lines.length)reject('Check posted journal lines before reporting.',409);
    entry.postings++;
    for(const line of lines) {
      entry.debits+=Math.round(Number(line.Debit||0)*100);
      entry.credits+=Math.round(Number(line.Credit||0)*100);
    }
    if(!Number.isSafeInteger(entry.debits)||!Number.isSafeInteger(entry.credits))reject('Check invalid journal amounts before reporting.',409);
  }
  return [...totals.values()].map(row=>({...row,debits:row.debits/100,credits:row.credits/100}));
}

async function report(env,io,user,branches,people,finance,body,version){
  const {date,metric}=body;
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date)))reject('Choose the report date.');
  if(body.version!==version)reject('Regional coverage changed. Reload before running the report.',409);
  const access=await io.get(env,'settings','roleModuleAccess');
  const offset=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
  const financial=metric==='finance';
  const group=financial?branches:branches.slice(offset,offset+5);
  if((financial&&!finance)||(!financial&&!people))reject('This report is not assigned.',403);
  const moduleName={finance:'accounts',members:'members',services:'services',staff:'staffAttendance'}[metric];
  if(!moduleName||!user.allowedSections?.includes(moduleName))reject('This report requires access to the selected module.',403);
  // Reuse the global role check when no branch policy overrides it.
  let checkedDefault=false;
  for(const b of group){
    if(!access?.Scopes?.[b.Id]&&!access?.FullAccessScopes?.[b.Id]){
      if(checkedDefault)continue;
      checkedDefault=true;
    }
    const actor={...user,branchId:b.Id,activeBranchId:b.Id};
    const scoped=sectionAccessFor(actor,{Edition:user.edition,FeatureFlags:user.featureFlags,Plan:user.subscriptionPlan},access);
    const account={...actor,...scoped};
    if(!scoped.allowedSections.includes(moduleName)||(financial&&!scoped.fullAccessModules.includes('accounts')&&
      !['Super Admin','Director','Accountant','Accounts Officer'].includes(user.assignedRole||user.role))||
      (metric==='staff'&&!canReportStaffAttendance(account))||(metric==='services'&&!serviceCapabilities(account).canView)){
      reject('This report requires permission in every included branch.',403);
    }
  }
  const dated={filters:[{field:'Date',op:'==',value:date}]};
  if(financial){
    const rows=await io.query(env,'accountingJournals',{filters:[{field:'Date',op:'>=',value:date},{field:'Date',op:'<',value:new Date(Date.parse(date)+86400000).toISOString().slice(0,10)}],
      cursorField:'Date',select:['Date','BranchId','Status','Lines'],maxRows:25000});
    return {rows:journalComparison(rows,group,user.edition),next:0};
  }
  if(metric==='services' && user.edition!=='faith')reject('Service attendance applies to faith organisations.');
  const rows=await Promise.all(group.map(async b=>{
    if(metric==='staff'){
      const daily=await queryStaffAttendanceCollection(env,'daily',b.Id,{...dated,limit:1000});
      if(daily.length>=1000)reject('Use the full attendance report for this branch.',413);
      return {branch:b.Name,clockedIn:daily.filter(row=>row.FirstClockIn).length};
    }
    if(metric==='members')return {branch:b.Name,profiles:await countCollection(env,churchCollectionPath('churchMembers',b.Id))};
    return {branch:b.Name,checkIns:await countCollection(env,churchCollectionPath('churchAttendance',b.Id),
      {filters:[{field:'OccurrenceDate',op:'==',value:date}]})};
  }));
  return {rows,next:offset+group.length<branches.length?offset+group.length:0,total:branches.length};
}
