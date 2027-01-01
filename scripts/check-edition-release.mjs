import {spawnSync} from 'node:child_process';
import {mkdtempSync,copyFileSync,rmSync,accessSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const portal=fileURLToPath(new URL('../', import.meta.url));
const hospital=resolve(process.env.DYNAMAX_HOSPITAL_ROOT || resolve(portal,'../hospital-continuation'));
const desktop=resolve(process.env.DYNAMAX_DESKTOP_ROOT || resolve(portal,'../release-source-3178'));
const cases=[
  ...['west','main','whole organisation'].map(x=>'hospital document backup '+x),
  'Encrypted-backup payload isolates hospital branch records across pages',
  ...['missing','merge'].map(x=>'hospital whole organisation, '+x+': one confirmed record and file sequence'),
  'hospital restores selected files once, keeps conflicts, and resumes an interrupted write',
  'desktop accounting offers the imprest actions and retirement selection',
  'desktop CBT pulls encrypted online logins into the reusable local registry'
];
for (const file of ['accounting','local_cbt','students','academic_management']) accessSync(join(desktop,'modules',file+'.py'));
accessSync(join(hospital,'functions/lib/deployment-identity.js'));
// Keep the tests unchanged. Relative imports must resolve to the hospital implementation.
const stage=mkdtempSync(join(hospital,'.release-check-'));
try {
  const files=['branch-backup','branch-restore','backup-documents'].map(name=>{
    const file=name+'.test.mjs';
    copyFileSync(join(portal,'tests',file),join(stage,file));
    return join(stage,file);
  });
  const result=spawnSync(process.execPath,['--test','--test-reporter=tap','--test-name-pattern=^('+cases.join('|')+')$',
    ...files,'tests/imprest-workflow.test.mjs','tests/student-cbt-login.test.mjs'],{
      cwd:portal,encoding:'utf8',timeout:120000,windowsHide:true,
      env:{...process.env,DYNAMAX_DESKTOP_ROOT:desktop}
    });
  if(result.error) throw result.error;
  const lines=result.stdout.split(/\r?\n/);
  const passed=lines.filter(l=>/^ok \d+ - /.test(l)).map(l=>l.replace(/^ok \d+ - /,''));
  if(result.status!==0 || !lines.includes('# pass 9') || !lines.includes('# skipped 0') ||
     !cases.every(name=>passed.includes(name))) {
    console.error(result.stdout,result.stderr);
    throw Error('Release blocked. All nine hospital and desktop checks must pass.');
  }
  console.log(passed.join('\n'),'\nRelease checks: 9 passed, 0 skipped');
} finally {rmSync(stage,{recursive:true,force:true});}
