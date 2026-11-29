import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { serializeError } from './logger';

describe('Pino error serializer', () => {
  it('omits error bodies and nested causes that may contain credentials', async () => {
    let output = '';
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        output += String(chunk);
        callback();
      },
    });
    const testLogger = pino({ level: 'error', base: undefined, serializers: { err: serializeError } }, destination);
    const sentinel = 'SENTINEL_NOT_REAL';
    const cause = Object.assign(new Error(`nested ${sentinel}`), { body: { password: sentinel } });
    const error = Object.assign(new Error(`request failed ${sentinel}`), {
      type: 'entity.parse.failed',
      status: 400,
      body: { apiKey: sentinel },
      cause,
    });

    testLogger.error({ err: error }, 'Request failed');
    await new Promise<void>((resolve) => testLogger.flush(() => resolve()));

    expect(output).not.toContain(sentinel);
    expect(output).not.toContain('"body"');
    expect(output).not.toContain('"cause"');
    expect(output).toContain('"type":"entity.parse.failed"');
    expect(output).toContain('"status":400');
  });
});
