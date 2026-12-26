import { normalizeAcademicPolicy } from './academic-policy.js';
import { academicWeightedResultComponents } from './academic-result-marks.js';
import { isFullScholarship } from './full-scholarship.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();
const money = (value) => {
  const number = Number(String(value ?? '0').replace(/,/g, ''));
  return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 100) / 100 : 0;
};

function valuesFor(record = {}, keys = []) {
  return keys.map((key) => lower(record[key])).filter(Boolean);
}

function periodsMatch(result = {}, currentPeriod = {}, dimension = 'session') {
  const resultKeys = dimension === 'term'
    ? ['TermId', 'Term', 'TermName']
    : ['SessionId', 'AcademicSession', 'Session', 'SessionName'];
  const currentKeys = dimension === 'term'
    ? ['TermId', 'Term', 'CurrentTerm']
    : ['SessionId', 'AcademicSession', 'Session', 'CurrentAcademicSession'];
  const resultValues = new Set(valuesFor(result, resultKeys));
  return valuesFor(currentPeriod, currentKeys).some((value) => resultValues.has(value));
}

export function academicResultIsPublished(result = {}) {
  const statuses = [result.Status, result.PublicationStatus].map(lower).filter(Boolean);
  return statuses.length > 0 && statuses.every(status => ['published', 'locked'].includes(status))
    && result.CalculationPending !== true && result.SubjectChangeRecalculationRequired !== true;
}

export function academicResultClearanceIsActive(clearance = {}, now = new Date()) {
  if (!clearance || lower(clearance.Status) !== 'approved') return false;
  const expiresAt = clean(clearance.ExpiresAt || clearance.ExpiryDate);
  if (!expiresAt) return true;
  const expiry = new Date(expiresAt);
  return !Number.isNaN(expiry.getTime()) && expiry.getTime() >= now.getTime();
}

export function academicFeeCategoryBalances(invoiceRows = [], ledgerRows = []) {
  const categories = new Map();
  const category = (row) => clean(row.FeeCategoryId || row.FeeCategory || row.CategoryId || row.Category);
  const add = (name, debit, credit) => {
    if (!name) return;
    const key = lower(name);
    const current = categories.get(key) || { Id: name, Debit: 0, Credit: 0, Outstanding: 0 };
    current.Debit = money(current.Debit + money(debit));
    current.Credit = money(current.Credit + money(credit));
    current.Outstanding = Math.max(0, money(current.Debit - current.Credit));
    categories.set(key, current);
  };
  const invoiceCategories = new Set();
  (invoiceRows || []).forEach((row) => {
    const name = category(row);
    if (!name) return;
    invoiceCategories.add(lower(name));
    add(name, row.Debit ?? row.Amount, 0);
  });
  (ledgerRows || []).forEach((row) => {
    const name = category(row);
    if (!name) return;
    add(name, invoiceCategories.has(lower(name)) ? 0 : row.Debit, row.Credit);
  });
  return Object.fromEntries([...categories.entries()]);
}

export function academicFinancialSummary(invoiceRows = [], ledgerRows = []) {
  const applicable = (row) => lower(row.FeeCategoryId || row.FeeCategory || row.CategoryId || row.Category) !== 'wallet';
  const invoices = (invoiceRows || []).filter(applicable);
  const ledger = (ledgerRows || []).filter(applicable);
  const invoiceDebit = invoices.reduce((total, row) => total + money(row.Debit ?? row.Amount), 0);
  const ledgerDebit = ledger.reduce((total, row) => total + money(row.Debit), 0);
  const credit = ledger.reduce((total, row) => total + money(row.Credit), 0);
  const debit = invoiceDebit > 0 ? invoiceDebit : ledgerDebit;
  return {
    TotalDebit: money(debit),
    TotalCredit: money(credit),
    OutstandingBalance: Math.max(0, money(debit - credit)),
    FeeCategoryBalances: academicFeeCategoryBalances(invoices, ledger)
  };
}

export function academicFullScholarshipFinancialSummary(fees = [], invoiceRows = [], ledgerRows = [], period = {}) {
  const codes = new Set(fees.map((fee) => lower(fee.FeeCode)).filter(Boolean));
  const applicable = (row) => codes.has(lower(row.FeeCode)) &&
    !['cancelled', 'canceled', 'void', 'reversed'].includes(lower(row.Status)) &&
    (!clean(period.AcademicSession) || lower(row.AcademicSession) === lower(period.AcademicSession)) &&
    (!clean(period.Term) || lower(row.Term) === lower(period.Term));
  const invoices = invoiceRows.filter(applicable);
  // Invoice allocations, including pooled school-fee receipts, are authoritative.
  // Do not count the same receipt again from its ledger entry or spend parent credit.
  const allocatedCredits = invoices.map((row) => ({ ...row, Debit: 0,
    Credit: Math.max(0, Math.min(money(row.Debit ?? row.Amount), money(row.Credit ?? row.PaidAmount))) }));
  const ledgerOnly = ledgerRows.filter((row) => applicable(row) &&
    !invoices.some((invoice) => lower(invoice.FeeCode) === lower(row.FeeCode)));
  return academicFinancialSummary([...invoices, ...ledgerOnly.filter((row) => money(row.Debit) > 0)],
    [...allocatedCredits, ...ledgerOnly]);
}

function accessDecision(allowed, code, message, extra = {}) {
  return { Allowed: allowed, Code: code, Message: message, ...extra };
}

export function evaluateAcademicResultAccess({
  result = {},
  policy: policyValue = {},
  hasActivePolicy = false,
  currentPeriod = {},
  finance = {},
  student = {},
  scholarshipFees = null,
  clearance = null,
  now = new Date()
} = {}) {
  if (!academicResultIsPublished(result)) {
    return accessDecision(false, 'RESULT_NOT_PUBLISHED', 'This result has not been published for parent access.');
  }
  if (!hasActivePolicy) {
    return accessDecision(false, 'ACTIVE_POLICY_REQUIRED', 'Result access is unavailable until the school activates the applicable academic policy.');
  }
  const policy = normalizeAcademicPolicy(policyValue);
  const visibility = policy.ResultAccess.VisibilityMode;
  if (visibility === 'current-term' &&
      (!periodsMatch(result, currentPeriod, 'session') || !periodsMatch(result, currentPeriod, 'term'))) {
    return accessDecision(false, 'OUTSIDE_VISIBLE_TERM', 'The school currently permits parent access to the current term result only.');
  }
  if (visibility === 'current-session' && !periodsMatch(result, currentPeriod, 'session')) {
    return accessDecision(false, 'OUTSIDE_VISIBLE_SESSION', 'The school currently permits parent access to results from the current session only.');
  }
  if (!['current-term', 'current-session', 'all-published', 'published-and-transcripts'].includes(visibility)) {
    return accessDecision(false, 'RESULT_VISIBILITY_UNCONFIGURED', 'The school has not configured parent result visibility for this period.');
  }

  const financial = policy.ResultAccess.FinancialClearance;
  // The fee configuration must have been loaded successfully. A missing snapshot
  // must not accidentally be interpreted as an empty scholarship assignment.
  if (isFullScholarship(student.BillingCategory) && Array.isArray(scholarshipFees) && !scholarshipFees.length) {
    return accessDecision(true, 'ELIGIBLE_BY_FULL_SCHOLARSHIP', 'Result access approved.', { UsedExemption: true });
  }
  const activeClearance = academicResultClearanceIsActive(clearance, now);
  if (activeClearance && financial.AllowManualExemptions) {
    return accessDecision(true, 'ELIGIBLE_BY_EXEMPTION', 'Result access approved.', { UsedExemption: true });
  }
  const totalDebit = Math.max(0, money(finance.TotalDebit));
  const totalCredit = Math.max(0, money(finance.TotalCredit));
  const outstanding = Math.max(0, money(finance.OutstandingBalance ?? totalDebit - totalCredit));
  let financiallyEligible = false;
  if (financial.Mode === 'none') financiallyEligible = true;
  else if (financial.Mode === 'any-balance') financiallyEligible = outstanding <= 0;
  else if (financial.Mode === 'minimum-paid-percentage') {
    const percentage = totalDebit > 0 ? Math.min(100, (totalCredit / totalDebit) * 100) : 100;
    financiallyEligible = percentage + 0.0001 >= Number(financial.MinimumPaidPercentage || 0);
  } else if (financial.Mode === 'maximum-outstanding') {
    financiallyEligible = outstanding <= money(financial.MaximumOutstanding);
  } else if (financial.Mode === 'selected-fee-categories') {
    const balances = finance.FeeCategoryBalances || {};
    financiallyEligible = financial.FeeCategoryIds.every((id) => money(balances[lower(id)]?.Outstanding) <= 0);
  } else if (financial.Mode === 'manual-clearance') {
    financiallyEligible = activeClearance;
  } else {
    return accessDecision(false, 'FINANCIAL_POLICY_UNCONFIGURED', 'The school has not configured financial clearance for this result period.');
  }
  return financiallyEligible
    ? accessDecision(true, 'ELIGIBLE', 'Result access approved.', { UsedExemption: false })
    : accessDecision(false, 'FINANCIAL_CLEARANCE_REQUIRED', 'This result is currently unavailable under the school’s financial-clearance policy. Please contact the school accounts office.');
}

// Older results predate the saved subject ranges. Project the same columns
// from eligible reports without changing the published documents.
export function withAcademicSubjectRanges(rows, cohort = rows) {
  const ranges = new Map();
  const key = (row,subject) => JSON.stringify([row.BranchId,row.SchoolSection,row.SessionId,row.TermId,
    row.ClassId,row.ArmId,lower(row.ResultType || 'End of Term'),lower(subject.SubjectId)]);
  for (const row of cohort) {
    if (row.CalculationPending || row.SubjectChangeRecalculationRequired ||
        !['calculated draft','reviewed','approved','published','locked'].includes(lower(row.Status || row.PublicationStatus))) continue;
    for (const subject of row.Subjects || []) {
      const total = Number(subject.Total);
      if (!subject.SubjectId || !clean(subject.Total) || !Number.isFinite(total)) continue;
      const id = key(row,subject), range = ranges.get(id);
      ranges.set(id,{Highest:Math.max(range?.Highest ?? total,total),Lowest:Math.min(range?.Lowest ?? total,total),
        sum:(range?.sum ?? 0)+total,count:(range?.count ?? 0)+1});
    }
  }
  return rows.map(row => ({...row,Subjects:(row.Subjects || []).map(subject => {
    const range = ranges.get(key(row,subject));
    if (!range) return subject;
    return {...subject, Highest:subject.Highest ?? range.Highest, Lowest:subject.Lowest ?? range.Lowest,
      SubjectAverage:subject.SubjectAverage ?? range.sum / range.count};
  })}));
}

function publicSubjectResult(subject = {}, positionMode = 'none', snapshot = {}) {
  const output = {
    SubjectId: clean(subject.SubjectId || subject.Id),
    SubjectName: clean(subject.SubjectName || subject.Name || subject.Subject),
    Total: subject.Total ?? subject.Score ?? '',
    Highest: subject.Highest ?? '',
    Lowest: subject.Lowest ?? '',
    SubjectAverage: subject.SubjectAverage ?? '',
    Grade: clean(subject.Grade),
    GradePoint: subject.GradePoint ?? subject.Point ?? '',
    Remark: clean(subject.Remark),
    WeightedComponents: academicWeightedResultComponents(subject, snapshot)
  };
  if (positionMode === 'subject-only') output.Position = subject.Position ?? subject.SubjectPosition ?? '';
  if (positionMode === 'assessed-count') output.AssessedCount = subject.AssessedCount ?? '';
  return output;
}

function publicAttendanceSummary(attendance = {}) {
  return {
    RegisterType: clean(attendance.RegisterType || attendance.Mode || 'Daily'),
    Present: Number(attendance.Present || 0),
    Absent: Number(attendance.Absent || 0),
    Late: Number(attendance.Late || 0),
    Excused: Number(attendance.Excused || 0),
    LeftEarly: Number(attendance.LeftEarly || 0),
    Total: Number(attendance.Total || 0),
    AttendancePercentage: Number(attendance.AttendancePercentage || 0)
  };
}

function publicAcademicResultPolicySnapshot(policy = {}) {
  const promotion = policy.Promotion || {};
  return {
    Assessment: {
      GradeBands: (policy.Assessment?.GradeBands || []).map((band) => ({
        Grade: clean(band.Grade),
        MinimumPercentage: band.MinimumPercentage ?? 0,
        MaximumPercentage: band.MaximumPercentage ?? 100,
        GradePoint: band.GradePoint ?? null,
        Classification: clean(band.Classification),
        Remark: clean(band.Remark)
      }))
    },
    Promotion: {
      Mode: clean(promotion.Mode),
      ProbationResit: { ...(promotion.ProbationResit || {}) },
      MinimumOverallAverage: promotion.MinimumOverallAverage ?? null,
      MaximumFailedSubjects: promotion.MaximumFailedSubjects ?? null,
      MinimumAttendancePercentage: promotion.MinimumAttendancePercentage ?? null,
      JuniorSecondary: { ...(promotion.JuniorSecondary || {}) },
      SeniorSecondary: { ...(promotion.SeniorSecondary || {}) }
    }
  };
}

export function nextAcademicTermStart(result, terms = []) {
  const current = terms.find(term => term.TermId && term.TermId === result.TermId
    && (!result.SessionId || term.SessionId === result.SessionId)
    && (!result.BranchId || term.BranchId === result.BranchId)
    && (!result.SchoolSection || lower(term.SchoolSection) === lower(result.SchoolSection)));
  if (!current?.StartDate) return '';
  const next = terms.filter(term => term.BranchId === current.BranchId
    && lower(term.SchoolSection) === lower(current.SchoolSection)
    && term.TermId !== current.TermId && term.StartDate > (current.EndDate || current.StartDate)
    && lower(term.Status) !== 'archived')
    .sort((a,b) => a.StartDate.localeCompare(b.StartDate))[0];
  if (!next || next.HideStartDateOnResults === true) return '';
  // Never jump over an unconfigured term on a numbered calendar.
  const number = term => /^(first|1st|1|term 1)$/.test(term) ? 1
    : /^(second|2nd|2|term 2)$/.test(term) ? 2 : /^(third|3rd|3|term 3)$/.test(term) ? 3 : 0;
  const ordinal = row => number(lower(row.Name).replace(/ term$/, ''));
  const from = ordinal(current), to = ordinal(next);
  if (from && to && (to !== from % 3 + 1 || (from === 3) === (current.SessionId === next.SessionId))) return '';
  return next.StartDate;
}

export function publicAcademicResult(result = {}, access = {}, policyValue = {}, terms = []) {
  const policy = normalizeAcademicPolicy(policyValue);
  const output = {
    ResultId: clean(result.ResultId || result.__id),
    ResultReference: clean(result.ResultReference || result.VerificationReference),
    AcademicSession: clean(result.AcademicSession || result.SessionName || result.SessionId),
    Term: clean(result.Term || result.TermName || result.TermId),
    ClassName: clean(result.ClassName || result.ClassId),
    ArmName: clean(result.ArmName || result.ArmId),
    SchoolStage: clean(result.SchoolStage || result.SchoolSection),
    ResultType: clean(result.ResultType || 'End of Term'),
    PublicationStatus: clean(result.PublicationStatus || result.Status),
    PublishedAt: clean(result.PublishedAt),
    Access: accessDecision(Boolean(access.Allowed), clean(access.Code), clean(access.Message), {
      UsedExemption: access.UsedExemption === true
    })
  };
  if (!access.Allowed) return output;
  output.NextTermStartDate = nextAcademicTermStart(result, terms);
  output.Subjects = (result.Subjects || result.SubjectResults || []).map((subject) => publicSubjectResult(subject, policy.Position.Mode, result.PolicySnapshot || {}));
  // A visible status explains the omitted marks without exposing staff-only reasons.
  if (lower(result.ResultType) === 'mid-term') output.NotTaughtSubjects = (result.NotTaughtSubjects || []).map(subject => ({
    SubjectName:clean(subject.SubjectName) || 'Subject', Status:'Not taught this mid-term'
  }));
  output.OverallAverage = result.OverallAverage ?? result.Average ?? '';
  output.OverallGrade = clean(result.OverallGrade || result.Grade);
  output.TotalScore = result.TotalScore ?? result.Total ?? '';
  output.ClassAverage = result.ClassAverage ?? '';
  output.TeacherRemark = clean(result.TeacherRemark || result.FormTeacherRemark);
  output.PrincipalRemark = clean(result.PrincipalRemark || result.HeadTeacherRemark);
  output.OverallRemark = clean(result.OverallRemark);
  output.Recommendation = clean(result.Recommendation);
  output.Attendance = publicAttendanceSummary(result.Attendance || result.AttendanceSummary || {});
  output.PolicySnapshot = publicAcademicResultPolicySnapshot(policy);
  if (policy.Position.Mode === 'exact-overall') output.OverallPosition = result.OverallPosition ?? result.Position ?? '';
  if (policy.Position.Mode === 'percentile-band') output.PerformanceBand = clean(result.PerformanceBand || result.PercentileBand);
  if (policy.Position.Mode === 'assessed-count') output.AssessedStudentCount = result.AssessedStudentCount ?? '';
  return output;
}
