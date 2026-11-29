import { createDocumentIfAbsent, getDocument } from './firestore.js';

export async function deviceOrderId(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return 'QR-' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

export function usesCollectionPin(sale) {
  return sale?.OrganisationEdition === 'organization' && sale.SaleType === 'organizationStore'
    && sale.CheckoutSource === 'Public Store' && /^QR-[a-f0-9]{64}$/.test(sale.SaleNo);
}

export function paidForCollection(sale) {
  return usesCollectionPin(sale) && sale.PaymentStatus === 'Paid' && sale.Status === 'Paid'
    && !sale.RefundedAt && !sale.VoidedAt;
}

// Keep the code out of sale documents returned by payment verification and staff reports.
export async function collectionPin(env, sale, io = { createDocumentIfAbsent, getDocument }) {
  if (!paidForCollection(sale) || sale.IssuedAt) return '';
  const path = 'organizationStoreCollectionPins';
  let saved = await io.getDocument(env, path, sale.SaleNo);
  if (!saved) {
    const random = new Uint32Array(1);
    do { crypto.getRandomValues(random); } while (random[0] >= 4294960000);
    const code = String(random[0] % 10000).padStart(4, '0');
    // The prefix preserves leading zeroes through the Firestore import serializer.
    saved = (await io.createDocumentIfAbsent(env, path, sale.SaleNo, { Code: 'PIN-' + code })).document;
  }
  if (!/^PIN-\d{4}$/.test(saved?.Code)) throw new Error('Collection PIN is temporarily unavailable.');
  return saved.Code.slice(4);
}
