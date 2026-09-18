import path from 'node:path';

export const config = {
  host: process.env.IEOS_HOST ?? '127.0.0.1',
  port: Number(process.env.PORT ?? 3210),
  tlsKeyPath: process.env.IEOS_TLS_KEY_PATH ? path.resolve(process.env.IEOS_TLS_KEY_PATH) : null,
  tlsCertPath: process.env.IEOS_TLS_CERT_PATH ? path.resolve(process.env.IEOS_TLS_CERT_PATH) : null,
  learnerId: 'local-learner',
};
