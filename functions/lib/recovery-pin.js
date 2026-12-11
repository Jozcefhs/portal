import { requiredDeploymentIdentity } from './deployment-identity.js';
import { getDocument, batchCommitLiteralDocuments } from './firestore.js';

const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
const invalid = () => Object.assign(new Error('This recovery code is invalid, expired or already used. Request a new code.'), {status:400});

export async function recoveryScope(env, login) {
  const {workspaceId, edition} = requiredDeploymentIdentity(env);
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode([workspaceId, edition, login.trim().toLowerCase()].join('|'))));
}

export function newRecoveryPin() {
  const sample = new Uint16Array(1);
  do { crypto.getRandomValues(sample); } while (sample[0] >= 60000);
  return String(sample[0] % 10000).padStart(4, '0');
}

export async function recoveryPinId(env, kind, scope, generation, code) {
  const secret = (kind === 'parent' && env.PARENT_SESSION_SECRET) || env.STAFF_SESSION_SECRET || env.BACKEND_SHARED_SECRET;
  if (!secret) throw new Error('Account recovery is unavailable.');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(['recovery-pin-v1',kind,scope,generation,code].join('|'))));
}

// Reserve a guess before looking up its proof. Only a successful versioned write
// buys an attempt, including when several clients try at the same time.
export async function reserveRecoveryGuess(env, kind, scope, code, read = getDocument, commit = batchCommitLiteralDocuments) {
  if (typeof scope !== 'string' || !/^[a-f0-9]{64}$/.test(scope)) throw invalid();
  const collectionPath = kind + 'PasswordRecoveryLimits';
  const rate = await read(env, collectionPath, scope);
  if (!rate?.Generation || !rate.__updateTime || !(rate.PinExpiresAt > Date.now()) || !(rate.Attempts < 5)) throw invalid();
  const target = {collectionPath, documentId:scope};
  try {
    await commit(env, [{...target, updateTime:rate.__updateTime, data:{Attempts:rate.Attempts + 1}, updateMask:['Attempts']}]);
  } catch (error) {
    if ([409,412].includes(Number(error.status)) || error.code === 'FIRESTORE_WRITE_CONFLICT') throw invalid();
    throw error;
  }
  const reserved = await read(env, collectionPath, scope);
  if (!reserved?.__updateTime || reserved.Generation !== rate.Generation) throw invalid();
  return {
    id:await recoveryPinId(env, kind, scope, rate.Generation, code),
    consume:{...target, updateTime:reserved.__updateTime, data:{Generation:''}, updateMask:['Generation']}
  };
}

