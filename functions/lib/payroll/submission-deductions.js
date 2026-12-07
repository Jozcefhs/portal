import {queryCollectionPages} from '../firestore.js';

const money = value => Math.round(value * 100) / 100;

// A draft only previews deductions. Approval consumes them in the same guarded
// commit as the payroll run, so competing runs cannot both collect a charge.
export async function pendingSubmissionDeductions(env, branchId, payDate) {
  const rows = await queryCollectionPages(env,'academicSalaryDeductions',{
    filters:[{field:'Status',op:'==',value:'Pending'}]
  });
  return rows.filter(row => row.BranchId === branchId && new Date(Date.parse(row.ConfirmedAt) + 3600000).toISOString().slice(0,10) <= payDate);
}

export function applySubmissionDeductions(calculation, profile, pending) {
  const charges = pending.filter(row => row.EmployeeId === profile.EmployeeId && row.Username === String(profile.Username || '').toLowerCase());
  if (!charges.length) return calculation;
  const kobo = charges.reduce((sum,row) => sum + row.AmountKobo,0);
  if (!charges.every(row=>Number.isSafeInteger(row.AmountKobo) && row.AmountKobo>0) || !Number.isSafeInteger(kobo))
    throw new Error('The pending academic surcharge amount needs review.');
  const total = kobo / 100;
  if (total > calculation.NetPay) throw new Error('Pending academic surcharges exceed net salary. Review the deductions before payroll.');
  return {...calculation, AcademicSurchargeReferences:charges.map(row=>row.Reference),
    OtherDeductions:[...(calculation.OtherDeductions || []),...charges.map(row=>({Name:'Late submission surcharge',Reference:row.Reference,Amount:row.AmountKobo/100}))],
    OtherDeductionTotal:money(calculation.OtherDeductionTotal+total),TotalDeductions:money(calculation.TotalDeductions+total),NetPay:money(calculation.NetPay-total)};
}

export function approveSubmissionDeductions(items,pending,runId,at) {
  const writes = [];
  for (const item of items) {
    const current = pending.filter(row=>row.EmployeeId===item.EmployeeId && row.Username===String(item.Username||'').toLowerCase());
    const refs = item.AcademicSurchargeReferences || [];
    if (current.length!==refs.length || current.some(row=>!refs.includes(row.Reference)))
      throw new Error('Pending salary deductions changed. Return this payroll run for recalculation before approval.');
    for (const row of current) {
      writes.push({collectionPath:'academicSalaryDeductions',documentId:row.Reference,updateTime:row.__updateTime,
        updateMask:['Status','RunId','ProcessedAt'],data:{Status:'Processed',RunId:runId,ProcessedAt:at}});
    }
  }
  return writes;
}
