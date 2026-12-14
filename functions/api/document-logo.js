import { requireFirestoreEnv } from '../lib/firestore.js';
import {
  documentBrandingMatchesDeployment,
  getDocumentBranding
} from '../lib/document-branding.js';
import { getWebBranding, webBrandingMatchesDeployment } from '../lib/web-branding.js';

function clean(value) {
  return String(value ?? '').trim();
}

function decodeBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

// The desktop client can sync its bundled artwork as an explicit document
// logo. Match the artwork itself so genuine custom print logos keep priority.
const platformLogos = new Set([
  '78b1ace6e9ddae27a607c9c043d71ef2f87cb60783ce60e00f154c5963996e5e', // desktop 360px export
  'fdd9f58ab93163d997e2c65a4ebec31a2f3a884b171123d164491ce1d5e57e09', // desktop original
  'abcf33f1d3f61501de9b638498b4847ee787cef5e14a8da1929e42f71c2c672b'  // portal default
]);

function logoAsset(value) {
  const match = clean(value).match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i);
  if (!match) return null;
  try { return { type: match[1].toLowerCase(), bytes: decodeBase64(match[2]) }; }
  catch { return null; }
}

async function platformLogo(asset) {
  const digest = await crypto.subtle.digest('SHA-256', asset.bytes);
  return platformLogos.has(Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''));
}

export async function onRequestGet(context) {
  try {
    requireFirestoreEnv(context.env);
    const [documentBranding, webBranding] = await Promise.all([
      getDocumentBranding(context.env).catch(() => ({})),
      getWebBranding(context.env).catch(() => ({}))
    ]);
    const forResult = new URL(context.request.url).searchParams.get('use') === 'result';
    const documentLogo = documentBrandingMatchesDeployment(context.env, documentBranding)
      ? logoAsset(documentBranding.DocumentLogoDataUrl) : null;
    let logo = documentLogo;
    if (!logo || (forResult && await platformLogo(logo))) {
      if (webBrandingMatchesDeployment(context.env, webBranding)) {
        logo = logoAsset(webBranding.WebLogoDataUrl) || documentLogo;
      }
    }
    if (!logo) return new Response(null, { status: 404 });
    return new Response(logo.bytes, {
      headers: {
        'Content-Type': logo.type,
        'Cache-Control': forResult ? 'no-cache, must-revalidate' : 'public, max-age=300, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (error) {
    return Response.json({
      ok: false,
      message: clean(error && error.message ? error.message : error)
    }, { status: error.status || 500 });
  }
}
