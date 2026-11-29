import pino from 'pino';

const safeErrorTypes = new Set([
  'entity.parse.failed',
  'entity.too.large',
  'entity.verify.failed',
  'request.aborted',
  'request.size.invalid',
  'stream.encoding.set',
  'charset.unsupported',
  'encoding.unsupported',
]);

export function serializeError(error: unknown) {
  const value = error && typeof error === 'object' ? error as { name?: unknown; type?: unknown; status?: unknown; statusCode?: unknown } : {};
  const type = typeof value.type === 'string' && safeErrorTypes.has(value.type)
    ? value.type
    : error instanceof Error && ['Error', 'SyntaxError', 'TypeError', 'RangeError', 'ReferenceError', 'URIError', 'EvalError', 'AggregateError'].includes(error.name)
      ? error.name
      : 'Error';
  const status = typeof value.status === 'number' ? value.status : value.statusCode;

  return {
    type,
    ...(typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? { status } : {}),
  };
}

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: undefined,
  serializers: { err: serializeError },
});
