import assert from 'node:assert/strict';

export function assertScriptVersion(html, path, minimumDate) {
  const sources = Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi), match => new URL(match[1], 'https://portal.test/'));
  const script = sources.find(source => source.pathname === '/' + path);
  const date = /^(\d{8})(?:-|$)/.exec(script?.searchParams.get('v') || '')?.[1];
  assert.ok(date && date >= minimumDate, path + ' needs a cache version dated ' + minimumDate + ' or later');
}
