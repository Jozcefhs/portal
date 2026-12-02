// Keep the desktop JSON contract while encoding large register tables a few
// rows at a time. A slow client only pulls the next chunk when it is ready.
function* overviewChunks(overview) {
  let chunk = '{';
  let separator = '';
  for (const [field, value] of Object.entries(overview)) {
    if (value === undefined) continue;
    chunk += separator + JSON.stringify(field) + ':';
    separator = ',';
    if (!Array.isArray(value)) {
      chunk += JSON.stringify(value);
      continue;
    }
    chunk += '[';
    for (let index = 0; index < value.length; index++) {
      chunk += (index ? ',' : '') + (JSON.stringify(value[index]) ?? 'null');
      if (chunk.length >= 32 * 1024) {
        yield chunk;
        chunk = '';
      }
    }
    chunk += ']';
  }
  yield chunk + '}';
}

export function accountsOverviewResponse(overview) {
  const chunks = overviewChunks(overview);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    pull(controller) {
      const { done, value } = chunks.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    cancel() { chunks.return(); }
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
