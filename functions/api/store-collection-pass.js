import { getDocument } from '../lib/firestore.js';
import { collectionPin, deviceOrderId, paidForCollection } from '../lib/store-collection-pin.js';
import { requiredDeploymentIdentity } from '../lib/deployment-identity.js';
import { readJsonBody, consumeRequestAllowance, tooManyRequests } from '../lib/request-security.js';

const respond = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});

export async function readCollectionPass(env, token, io = {getDocument, collectionPin}) {
  const id = await deviceOrderId(token);
  if (!id) return respond({message:'Open this receipt on the device used for checkout.'}, 400);
  const sale = await io.getDocument(env, 'organizationCommerceSales', id);
  if (!sale) {
    const transfer = await io.getDocument(env,'directTransferRequests','DBT-'+id);
    return respond({status:transfer?.Status === 'Rejected' ? 'unavailable' : 'pending'});
  }
  if (sale.PaymentStatus === 'Pending') return respond({status:'pending'});
  if (!paidForCollection(sale) || id !== sale.SaleNo) return respond({status:'unavailable'});
  if (sale.IssuedAt) return respond({status:'collected'});
  return respond({status:'paid', pin:await io.collectionPin(env, sale), ready:sale.InventoryStatus === 'Deducted'});
}

export async function onRequestPost({env,request}) {
  try {
    if (requiredDeploymentIdentity(env).edition !== 'organization') return respond({},404);
    const {token} = await readJsonBody(request, {maxBytes:1024});
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return respond({message:'Open this receipt on the device used for checkout.'},400);
    const limit = await consumeRequestAllowance(env,request,{scope:'store-collection-pass',maximum:120,windowSeconds:60});
    if (!limit.allowed) return tooManyRequests('Please wait before checking the receipt again.',limit.retryAfter);
    return await readCollectionPass(env, token);
  } catch (error) {
    return respond({message:'Could not check collection. Please try again.'},error.status || 503);
  }
}
