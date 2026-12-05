import {calculateAcademicStudentScore, correspondingComponent, migrateAcademicScoreLayout, numberedCa} from './academic-scorebook.js';

const recorded = cell => ['Numeric','Absent','Exempt'].includes(cell?.State);
const evidenceFields = ['CbtScoreSources','ManualScoreCorrections'];
const cells = (component) => component?.Parts?.length ? component.Parts : component ? [component] : [];
const matchCell = (entry, id) => entry.CellId === id || entry.CellId?.startsWith(id + ':');
const component = (row, id) => row?.ComponentScores?.find(c => c.ComponentId === id);
const label = cell => cell.State === 'Numeric' ? String(cell.RawScore) : cell.State;
const display = score => cells(score).map(c => (c.PartId ? c.PartId + ' ' : '') + label(c)).join(' · ') || 'Missing';
const ca = (scheme, number) => scheme.Components.find(c => numberedCa(c) === number);
const ca3 = (scheme, scores) => component(scores, ca(scheme,'ca3')?.Id);
const signature = score => cells(score).map(c => [c.PartId || '',c.State,c.RawScore ?? null]);
const same = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key,canonical(value[key])]));
}
export async function layoutDigest(value) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(value))));
  return Array.from(new Uint8Array(bytes),b => b.toString(16).padStart(2,'0')).join('');
}
export function archivedCbtConflict(previous,definition,input) {
  const test = String(input.SourceTestId || input.ExamId || '');
  return (previous?.LayoutCbtGuards || []).some(g =>
    (test && g.TestIds.includes(test)) || ((!test || g.UnidentifiedSource) &&
      (definition.Id === g.OldComponentId || numberedCa(definition) === g.Assessment)));
}
function previousMarks(record, id) {
  // Use only a recorded transition into Missing for the exact old cell.
  return (record.ManualScoreCorrections || []).filter(e => matchCell(e,id) && recorded(e.Before)
    && e.After?.State === 'Missing' && cells(component(record,id)).some(c =>
      c.State === 'Missing' && e.CellId === (c.PartId ? id + ':' + c.PartId : id)));
}
function compareCa3(row, before, after) {
  row.ca3After = display(after);
  row.ca3Verified = same(signature(before),signature(after))
    || (!cells(before).some(c=>c.State !== 'Missing') && !cells(after).some(c=>c.State !== 'Missing'));
  if (!row.ca3Verified) throw new Error('The proposed change would alter CA3.');
}
export function reviewLayoutRow(previous, old, next, clearRecorded = false, batches = []) {
  const oldCa2 = ca(old,'ca2'), nextCa2 = ca(next,'ca2');
  const before = component(previous,oldCa2?.Id), originalCa3 = ca3(old,previous);
  const row = {StudentRef:previous.StudentRef, ca2Before:display(before), ca3Before:display(originalCa3),
    totalBefore:previous.Percentage ?? null, history:[], priorScores:[], canChooseMissing:false, ca3Verified:false};
  try {
    let prepared = previous;
    const changed = oldCa2 && nextCa2 && oldCa2.ScoreEntryMode !== nextCa2.ScoreEntryMode;
    if (changed) {
      const id = oldCa2.Id;
      const sources = (previous.CbtScoreSources || []).filter(e=>matchCell(e,id));
      const corrections = (previous.ManualScoreCorrections || []).filter(e=>matchCell(e,id));
      const receipts = batches.filter(b=>b.SheetId === previous.SheetId && b.AssessmentComponentId === id
        && b.AffectedScoreIds?.includes(previous.ScoreId));
      row.cbtRecords = [...sources.map(s=>({kind:'Attempt',reference:s.AttemptId || s.SourceAttemptId || s.SourceTestId || s.CellId})),
        ...receipts.map(s=>({kind:'Upload',reference:s.BatchId || s.SyncId || s.SourceTestId || s.RecordId}))].filter(s=>s.reference);
      if (sources.length || receipts.length) row.history.push('CBT');
      if (corrections.length) row.history.push('Correction');
      row.priorScores = previousMarks(previous,id).map(e=>e.CellId.split(':').at(-1) + ' ' + label(e.Before));
      const empty = cells(before).every(c=>c.State === 'Missing' && (c.RawScore == null || c.RawScore === ''));
      row.canChooseMissing = !empty;
      if (clearRecorded || empty) {
        prepared = {...previous, ComponentScores:previous.ComponentScores.filter(c=>c.ComponentId !== id)};
        for (const field of evidenceFields) prepared[field] = (previous[field] || []).filter(e=>!matchCell(e,id));
        row.keptMissing = true;
        row.testIds = [...new Set([...sources,...receipts].map(e=>e.SourceTestId).filter(Boolean))];
      } else if (row.history.length) {
        throw new Error('Review the recorded CA2 before choosing whether to preserve it in history and leave the new CA2 Missing.');
      }
    }
    const result = migrateAcademicScoreLayout(old,next,prepared);
    if (row.keptMissing) {
      const missing = component(result,nextCa2.Id);
      for (const cell of cells(missing)) cell.StateExplicit = true;
      for (const field of evidenceFields) result[field] ||= [];
      const guards = previous.LayoutCbtGuards || [];
      result.LayoutCbtGuards = [...guards,{Assessment:'ca2', OldComponentId:oldCa2.Id, TestIds:row.testIds,
        UnidentifiedSource:row.history.includes('CBT') && !row.testIds.length}];
    }
    row.ca2After = display(component(result,nextCa2?.Id));
    compareCa3(row,originalCa3,ca3(next,result));
    row.totalAfter = result.Percentage;
    return {row,result};
  } catch (error) {row.issue = error.message; return {row};}
}

// Scope and permission checks belong to the caller. No marks are accepted from the browser.
export function recoverLayoutRow(current, archive, old, active, recoverEarlier) {
  const saved = archive.Before, after = archive.After, oldCa2 = ca(old,'ca2');
  const row = {StudentRef:current.StudentRef, ca2Before:display(component(current,ca(active,'ca2')?.Id)),
    ca3Before:display(ca3(active,current)), totalBefore:current.Percentage, ca3Verified:false,
    savedCa2:display(component(saved,oldCa2?.Id)), priorScores:[], history:archive.History || [],cbtRecords:archive.CbtRecords || []};
  try {
    const original = structuredClone(saved.ComponentScores);
    const earlier = oldCa2 && archive.KeptMissing ? previousMarks(saved,oldCa2.Id) : [];
    row.priorScores = earlier.map(e=>e.CellId.split(':').at(-1)+' '+label(e.Before));
    if (new Set(earlier.map(e=>e.CellId)).size !== earlier.length) throw new Error('Multiple earlier corrections need individual review.');
    for (const field of evidenceFields) {
      if (!same(after[field] || [],current[field] || [])) throw new Error('Score evidence has changed since this layout was applied. Review the preserved scores alongside the current sheet.');
    }
    // Carry later edits to compatible, unaffected columns back to their semantic column.
    for (const definition of active.Components) {
      const latest = component(current,definition.Id), then = component(after,definition.Id);
      if (same(latest,then)) continue;
      const target = correspondingComponent(definition,old.Components);
      if (!target || (numberedCa(target) === 'ca2' && archive.KeptMissing)
          || target.ScoreEntryMode !== definition.ScoreEntryMode || target.MaximumScore !== definition.MaximumScore
          || !same(target.ScoreParts?.map(p=>p.MaximumScore),definition.ScoreParts?.map(p=>p.MaximumScore)) || !latest) {
        throw new Error(definition.Name+' has a later edit that cannot safely return to the old column.');
      }
      const index = original.findIndex(c=>c.ComponentId===target.Id);
      if (index<0) throw new Error('A later edit has no original destination.');
      original[index] = {...latest,ComponentId:target.Id};
    }
    if (recoverEarlier) for (const correction of earlier) {
      const target = original.find(c=>c.ComponentId===oldCa2.Id);
      const part = cells(target).find(c=>(c.PartId ? oldCa2.Id+':'+c.PartId : oldCa2.Id)===correction.CellId);
      Object.assign(part,{State:correction.Before.State,RawScore:correction.Before.RawScore ?? null});
    }
    const result = calculateAcademicStudentScore(old,original);
    for (const field of evidenceFields) result[field] = structuredClone(saved[field] || []);
    if (recoverEarlier) for (const correction of result.ManualScoreCorrections) {
      if (!earlier.some(entry=>entry.CellId===correction.CellId)) continue;
      [correction.Before,correction.After] = [correction.After,correction.Before];
      correction.LayoutRecovered = true;
    }
    result.LayoutCbtGuards = saved.LayoutCbtGuards || [];
    row.ca2After = display(component(result,oldCa2?.Id));
    compareCa3(row,ca3(active,current),ca3(old,result));
    row.totalAfter = result.Percentage;
    return {row,result};
  } catch (error) {row.issue = error.message; return {row};}
}
