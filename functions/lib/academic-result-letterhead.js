import { getDocument, upsertDocument } from './firestore.js';
import { effectiveBranchProfile } from './branch-profile-settings.js';
import { canonicalSchoolBranchId } from './school-scope.js';

const clean = value => String(value ?? '').trim();
const collection = 'academicResultSignatures';

export function resultLetterhead(profile, branchId, signature) {
  const main = canonicalSchoolBranchId(branchId) === 'main';
  const fields = main ? profile : (profile.BranchOverrideValues || {});
  const name = clean(fields.ResultSignatoryName || fields.SchoolSignatoryName);
  const title = clean(fields.ResultSignatoryTitle || fields.SchoolSignatoryTitle);
  let image = '';
  if (signature) {
    if (name && signature.Signer === name) image = clean(signature.Image);
  } else if (main && !profile.BranchOverrideFields?.some(key => ['SchoolSignatoryName','ResultSignatoryName'].includes(key))) {
    image = '/api/document-stamp';
  }
  return {
    SchoolName: clean(profile.SchoolName || profile.OrganisationName || profile.OrganizationName),
    SchoolAddress: clean(fields.ResultAddress || fields.SchoolAddress), SchoolPhone: clean(fields.SchoolPhone),
    SchoolEmail: clean(fields.ResultEmail || fields.SchoolEmail),
    ResultSignatoryName: name, ResultSignatoryTitle: title,
    DocumentLogoUrl: '/api/document-logo?use=result', DocumentStampUrl: image
  };
}

export async function loadResultLetterhead(env, branchId, effectiveProfile) {
  const id = canonicalSchoolBranchId(branchId);
  const [profile, signature] = await Promise.all([
    effectiveProfile?.EffectiveBranchId === id ? effectiveProfile : getDocument(env, 'settings', 'schoolProfile')
      .then(defaults => effectiveBranchProfile(env, defaults || {}, id)),
    getDocument(env, collection, id)
  ]);
  return resultLetterhead(profile, id, signature);
}

export async function saveResultSignature(env, id, image, signer, actor) {
  const profile = await effectiveBranchProfile(env, await getDocument(env, 'settings', 'schoolProfile') || {}, id);
  const name = resultLetterhead(profile, id, null).ResultSignatoryName;
  if (image) {
    if (!name || name !== clean(signer)) throw Object.assign(new Error('Save the branch result signatory first, then upload their signature.'), {status:409});
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
    if (!match || image.length > 360000) throw Object.assign(new Error('Choose a PNG or JPEG signature under 256 KB.'), {status:400});
    const bytes = atob(match[2]);
    if (bytes.length > 262144 || !(match[1] === 'png' ? bytes.startsWith('\x89PNG\r\n\x1a\n') : bytes.startsWith('\xff\xd8\xff'))) throw Object.assign(new Error('Invalid signature image.'), {status:400});
  }
  await upsertDocument(env, collection, id, {Image:image, Signer:name, UpdatedBy:actor, UpdatedAt:new Date().toISOString()});
}
