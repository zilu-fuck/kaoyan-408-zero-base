const missingReply = '老师暂时没有收到回复。请重试，或切到离线伴学。';
const frameLimit = 2 * 1024 * 1024;

type StreamUpdate = { status: (text: string) => void; delta: (text: string) => void };

async function readEvents(body: ReadableStream<Uint8Array>, signal: AbortSignal, update: StreamUpdate) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      // CRLF may be split between reads, so only consume complete event frames.
      const frames = buffer.split(/\r?\n\r?\n/u);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        if (frame.length > frameLimit) throw new Error(missingReply);
        const lines = frame.split(/\r?\n/u);
        const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
        if (event !== 'status' && event !== 'delta' && event !== 'done' && event !== 'error') continue;
        const source = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /u, '')).join('\n');
        let data;
        try { data = JSON.parse(source); } catch { throw new Error('老师的流式回复格式有误，请再试一次。'); }
        if (event === 'error') throw new Error(typeof data?.error === 'string' && data.error ? data.error : missingReply);
        if (event === 'done') {
          if (data?.ok === true && typeof data.reply === 'string' && data.reply.trim()) return data as { reply: string; links?: unknown };
          throw new Error(missingReply);
        }
        if (typeof data?.text === 'string') update[event](data.text);
      }
      if (buffer.length > frameLimit) throw new Error(missingReply);
    }
    throw new Error('老师的回复中途断开，请再试一次。');
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

export async function readTutorResponse(response: Response, signal: AbortSignal, update: StreamUpdate): Promise<{ reply: string; links?: unknown }> {
  if (response.ok && response.body && response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')) {
    return readEvents(response.body, signal, update);
  }
  const result = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!response.ok || result?.ok !== true || typeof result.reply !== 'string' || !result.reply.trim()) {
    throw new Error(typeof result?.error === 'string' ? result.error : missingReply);
  }
  return result;
}
