import { normalizeAcademicPolicy } from './academic-policy.js';
import { renderScoreRangeComment, scoreRangeForAverage } from '../../js/academic-comment-ranges.js';
import { academicAssessmentScheme, calculateAcademicStudentScore } from './academic-scorebook.js';
import { dailyAttendanceBasis } from './academic-school-calendar.js';
import { academicSubjectName } from './academic-result-subject-labels.js';
import { academicCarriedScoreReview } from './academic-carried-score-review.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();

export const ACADEMIC_TERM_RESULT_STATUSES = Object.freeze([
  'Calculated Draft',
  'Reviewed',
  'Approved',
  'Published',
  'Locked',
  'Withdrawn'
]);

const ACTIVE_SCORE_SHEET_STATUSES = new Set(['approved', 'locked']);
const INACTIVE_MEMBERSHIP_STATUSES = new Set(['withdrawn', 'inactive', 'archived']);

function rounded(value, places = 2) {
  const factor = 10 ** places;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function activeMembership(row = {}) {
  return !INACTIVE_MEMBERSHIP_STATUSES.has(lower(row.Status));
}

function uniqueIds(value = []) {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).map(clean).filter((item) => {
    const key = lower(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function rowId(row = {}, keys = []) {
  return clean(keys.map((key) => row[key]).find(Boolean));
}

function rankValues(rows, valueFor, tieMode = 'competition') {
  const ranked = [...rows].sort((left, right) => valueFor(right) - valueFor(left)
    || clean(left.StudentRef).localeCompare(clean(right.StudentRef), undefined, { numeric: true, sensitivity: 'base' }));
  let previousValue = null;
  let previousRank = 0;
  let denseRank = 0;
  ranked.forEach((row, index) => {
    const value = valueFor(row);
    if (previousValue === null || Math.abs(value - previousValue) > 0.0001) {
      denseRank += 1;
      previousRank = tieMode === 'competition' ? index + 1 : denseRank;
      previousValue = value;
    }
    row.__rank = previousRank;
  });
  return ranked;
}

export function attendanceForStudent(rows = [], studentRef = '', options = {}) {
  const summary = { Present: 0, Absent: 0, Late: 0, Excused: 0, LeftEarly: 0, Total: 0 };
  rows.filter((row) => lower(row.StudentRef) === lower(studentRef)).forEach((row) => {
    const key = clean(row.Status).replace(/\s+/g, '');
    if (Object.hasOwn(summary, key)) summary[key] += 1;
    summary.Total += 1;
  });
  summary.Attended = summary.Present + summary.Late + summary.LeftEarly;
  summary.SchoolDaysOpen = options.SchoolDaysOpen ?? null;
  const denominator = options.Mode === 'Daily' && summary.SchoolDaysOpen !== null ? summary.SchoolDaysOpen : summary.Total;
  summary.AttendancePercentage = denominator ? rounded((Math.min(summary.Attended, denominator) / denominator) * 100, 1) : 0;
  return summary;
}

function percentileBand(position, assessed) {
  if (!position || !assessed) return '';
  const percentile = (position / assessed) * 100;
  if (percentile <= 25) return 'Top quartile';
  if (percentile <= 50) return 'Upper half';
  if (percentile <= 75) return 'Lower half';
  return 'Fourth quartile';
}

function gradeForPercentage(policy, percentage) {
  return (policy.Assessment.GradeBands || []).find((band) => (
    Number(percentage) >= Number(band.MinimumPercentage)
      && Number(percentage) <= Number(band.MaximumPercentage) + 0.0001
  )) || null;
}

function promotionBenchmark(policy = {}, schoolStage = '') {
  const promotion = policy.Promotion || {};
  if (lower(promotion.Mode) === 'division-rules' && lower(schoolStage) === 'junior-secondary') {
    return promotion.JuniorSecondary?.PromotedMinimumAverage ?? null;
  }
  return promotion.MinimumOverallAverage ?? null;
}

export function academicAutomaticResultComments(result = {}, policyInput = {}) {
  const policy = normalizeAcademicPolicy(policyInput);
  const subjects = [...(result.Subjects || [])].filter((row) => Number.isFinite(Number(row.Total ?? row.WeightedTotal)));
  const weakest = subjects.sort((left, right) => Number(left.Total ?? left.WeightedTotal) - Number(right.Total ?? right.WeightedTotal))[0];
  const weakestName = academicSubjectName(weakest);
  const weakestScore = Number(weakest?.Total ?? weakest?.WeightedTotal ?? 0);
  const failed = subjects.filter((row) => ['probation', 'fail'].includes(lower(row.Classification)));
  const benchmark = promotionBenchmark(policy, result.SchoolStage);
  const average = Number(result.OverallAverage || 0);
  const attention = weakestName ? ` Greater attention to ${weakestName} will strengthen the overall result.` : '';
  const TeacherRemark = failed.length || weakestScore < 50
    ? `A steady effort is evident.${attention} Regular revision and guided practice are recommended.`
    : weakestName
      ? `A commendable performance has been recorded. Continue consistent study habits, with further practice in ${weakestName}.`
      : 'A commendable performance has been recorded. Continue consistent study habits.';
  let PrincipalRemark = 'Performance will remain subject to the school’s approved promotion criteria.';
  const seniorPolicy = policy.Promotion?.SeniorSecondary || {};
  if (lower(policy.Promotion?.Mode) === 'division-rules' && lower(result.SchoolStage) === 'senior-secondary') {
    const coreSubjects = subjects.filter((row) => row.IsCore);
    const creditMinimum = Number(seniorPolicy.CreditMinimumPercentage ?? 50);
    const coreCredits = coreSubjects.filter((row) => Number(row.Total ?? row.WeightedTotal) >= creditMinimum).length;
    const expectedCredits = Number(seniorPolicy.PromotedMinimumCredits ?? 0);
    PrincipalRemark = coreCredits >= expectedCredits
      ? `Current performance meets the configured senior promotion indicator of at least ${expectedCredits} Core credits.`
      : `Current performance records ${coreCredits} Core credit${coreCredits === 1 ? '' : 's'} and needs improvement to meet the configured minimum of ${expectedCredits}.`;
    PrincipalRemark += `${attention} Final promotion is determined from the approved cumulative result.`;
  } else if (benchmark !== null && benchmark !== undefined) {
    PrincipalRemark = average >= Number(benchmark)
      ? `Current performance meets the configured promotion benchmark of ${Number(benchmark)}%.${attention}`
      : `Current performance is below the configured promotion benchmark of ${Number(benchmark)}%.${attention}`;
  } else if (failed.length) {
    PrincipalRemark = `Further improvement is required in ${failed.length} subject${failed.length === 1 ? '' : 's'} before final promotion review.${attention}`;
  } else {
    PrincipalRemark = `Current performance is satisfactory and will be considered with the approved promotion criteria.${attention}`;
  }
  return { TeacherRemark, PrincipalRemark };
}

const remarkFields = ['TeacherRemark', 'PrincipalRemark'];

function commentContext(result) {
  if (!result.CumulativeResultId && !result.FinalTermId) return result;
  return { ...result, Subjects: (result.Subjects || []).map(subject => ({ ...subject, Total: subject.AnnualTotal })) };
}

function recordedAutomaticComments(result) {
  if (result.AutomaticComments) return result.AutomaticComments;
  // Older results have no provenance. Only recognise wording reproducible from their own saved snapshot.
  if (!result.PolicySnapshot || !Array.isArray(result.Subjects)) return {};
  return academicAutomaticResultComments(commentContext(result), result.PolicySnapshot);
}

export function editedResultCommentOrigins(before, after) {
  const prior = recordedAutomaticComments(before);
  return Object.fromEntries(remarkFields.filter(field => prior[field] === before[field] && before[field] === after[field])
    .map(field => [field, prior[field]]));
}

export function applyResultCommentDefaults(row, previous, templates = {}, refresh = false) {
  const context = commentContext(row);
  const standard = academicAutomaticResultComments(context, row.PolicySnapshot);
  const range = templates?.UseScoreRanges === true ? scoreRangeForAverage(templates.ScoreRanges, row.OverallAverage) : null;
  const averageChanged = range && previous && Number(previous.OverallAverage) !== Number(row.OverallAverage);
  const prior = previous ? recordedAutomaticComments(previous) : {};
  const output = { AutomaticComments: {} };
  for (const field of remarkFields) {
    const existing = previous?.[field];
    // A deliberately cleared, previously saved comment is personalised too.
    if (previous && existing !== undefined && (!Object.hasOwn(prior, field) || prior[field] !== existing)) {
      output[field] = existing;
      continue;
    }
    const template = clean(templates?.[field]) || '{standardComment}';
    const text = range ? renderScoreRangeComment(range[field], row.OverallAverage)
      : template.replace(/\{(standardComment|average)\}/g, (_, key) => key === 'average' ? String(row.OverallAverage ?? '') : standard[field]);
    output[field] = previous && !refresh && !averageChanged && existing !== undefined ? existing : text;
    output.AutomaticComments[field] = output[field];
  }
  return output;
}

function subjectSnapshot(score, sheet, subject) {
  return {
    SubjectId: clean(score.SubjectId || sheet.SubjectId),
    SubjectName: academicSubjectName({ ...score, SubjectId: score.SubjectId || sheet.SubjectId }, subject ? [subject] : []) || 'Subject',
    SheetId: clean(sheet.SheetId),
    ScoreId: clean(score.ScoreId),
    ScoreSheetStatus: clean(sheet.Status),
    AssessmentRevisionId: clean(score.AssessmentRevisionId || sheet.AssessmentRevisionId),
    ComponentScores: (score.ComponentScores || []).map((component) => ({
      ComponentId: clean(component.ComponentId),
      ComponentName: clean(component.ComponentName || (sheet.AssessmentComponents || []).find(row => row.Id === component.ComponentId)?.Name),
      State: clean(component.State),
      RawScore: component.RawScore ?? null,
      MaximumScore: component.MaximumScore ?? null,
      WeightPercentage: component.WeightPercentage ?? null,
      ...(Array.isArray(component.Parts) ? { Parts: component.Parts.map((part) => ({
        PartId: clean(part.PartId), State: clean(part.State), RawScore: part.RawScore ?? null,
        MaximumScore: part.MaximumScore ?? null, Note: clean(part.Note)
      })) } : {}),
      Note: clean(component.Note)
    })),
    WeightedTotal: Number(score.WeightedTotal ?? score.Percentage ?? 0),
    Total: Number(score.Percentage ?? score.WeightedTotal ?? 0),
    Grade: clean(score.Grade),
    GradePoint: score.GradePoint ?? null,
    Remark: clean(score.Remark),
    Classification: clean(score.Classification),
    AssessedCount: 0
  };
}

function contextMatches(row = {}, options = {}) {
  return (!clean(options.SessionId) || clean(row.SessionId) === clean(options.SessionId))
    && (!clean(options.TermId) || clean(row.TermId) === clean(options.TermId))
    && (!clean(options.ClassId) || clean(row.ClassId) === clean(options.ClassId))
    && (!clean(options.ArmId) || clean(row.ArmId) === clean(options.ArmId));
}

export function calculateAcademicTermResultDrafts(input = {}) {
  const options = {
    SessionId: clean(input.SessionId), TermId: clean(input.TermId),
    ClassId: clean(input.ClassId), ArmId: clean(input.ArmId)
  };
  const memberships = (input.Memberships || []).filter(activeMembership).filter((row) => contextMatches(row, options));
  const acceptedSheetStatuses = new Set((input.AcceptedScoreSheetStatuses || [...ACTIVE_SCORE_SHEET_STATUSES]).map(lower));
  const scoreSheets = (input.ScoreSheets || []).filter((row) => contextMatches(row, options));
  const studentScores = input.StudentScores || [];
  const subjects = new Map((input.Subjects || []).flatMap(row => ['SubjectId', 'RecordId', '__id', 'Id']
    .filter(field => clean(row[field])).map(field => [lower(row[field]), row])));
  const existingResults = new Map((input.ExistingResults || []).map((row) => [lower(row.StudentRef), row]));
  const policy = normalizeAcademicPolicy(input.Policy || {});
  const attendanceMode = ['Daily', 'Period', 'Subject'].find((mode) => lower(mode) === lower(input.AttendanceMode)) || 'Daily';
  const calendar = input.SchoolCalendar || null;
  const basis = dailyAttendanceBasis(input.TermDates, calendar, attendanceMode === 'Daily' ? input.RegisterLastDay : '',
    input.AsOfDate || new Date(Date.now() + 3600000).toISOString().slice(0,10));
  const schoolDaysOpen = basis.openDays;
  const attendanceRows = (input.Attendance || []).filter((row) => contextMatches(row, options)
    && lower(row.Mode || 'Daily') === lower(attendanceMode) && basis.includes(row.AttendanceDate));
  const positionMode = lower(policy.Position.Mode);
  const scoreEligibilityLabel = clean(input.ScoreEligibilityLabel) || 'Approved or Locked';
  const completeScoreLabel = clean(input.CompleteScoreLabel) || 'approved';
  const issues = [];
  if (!memberships.length) issues.push('No active students are assigned to this classroom for the selected term.');
  if (positionMode === 'unconfigured') issues.push('Activate a position policy before calculating term results.');
  const globalIssueCount = issues.length;
  const pendingResults = [];

  const sheetsBySubject = new Map();
  scoreSheets.forEach((sheet) => {
    if (!sheetsBySubject.has(lower(sheet.SubjectId)) || acceptedSheetStatuses.has(lower(sheet.Status))) sheetsBySubject.set(lower(sheet.SubjectId), sheet);
  });
  const scoresBySheetStudent = new Map(studentScores.map((row) => [`${lower(row.SheetId)}|${lower(row.StudentRef)}`, row]));
  const membershipCounts = new Map(), scoreCounts = new Map();
  memberships.forEach(row=>{const key=lower(row.StudentRef);membershipCounts.set(key,(membershipCounts.get(key)||0)+1);});
  studentScores.forEach(row=>{const key=`${lower(row.SheetId)}|${lower(row.StudentRef)}`;scoreCounts.set(key,(scoreCounts.get(key)||0)+1);});

  let results = memberships.map((membership) => {
    const issueStart = issues.length;
    const studentRef = clean(membership.StudentRef);
    if (membershipCounts.get(lower(studentRef)) > 1) issues.push(`${studentRef} has duplicate active memberships in this classroom. Resolve the placement references while preserving history.`);
    const subjectIds = uniqueIds(membership.SubjectIds)
      .filter((subjectId) => subjects.get(lower(subjectId))?.AssessmentCategory !== 'TimetableOnly');
    const coreSubjectIds = new Set(uniqueIds(membership.CoreSubjectIds).map(lower));
    if (!subjectIds.length) issues.push(`${studentRef} has no graded subjects assigned.`);
    const Subjects = subjectIds.flatMap((subjectId) => {
      const sheet = sheetsBySubject.get(lower(subjectId));
      if (!sheet) {
        issues.push(`${studentRef}: ${subjects.get(lower(subjectId))?.Name || subjectId} has no ${scoreEligibilityLabel} score sheet.`);
        return [];
      }
      const score = scoresBySheetStudent.get(`${lower(sheet.SheetId)}|${lower(studentRef)}`);
      const carriedApproval = acceptedSheetStatuses.has(lower(academicCarriedScoreReview(score, sheet)?.Status));
      if (!acceptedSheetStatuses.has(lower(sheet.Status)) && !carriedApproval) {
        issues.push(`${studentRef}: ${subjects.get(lower(subjectId))?.Name || subjectId} has no ${scoreEligibilityLabel} score sheet.`);
        return [];
      }
      if (scoreCounts.get(`${lower(sheet.SheetId)}|${lower(studentRef)}`) > 1) {
        issues.push(`${studentRef}: ${subjects.get(lower(subjectId))?.Name || subjectId} has duplicate score records requiring review.`);
        return [];
      }
      if (!carriedApproval && (sheet.PendingStudentRefs || []).some(ref => lower(ref) === lower(studentRef))) {
        issues.push(`${studentRef}: ${subjects.get(lower(subjectId))?.Name || subjectId} is pending completion and review.`);
        return [];
      }
      if (!score || lower(score.CompletionStatus) !== 'complete') {
        issues.push(`${studentRef}: ${subjects.get(lower(subjectId))?.Name || subjectId} has no complete ${completeScoreLabel} score.`);
        return [];
      }
      if (clean(score.AssessmentRevisionId) !== clean(sheet.AssessmentRevisionId)) {
        issues.push(`${studentRef}: ${subjects.get(lower(subjectId))?.Name || subjectId} uses a different assessment revision from its approved score sheet.`);
        return [];
      }
      return [{ ...subjectSnapshot(score, sheet, subjects.get(lower(subjectId))), IsCore: coreSubjectIds.has(lower(subjectId)) }];
    });
    const TotalScore = rounded(Subjects.reduce((total, row) => total + Number(row.Total || 0), 0));
    const OverallAverage = Subjects.length ? rounded(TotalScore / Subjects.length) : 0;
    const overallBand = gradeForPercentage(policy, OverallAverage);
    const existing = existingResults.get(lower(studentRef));
    if (issues.length > issueStart) pendingResults.push({StudentRef:studentRef, Issues:issues.slice(issueStart)});
    return {
      ResultId: clean(input.ResultIdFor?.(membership) || existing?.ResultId),
      ResultReference: clean(input.ResultReferenceFor?.(membership) || existing?.ResultReference),
      StudentRef: studentRef,
      SessionId: options.SessionId,
      AcademicSession: clean(input.AcademicSession),
      TermId: options.TermId,
      Term: clean(input.Term),
      ClassId: options.ClassId,
      ClassName: clean(input.ClassName),
      ArmId: options.ArmId,
      ArmName: clean(input.ArmName),
      DepartmentId: clean(membership.DepartmentId),
      SchoolStage: clean(input.SchoolStage),
      ResultType: clean(input.ResultType) || 'End of Term',
      IncludedAssessmentComponentIds: uniqueIds(input.IncludedAssessmentComponentIds || []),
      Subjects,
      SubjectCount: Subjects.length,
      TotalScore,
      OverallAverage,
      OverallGrade: clean(overallBand?.Grade),
      OverallGradePoint: overallBand?.GradePoint ?? null,
      OverallRemark: clean(overallBand?.Remark),
      OverallClassification: clean(overallBand?.Classification),
      Attendance: { ...attendanceForStudent(attendanceRows, studentRef,
        { Mode: attendanceMode, SchoolDaysOpen: schoolDaysOpen }), RegisterType: attendanceMode },
      AssessedStudentCount: memberships.length,
      PositionMode: policy.Position.Mode,
      PositionTieMode: policy.Position.TieMode,
      AssessmentPolicyRevisionIds: uniqueIds(input.PolicyRevisionIds || []),
      PolicyFingerprint: clean(input.PolicyFingerprint),
      PolicySnapshot: policy,
      Status: 'Calculated Draft',
      PublicationStatus: 'Calculated Draft',
      TeacherRemark: clean(existing?.TeacherRemark),
      PrincipalRemark: clean(existing?.PrincipalRemark),
      Recommendation: clean(existing?.Recommendation)
    };
  });

  if (issues.length && (input.AllowPartialResults !== true || globalIssueCount)) return { Ready: false, Issues: [...new Set(issues)], Results: [] };
  const pendingRefs = new Set(pendingResults.map(row => lower(row.StudentRef)));
  results = results.filter(row => !pendingRefs.has(lower(row.StudentRef)));
  if (!results.length) return {Ready:false, Issues:[...new Set(issues)], Results:[], PendingResults:pendingResults};
  // Recalculating one draft still compares it with the saved classroom cohort.
  // Clone preserved snapshots: their published marks, positions and history must
  // never be rewritten as a side effect of another student's correction.
  const calculatedRefs = new Set(results.map(row => lower(row.StudentRef)));
  const preserved = (input.PreservedResults || []).filter(row => contextMatches(row, options)
    && lower(row.ResultType || 'End of Term') === lower(input.ResultType || 'End of Term')
    && !calculatedRefs.has(lower(row.StudentRef)) && !pendingRefs.has(lower(row.StudentRef))
    && !row.CalculationPending && !row.SubjectChangeRecalculationRequired
    && ['calculated draft','reviewed','approved','published','locked'].includes(lower(row.Status))
    && Array.isArray(row.Subjects) && row.Subjects.length && Number.isFinite(Number(row.OverallAverage)))
    .map(row => ({...row,Subjects:row.Subjects.map(subject => ({...subject}))}));
  const cohort = [...results, ...preserved];
  results.forEach(row => {row.AssessedStudentCount = cohort.length; row.PendingStudentCount = pendingResults.length;});

  const subjectRows = new Map();
  cohort.forEach((result) => result.Subjects.forEach((subject) => {
    const rows = subjectRows.get(lower(subject.SubjectId)) || [];
    rows.push({ StudentRef: result.StudentRef, Subject: subject });
    subjectRows.set(lower(subject.SubjectId), rows);
  }));
  subjectRows.forEach((rows) => {
    const ranked = rankValues(rows, (row) => Number(row.Subject.Total || 0), policy.Position.TieMode);
    const totals = ranked.map(row => row.Subject.Total).filter(value => clean(value) && Number.isFinite(Number(value))).map(Number);
    const highest = totals.length ? Math.max(...totals) : null;
    const lowest = totals.length ? Math.min(...totals) : null;
    const subjectAverage = totals.length ? totals.reduce((sum,total)=>sum+total,0) / totals.length : null;
    ranked.forEach((row) => {
      row.Subject.Highest = highest;
      row.Subject.Lowest = lowest;
      row.Subject.SubjectAverage = subjectAverage;
      row.Subject.AssessedCount = rows.length;
      if (['subject-only', 'internal-only'].includes(positionMode)) row.Subject.Position = row.__rank;
    });
  });

  const eligibleForOverall = cohort.filter((row) => row.SubjectCount >= policy.Position.MinimumAssessedSubjects);
  const classAverage = eligibleForOverall.length
    ? rounded(eligibleForOverall.reduce((sum, row) => sum + Number(row.OverallAverage || 0), 0) / eligibleForOverall.length)
    : 0;
  results.forEach((row) => { row.ClassAverage = classAverage; });
  const overallRanks = rankValues(eligibleForOverall, (row) => Number(row.OverallAverage || 0), policy.Position.TieMode);
  overallRanks.forEach((row) => {
    if (['exact-overall', 'internal-only'].includes(positionMode)) row.OverallPosition = row.__rank;
    if (positionMode === 'percentile-band') row.PerformanceBand = percentileBand(row.__rank, eligibleForOverall.length);
    delete row.__rank;
  });
  results.forEach((row) => {
    row.Subjects.forEach((subject) => delete subject.__rank);
    Object.assign(row, applyResultCommentDefaults(row, existingResults.get(lower(row.StudentRef)), input.CommentDefaults));
  });
  return { Ready: true, Issues: [], Results: results, Partial:pendingResults.length > 0, PendingResults:pendingResults };
}

export function academicResultMembership(membership, resultType, subjects = []) {
  const saved = lower(resultType) === 'mid-term' && membership?.MidTermSubjectSelection;
  const selection = saved ? { ...membership, SubjectIds: saved.SubjectIds, CoreSubjectIds: saved.CoreSubjectIds,
    TradeSubjectIds: saved.TradeSubjectIds, OptionalSubjectIds: saved.OptionalSubjectIds } : membership;
  // Exclude only known timetable entries. Unknown IDs still require review.
  const excluded = new Set(subjects.filter(s => s.AssessmentCategory === 'TimetableOnly')
    .flatMap(s => [s.SubjectId, s.RecordId, s.__id, s.Id]).map(lower).filter(Boolean));
  if (!selection || !excluded.size) return selection;
  const graded = { ...selection };
  for (const key of ['SubjectIds','CoreSubjectIds','TradeSubjectIds','OptionalSubjectIds']) {
    if (Array.isArray(selection[key])) graded[key] = selection[key].filter(id => !excluded.has(lower(id)));
  }
  return graded;
}

export function calculateAcademicMidTermResultDrafts(input = {}) {
  const policy = normalizeAcademicPolicy(input.Policy || {});
  const selectedIds = uniqueIds(input.ComponentIds || policy.MidTerm.ComponentIds || []);
  if (!policy.MidTerm.Enabled) return { Ready: false, Issues: ['Mid-term result release is not enabled in the active academic policy.'], Results: [] };
  if (!selectedIds.length || selectedIds.length > 2) return { Ready: false, Issues: ['Choose one or two assessment components for the mid-term result.'], Results: [] };
  const selected = policy.Assessment.Components.filter((component) => selectedIds.some((id) => lower(id) === lower(component.Id)));
  if (selected.length !== selectedIds.length) return { Ready: false, Issues: ['One or more configured mid-term components are not in the active assessment scheme.'], Results: [] };
  const notTaughtIds = uniqueIds(input.NotTaughtSubjectIds || []);
  const notTaught = new Set(notTaughtIds.map(lower));
  const reason = clean(input.NotTaughtReason);
  const memberships = (input.Memberships || []).filter(activeMembership).filter(row => contextMatches(row, input))
    .map(row => academicResultMembership(row, 'Mid-Term'));
  const assigned = new Set(memberships.flatMap(row => uniqueIds(row.SubjectIds).map(lower)));
  const catalogue = new Map((input.Subjects || []).flatMap(row => ['SubjectId', 'RecordId', '__id', 'Id']
    .filter(field => clean(row[field])).map(field => [lower(row[field]), row])));
  const issues = [];
  if (notTaughtIds.length && (!reason || reason.length > 1000)) issues.push('Enter a reason of up to 1,000 characters for subjects not taught this mid-term.');
  for (const id of notTaughtIds) {
    const subject = catalogue.get(lower(id));
    if (!subject || !assigned.has(lower(id)) || subject.AssessmentCategory === 'TimetableOnly') {
      issues.push('Choose only graded subjects assigned to students in this classroom.');
      continue;
    }
    const sheets = new Set((input.ScoreSheets || []).filter(row => contextMatches(row, input)
      && lower(row.SubjectId) === lower(id)).map(row => lower(row.SheetId)));
    const students = new Set(memberships.filter(row => uniqueIds(row.SubjectIds).some(value => lower(value) === lower(id))).map(row => lower(row.StudentRef)));
    const hasRecordedMark = component => ['numeric', 'absent', 'exempt'].includes(lower(component.State))
      || (component.RawScore !== null && component.RawScore !== undefined && component.RawScore !== '')
      || (component.Parts || []).some(hasRecordedMark);
    const recorded = (input.StudentScores || []).some(score => sheets.has(lower(score.SheetId)) && students.has(lower(score.StudentRef))
      && ((score.ComponentScores || []).some(component => selectedIds.some(value => lower(value) === lower(component.ComponentId)) && hasRecordedMark(component))
        || (!(score.ComponentScores || []).length && lower(score.CompletionStatus) === 'complete')));
    if (recorded) issues.push(`${subject.Name || subject.SubjectName || 'This subject'} already has recorded mid-term assessment marks or states. It cannot be marked as not taught.`);
  }
  if (issues.length) return {Ready:false, Issues:[...new Set(issues)], Results:[]};
  const totalWeight = selected.reduce((sum, component) => sum + component.WeightPercentage, 0);
  const scheme = academicAssessmentScheme({ Assessment: {
    ...policy.Assessment,
    Components: selected.map((component) => ({ ...component, Required: true,
      WeightPercentage: totalWeight > 0 ? component.WeightPercentage * 100 / totalWeight : 0 }))
  } });
  if (!scheme.Ready) return { Ready: false, Issues: scheme.Issues, Results: [] };
  const selectedSheets = new Set((input.ScoreSheets || []).filter(row=>contextMatches(row,input)).map(row=>lower(row.SheetId)));
  const selectedStudents = new Set(memberships.map(row=>lower(row.StudentRef)));
  const scores = (input.StudentScores || []).filter(row=>selectedSheets.has(lower(row.SheetId))
    && selectedStudents.has(lower(row.StudentRef))).map((score) => {
    const selectedScores = (score.ComponentScores || []).filter((row) => selectedIds.some((id) => lower(id) === lower(row.ComponentId)));
    let calculated;
    try { calculated = calculateAcademicStudentScore(scheme, selectedScores); }
    catch (error) {
      if (input.AllowPartialResults !== true) throw error;
      return {...score,CompletionStatus:'Incomplete'};
    }
    return {
      ...score,
      ...calculated,
      WeightedTotal: calculated.Percentage
    };
  });
  const calculation = calculateAcademicTermResultDrafts({
    ...input,
    // A full-term pending flag must not hold back a completed selected mid-term test.
    ScoreSheets:(input.ScoreSheets || []).map(row => ({...row,PendingStudentRefs:[]})),
    // Only this result calculation changes. Memberships and source scores stay intact.
    Memberships: memberships.map(row => ({...row, SubjectIds: uniqueIds(row.SubjectIds).filter(id => !notTaught.has(lower(id)))})),
    StudentScores: scores,
    ResultType: 'Mid-Term',
    IncludedAssessmentComponentIds: selectedIds,
    AcceptedScoreSheetStatuses: ['Draft', 'Submitted', 'Approved', 'Locked'],
    ScoreEligibilityLabel: 'Draft, Submitted, Approved or Locked',
    CompleteScoreLabel: 'mid-term'
  });
  if (calculation.Ready) calculation.Results.forEach(result => {
    const membership = memberships.find(row => lower(row.StudentRef) === lower(result.StudentRef));
    result.NotTaughtSubjects = uniqueIds(membership?.SubjectIds).filter(id => notTaught.has(lower(id))).map(id => ({
      SubjectId:id, SubjectName:academicSubjectName(catalogue.get(lower(id)), input.Subjects || []) || catalogue.get(lower(id))?.Name || 'Subject',
      Reason:reason, Status:'Not taught this mid-term'
    }));
  });
  return calculation;
}

export function academicTermResultTransition(currentValue, targetValue) {
  const current = ACADEMIC_TERM_RESULT_STATUSES.find((value) => lower(value) === lower(currentValue));
  const target = ACADEMIC_TERM_RESULT_STATUSES.find((value) => lower(value) === lower(targetValue));
  if (!current || !target) return { Allowed: false, RequiresReason: false };
  const normal = {
    'Calculated Draft': 'Reviewed',
    Reviewed: 'Approved',
    Approved: 'Published',
    Published: 'Locked'
  };
  if (normal[current] === target) return { Allowed: true, RequiresReason: false };
  if (['Published', 'Locked'].includes(current) && target === 'Withdrawn') return { Allowed: true, RequiresReason: true };
  if (current === 'Withdrawn' && target === 'Calculated Draft') return { Allowed: true, RequiresReason: true };
  if (['Reviewed', 'Approved'].includes(current) && target === 'Calculated Draft') return { Allowed: true, RequiresReason: true };
  return { Allowed: false, RequiresReason: false };
}
