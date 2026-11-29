import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createSecureContext } from 'node:tls';

const portValue = process.env.PORT ?? '3210';
const port = Number(portValue);
if (!/^\d+$/.test(portValue) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const tlsKeyPath = process.env.IEOS_TLS_KEY_PATH ? path.resolve(process.env.IEOS_TLS_KEY_PATH) : null;
const tlsCertPath = process.env.IEOS_TLS_CERT_PATH ? path.resolve(process.env.IEOS_TLS_CERT_PATH) : null;
if (Boolean(tlsKeyPath) !== Boolean(tlsCertPath)) {
  throw new Error('IEOS_TLS_KEY_PATH and IEOS_TLS_CERT_PATH must be set together.');
}

if (tlsKeyPath && tlsCertPath) {
  let key: Buffer;
  let cert: Buffer;
  try {
    key = readFileSync(tlsKeyPath);
    cert = readFileSync(tlsCertPath);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`TLS configuration could not be loaded: ${detail}`);
  }
  try {
    createSecureContext({ key, cert });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`TLS configuration is invalid: ${detail}`);
  }
}

export const config = {
  host: '127.0.0.1',
  port,
  tlsKeyPath,
  tlsCertPath,
  learnerId: 'local-learner',
};
