// Only these school profile values are suitable for the activity register.
// Health, identity-document and authentication changes record the field name only.
const visibleFields = [
  'FirstName', 'MiddleName', 'Surname', 'DisplayName', 'ClassName', 'ClassArm', 'StudentType',
  'BillingCategory', 'EnrollmentCategory', 'AcademicProgress', 'AcademicSession', 'Term',
  'ParentName', 'ParentEmail', 'PreviousSchool', 'Status', 'StatusEffectiveDate',
  'ExpectedReturnDate', 'ProfileCompletionStatus', 'WalletCardStatus'
];
const privateFields = [
  'ParentLoginCode', 'VerificationCode', 'WalletCardId', 'NIN', 'DateOfBirth', 'Genotype', 'MedicalCondition',
  'BloodGroup', 'ResidentialAddress', 'CityArea', 'StateOfResidence', 'ParentPhone', 'EmergencyContactName',
  'EmergencyContactPhone', 'StatusReason'
];

export function studentProfileAuditWrite(before, after, actor) {
  const StudentRef = before.AdmissionNo || before.AccountRef || before.__id || '';
  const changes = [];
  for (const Field of [...visibleFields, ...privateFields]) {
    const Before = before[Field] ?? null, After = after[Field] ?? null;
    if (Before === After) continue;
    changes.push(privateFields.includes(Field)
      ? {StudentRef, Field, Before:'Private', After:'Changed'}
      : {StudentRef, Field, Before, After});
  }
  if (!changes.length) return null;
  const id = crypto.randomUUID();
  return {collectionPath:'platformSecurityAudit', documentId:id, exists:false, restoreJsonTypes:true, data:{
    AuditId:id, Timestamp:new Date().toISOString(), Action:'Update student profile', Module:'Student records',
    ActorUsername:actor.username || '', Actor:actor.displayName || actor.username || 'System', ActorRole:actor.role || '',
    BranchId:before.BranchId || 'main', SchoolSection:before.SchoolSection || '', Subject:StudentRef,
    SourcePlatform:'Web', Outcome:'Success', Method:'POST', Changes:changes
  }};
}
