import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  academicCumulativeTransition,
  academicPromotionTransition,
  academicTranscriptTransition,
  buildAcademicProbationResit,
  buildAcademicTranscriptDraft,
  calculateAcademicCumulativeDrafts,
  evaluateAcademicPromotionDecision
} from '../functions/lib/academic-session-outcomes.js';
import { defaultAcademicPolicy } from '../functions/lib/academic-policy.js';

const [managementSource, adminSource, verifierSource, qrSource, serviceWorkerSource, desktopSource] = await Promise.all([
  readFile(new URL('../functions/lib/academic-management.js', import.meta.url), 'utf8'),
  readFile(new URL('../js/admin.js', import.meta.url), 'utf8'),
  readFile(new URL('../functions/api/verify-academic-transcript.js', import.meta.url), 'utf8'),
  readFile(new URL('../functions/api/academic-transcript-qr.js', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../../suite/modules/academic_management.py', import.meta.url), 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return '';
    throw error;
  })
]);

function policy() {
  const value = defaultAcademicPolicy();
  value.Position.Mode = 'exact-overall';
  value.Assessment.GradeBands = [
    { Grade: 'A', MinimumPercentage: 70, MaximumPercentage: 100, GradePoint: 5, Classification: 'pass' },
    { Grade: 'B', MinimumPercentage: 50, MaximumPercentage: 69.99, GradePoint: 4, Classification: 'pass' },
    { Grade: 'F', MinimumPercentage: 0, MaximumPercentage: 49.99, GradePoint: 0, Classification: 'fail' }
  ];
  value.Cumulative.Terms = [
    { Id: 'first', TermName: 'First Term', WeightPercentage: 30, Required: true, Order: 1 },
    { Id: 'second', TermName: 'Second Term', WeightPercentage: 30, Required: true, Order: 2 },
    { Id: 'third', TermName: 'Third Term', WeightPercentage: 40, Required: true, Order: 3 }
  ];
  value.Promotion = {
    Mode: 'criteria', MinimumOverallAverage: 50, RequiredCoreSubjectIds: ['math'],
    MaximumFailedSubjects: 1, MinimumAttendancePercentage: 75, RequireAllTerms: true,
    ManualReviewMinimum: 45, ManualReviewMaximum: 49.99
  };
  return value;
}

function divisionPolicy() {
  const value = policy();
  value.Promotion = {
    Mode: 'division-rules',
    MinimumAttendancePercentage: null,
    RequireAllTerms: true,
    JuniorSecondary: {
      PromotedMinimumAverage: 54.5,
      ProbationMinimumAverage: 49.5
    },
    SeniorSecondary: {
      CreditMinimumPercentage: 50,
      ExpectedCoreSubjectCount: 5,
      PromotedMinimumCredits: 3,
      PromotedRequiredSubjectIds: ['mathematics', 'english'],
      PromotedRequiredSubjectMode: 'all',
      ProbationCreditCount: 2,
      ProbationCreditCountMode: 'exactly',
      ProbationRequiredSubjectIds: ['mathematics', 'english'],
      ProbationRequiredSubjectMode: 'any'
    }
  };
  return value;
}

function seniorCumulative(scores = {}) {
  const rows = [
    ['math', 'Mathematics'],
    ['eng', 'English'],
    ['phy', 'Physics'],
    ['chem', 'Chemistry'],
    ['bio', 'Biology']
  ].map(([SubjectId, SubjectName]) => ({
    SubjectId, SubjectName, IsCore: true, AnnualTotal: scores[SubjectId] ?? 0,
    Classification: (scores[SubjectId] ?? 0) >= 50 ? 'pass' : 'fail'
  }));
  rows.push({ SubjectId: 'trade', SubjectName: 'Trade subject', IsCore: false, AnnualTotal: 100, Classification: 'pass' });
  return {
    SchoolStage: 'senior-secondary', ClassName: 'Grade 10', OverallAverage: 55,
    Subjects: rows, MissingRequiredTerms: [], Attendance: { AttendancePercentage: 90 }
  };
}

function termResult(studentRef, term, math, english, attendance = { Present: 8, Late: 1, Total: 10, Attended: 9 }) {
  return {
    ResultId: `${studentRef}-${term}`, ResultReference: `TR-${studentRef}-${term}`,
    StudentRef: studentRef, SessionId: 's1', AcademicSession: '2026/2027', Term: term,
    Status: 'Locked', ClassId: 'c1', ArmId: 'a1', Attendance: attendance,
    Subjects: [
      { SubjectId: 'math', SubjectName: 'Mathematics', Total: math },
      { SubjectId: 'eng', SubjectName: 'English Language', Total: english }
    ]
  };
}

const memberships = [
  { StudentRef: 'DCA/001', SubjectIds: ['math', 'eng'], CoreSubjectIds: ['math', 'eng'], Status: 'Active' },
  { StudentRef: 'DCA/002', SubjectIds: ['math', 'eng'], CoreSubjectIds: ['math', 'eng'], Status: 'Active' }
];

function calculate(overrides = {}) {
  return calculateAcademicCumulativeDrafts({
    SessionId: 's1', AcademicSession: '2026/2027', FinalTermId: 't3',
    ClassId: 'c1', ClassName: 'Grade 10', ArmId: 'a1', ArmName: 'Brilliance',
    Memberships: memberships,
    TermResults: [
      termResult('DCA/001', 'First Term', 60, 70), termResult('DCA/001', 'Second Term', 70, 80), termResult('DCA/001', 'Third Term', 80, 90),
      termResult('DCA/002', 'First Term', 50, 55), termResult('DCA/002', 'Second Term', 50, 55), termResult('DCA/002', 'Third Term', 50, 55)
    ],
    Policy: policy(), PolicyRevisionIds: ['policy-r1'], PolicyFingerprint: 'policy-fingerprint',
    ResultIdFor: (row) => `cumulative-${row.StudentRef}`,
    ResultReferenceFor: (row) => `CR-${row.StudentRef}`,
    ...overrides
  });
}

test('branch defaults also generate the comments on annual results', () => {
  const output = calculate({ CommentDefaults:{TeacherRemark:'Annual average {average}%.', PrincipalRemark:'Keep growing.'} });
  assert.equal(output.Results.length, 2);
  for (const row of output.Results) {
    assert.equal(row.TeacherRemark, 'Annual average ' + row.OverallAverage + '%.');
    assert.equal(row.PrincipalRemark, 'Keep growing.');
  }
});

test('cumulative comments resolve legacy subject IDs through the loaded catalogue without changing term marks', () => {
  const id = 'subject__main__secondary__civ';
  const TermResults = ['First Term', 'Second Term', 'Third Term'].map(Term => ({
    ...termResult('DCA/001', Term, 60, 70), Subjects: [{ SubjectId: id, SubjectName: id, Total: 42 }]
  }));
  const before = structuredClone(TermResults);
  const output = calculate({ Memberships: [{ StudentRef: 'DCA/001', SubjectIds: [id], Status: 'Active' }],
    TermResults, Subjects: [{ SubjectId: id, Name: 'Civic Education' }] });
  assert.equal(output.Ready, true);
  assert.equal(output.Results[0].Subjects[0].AnnualTotal, 42);
  assert.match(output.Results[0].TeacherRemark, /Civic Education/);
  assert.deepEqual(TermResults, before);
});

test('Milestone 10 calculates weighted immutable cumulative drafts from Locked term results', () => {
  const output = calculate();
  assert.equal(output.Ready, true);
  assert.equal(output.Results.length, 2);
  const first = output.Results[0];
  assert.equal(first.Subjects[0].AnnualTotal, 71);
  assert.equal(first.Subjects[1].AnnualTotal, 81);
  assert.equal(first.OverallAverage, 76);
  assert.equal(first.ClassAverage, 64.25);
  assert.equal(first.OverallPosition, 1);
  assert.equal(first.ContributingResultIds.length, 3);
  assert.equal(first.Attendance.AttendancePercentage, 90);
  assert.equal(first.Status, 'Calculated Draft');
  assert.equal(first.PolicyFingerprint, 'policy-fingerprint');
  assert.match(first.TeacherRemark, /Mathematics/);
  assert.match(first.PrincipalRemark, /promotion benchmark/);
});

test('cumulative missing-term and missing-subject behavior follows policy choices', () => {
  const rows = calculate().Results;
  const termResults = [
    termResult('DCA/001', 'First Term', 60, 70), termResult('DCA/001', 'Third Term', 80, 90),
    termResult('DCA/002', 'First Term', 50, 55), termResult('DCA/002', 'Second Term', 50, 55), termResult('DCA/002', 'Third Term', 50, 55)
  ];
  const blocked = calculate({ TermResults: termResults });
  assert.equal(blocked.Ready, false);
  assert.ok(blocked.Issues.some((issue) => issue.includes('missing published or locked results')));

  const configured = policy();
  configured.Cumulative.MissingTermMode = 'manual-review';
  const review = calculate({ TermResults: termResults, Policy: configured, ExistingResults: rows });
  assert.equal(review.Ready, true);
  assert.equal(review.Results[0].ManualReviewRequired, true);
});

test('promotion criteria create automatic, repeat and manual-review recommendations without hardcoding decisions', () => {
  const promoted = evaluateAcademicPromotionDecision(calculate().Results[0], policy());
  assert.equal(promoted.RecommendedOutcome, 'Promoted');
  const failing = structuredClone(calculate().Results[1]);
  failing.OverallAverage = 40;
  failing.Subjects.forEach((subject) => { subject.Classification = 'fail'; subject.Grade = 'F'; });
  const repeated = evaluateAcademicPromotionDecision(failing, policy());
  assert.equal(repeated.RecommendedOutcome, 'Repeated');
  const manual = policy();
  manual.Promotion.Mode = 'manual-review';
  assert.equal(evaluateAcademicPromotionDecision(calculate().Results[0], manual).RecommendedOutcome, 'Pending');
});

test('Junior Secondary promotion uses configurable promoted, probation and not-promoted boundaries', () => {
  const configured = divisionPolicy();
  const result = {
    SchoolStage: 'junior-secondary', ClassName: 'Grade 8', Subjects: [], MissingRequiredTerms: [],
    Attendance: { AttendancePercentage: 90 }
  };
  assert.equal(evaluateAcademicPromotionDecision({ ...result, OverallAverage: 54.5 }, configured).RecommendedOutcome, 'Promoted');
  assert.equal(evaluateAcademicPromotionDecision({ ...result, OverallAverage: 54.4 }, configured).RecommendedOutcome, 'Probation');
  assert.equal(evaluateAcademicPromotionDecision({ ...result, OverallAverage: 49.5 }, configured).RecommendedOutcome, 'Probation');
  assert.equal(evaluateAcademicPromotionDecision({ ...result, OverallAverage: 49.4 }, configured).RecommendedOutcome, 'Repeated');
});

test('Senior Secondary promotion counts only department Core credits and enforces named-subject rules', () => {
  const configured = divisionPolicy();
  const promoted = evaluateAcademicPromotionDecision(seniorCumulative({ math: 70, eng: 60, phy: 55, chem: 40, bio: 30 }), configured);
  assert.equal(promoted.RecommendedOutcome, 'Promoted');
  assert.equal(promoted.CoreCreditCount, 3);
  assert.equal(promoted.CoreSubjectCount, 5);
  assert.equal(promoted.PolicyDivision, 'senior-secondary');

  const probation = evaluateAcademicPromotionDecision(seniorCumulative({ math: 70, eng: 40, phy: 55, chem: 40, bio: 30 }), configured);
  assert.equal(probation.RecommendedOutcome, 'Probation');
  assert.equal(probation.CoreCreditCount, 2);

  const notPromoted = evaluateAcademicPromotionDecision(seniorCumulative({ math: 40, eng: 40, phy: 55, chem: 60, bio: 30 }), configured);
  assert.equal(notPromoted.RecommendedOutcome, 'Repeated');
});

test('probation-class subjects count as non-passing without automatically deciding final promotion', () => {
  const configured = policy();
  configured.Promotion.MaximumFailedSubjects = 0;
  const cumulative = {
    OverallAverage: 60, MissingRequiredTerms: [],
    Attendance: { AttendancePercentage: 90 },
    Subjects: [
      { SubjectId: 'math', SubjectName: 'Mathematics', Grade: 'E', Classification: 'probation' },
      { SubjectId: 'eng', SubjectName: 'English', Grade: 'B', Classification: 'pass' }
    ]
  };
  const blocked = evaluateAcademicPromotionDecision(cumulative, configured);
  assert.equal(blocked.FailedSubjectCount, 1);
  assert.deepEqual(blocked.FailedSubjectIds, ['math']);
  assert.equal(blocked.Criteria.find((criterion) => criterion.Name === 'Required core subject Mathematics').Passed, false);
  assert.equal(blocked.RecommendedOutcome, 'Repeated');

  configured.Promotion.MaximumFailedSubjects = 1;
  configured.Promotion.RequiredCoreSubjectIds = [];
  assert.equal(evaluateAcademicPromotionDecision(cumulative, configured).RecommendedOutcome, 'Promoted');
});

test('Senior promotion pauses for review when the configured five-Core-subject curriculum is incomplete', () => {
  const configured = divisionPolicy();
  const result = seniorCumulative({ math: 70, eng: 60, phy: 55, chem: 50, bio: 50 });
  result.Subjects = result.Subjects.filter((subject) => subject.SubjectId !== 'bio');
  const decision = evaluateAcademicPromotionDecision(result, configured);
  assert.equal(decision.RecommendedOutcome, 'Pending');
  assert.equal(decision.RecommendationType, 'Curriculum Review');
});

test('student probation re-sits are optional, policy-gated and promote only after a passing recorded score', () => {
  const configured = divisionPolicy();
  configured.Promotion.ProbationResit = { Enabled: true, PassPercentage: 60 };
  const decision = {
    RecommendedOutcome: 'Probation', FinalOutcome: 'Probation', Status: 'Approved',
    PolicySnapshot: configured
  };
  const scheduled = buildAcademicProbationResit(decision, {
    ProbationResitDate: '2026-09-30', ProbationResitSubjects: 'Mathematics'
  });
  assert.equal(scheduled.ProbationResitStatus, 'Scheduled');
  assert.equal(scheduled.ProbationResitResult, 'Pending');
  assert.equal(scheduled.FinalOutcome, 'Probation');

  const passed = buildAcademicProbationResit(decision, {
    ProbationResitDate: '2026-09-30', ProbationResitScore: 36, ProbationResitMaximumScore: 50
  });
  assert.equal(passed.ProbationResitPercentage, 72);
  assert.equal(passed.ProbationResitResult, 'Passed');
  assert.equal(passed.FinalOutcome, 'Promoted');

  const failed = buildAcademicProbationResit(decision, {
    ProbationResitDate: '2026-09-30', ProbationResitScore: 29, ProbationResitMaximumScore: 50
  });
  assert.equal(failed.ProbationResitResult, 'Failed');
  assert.equal(failed.FinalOutcome, 'Probation');

  const disabled = structuredClone(decision);
  disabled.PolicySnapshot.Promotion.ProbationResit.Enabled = false;
  assert.throws(() => buildAcademicProbationResit(disabled, { ProbationResitDate: '2026-09-30' }), /not enabled/);
});

test('cumulative, promotion and transcript lifecycles require review before immutable states', () => {
  assert.equal(academicCumulativeTransition('Calculated Draft', 'Reviewed').Allowed, true);
  assert.equal(academicCumulativeTransition('Calculated Draft', 'Locked').Allowed, false);
  assert.equal(academicPromotionTransition('Approved', 'Committed').Allowed, true);
  assert.equal(academicTranscriptTransition('Approved', 'Issued').Allowed, true);
});

test('transcript drafts snapshot locked sessions, terms and committed outcomes', () => {
  const cumulative = { ...calculate().Results[0], Status: 'Locked' };
  const transcript = buildAcademicTranscriptDraft({
    TranscriptId: 'transcript-1', TranscriptNumber: 'TRN-0001', StudentRef: 'DCA/001', StudentName: 'Ada Student',
    CumulativeResults: [cumulative],
    TermResults: [termResult('DCA/001', 'First Term', 60, 70)],
    PromotionDecisions: [{
      Status: 'Committed', SessionId: 's1', AcademicSession: '2026/2027', FinalOutcome: 'Promoted',
      ProbationResitStatus: 'Completed', ProbationResitDate: '2026-09-30', ProbationResitResult: 'Passed',
      ProbationResitScore: 36, ProbationResitMaximumScore: 50, ProbationResitPercentage: 72,
      ProbationResitPassPercentage: 60
    }]
  });
  assert.equal(transcript.Status, 'Draft');
  assert.equal(transcript.Sessions.length, 1);
  assert.equal(transcript.Terms.length, 1);
  assert.equal(transcript.Outcomes[0].Outcome, 'Promoted');
  assert.equal(transcript.Outcomes[0].ProbationResit.Result, 'Passed');
  assert.equal(transcript.Outcomes[0].ProbationResit.Percentage, 72);
  assert.equal(transcript.Sessions[0].ClassAverage, 64.25);
  assert.ok(transcript.Sessions[0].GradeBands.length > 0);
  assert.ok(transcript.Sessions[0].PromotionPolicy);
});

test('Milestone 10 live actions persist outcomes, promotion destinations and immutable event history', () => {
  assert.match(managementSource, /academicCumulativeResults/);
  assert.match(managementSource, /academicPromotionDecisions/);
  assert.match(managementSource, /academicTranscripts/);
  assert.match(managementSource, /calculateAcademicCumulativeResults/);
  assert.match(managementSource, /changeAcademicCumulativeStatus/);
  assert.match(managementSource, /saveAcademicCumulativeResultRemarks/);
  assert.match(managementSource, /calculateAcademicPromotionDecisions/);
  assert.match(managementSource, /saveAcademicProbationResit/);
  assert.match(managementSource, /ACADEMIC_PROBATION_RESIT_RECALCULATION_BLOCKED/);
  assert.match(managementSource, /DestinationMembershipId/);
  assert.match(managementSource, /createAcademicTranscriptDraft/);
  assert.match(managementSource, /academicOutcomeEventWrite/);
  assert.match(managementSource, /auditWrite\(user, target\.toUpperCase\(\), 'transcript'/);
});

test('web and desktop companions expose the same session-outcome workflow without desktop packaging', {
  skip: desktopSource ? false : 'Desktop companion repository is not present in this checkout.'
}, () => {
  assert.match(adminSource, /Session outcomes/);
  assert.match(adminSource, /Cumulative results/);
  assert.match(adminSource, /data-academic-cumulative-remarks/);
  assert.match(adminSource, /Promotion decisions/);
  assert.match(adminSource, /Optional student probation re-sit/);
  assert.match(adminSource, /saveAcademicProbationResit/);
  assert.match(adminSource, /Official Transcripts/);
  assert.match(adminSource, /'Pending', 'Promoted', 'Probation', 'Repeated'/);
  assert.match(adminSource, /academic-transcript-qr/);
  assert.match(desktopSource, /\("Session Outcomes",/);
  assert.match(desktopSource, /"Pending", "Promoted", "Probation", "Repeated"/);
  assert.match(desktopSource, /Create Transcript Online/);
  assert.match(desktopSource, /calculateAcademicPromotionDecisions/);
  assert.match(desktopSource, /Student Probation Re-sit/);
  assert.match(desktopSource, /saveAcademicProbationResit/);
  assert.match(desktopSource, /build_transcript_print_html/);
});

test('Results and Session Outcomes workspaces define their classroom labels before rendering selectors', () => {
  assert.match(adminSource, /function academicTermResultsWorkspace\(data, rows\) \{\s+const classroomLabel =/);
  assert.match(adminSource, /function academicSessionOutcomesWorkspace\(data, rows\) \{\s+const classroomLabel =/);
  assert.match(adminSource, /data-academic-view-select/);
  assert.match(adminSource, /<option value="\$\{key\}"\$\{key === selectedArea/);
});

test('public transcript verification discloses validation metadata only', () => {
  assert.match(verifierSource, /PreviousIssuedVersions/);
  assert.match(verifierSource, /lower\(transcript\?\.Status\) === 'issued'/);
  assert.match(verifierSource, /TranscriptNumber/);
  assert.match(verifierSource, /SessionCount/);
  assert.doesNotMatch(verifierSource, /StudentName/);
  assert.doesNotMatch(verifierSource, /StudentRef/);
  assert.doesNotMatch(verifierSource, /Subjects/);
  assert.match(qrSource, /verify-transcript\.html/);
  assert.match(serviceWorkerSource, /verify-transcript\.html/);
  assert.match(serviceWorkerSource, /js\/verify-transcript\.js/);
});
