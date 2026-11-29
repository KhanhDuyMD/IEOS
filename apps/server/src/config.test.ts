import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tlsTest = vi.hoisted(() => ({ createSecureContext: vi.fn() }));

vi.mock('node:tls', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:tls')>()),
  createSecureContext: tlsTest.createSecureContext,
}));

const envKeys = ['IEOS_HOST', 'PORT', 'IEOS_TLS_KEY_PATH', 'IEOS_TLS_CERT_PATH'] as const;
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const temporaryDirs: string[] = [];

beforeEach(() => {
  for (const key of envKeys) delete process.env[key];
  tlsTest.createSecureContext.mockReset();
  tlsTest.createSecureContext.mockReturnValue({} as never);
  vi.resetModules();
});

afterEach(() => {
  for (const key of envKeys) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const directory of temporaryDirs.splice(0)) rmSync(directory, { recursive: true, force: true });
  vi.resetModules();
});

function createTlsFiles(): { keyPath: string; certPath: string } {
  const directory = mkdtempSync(path.join(tmpdir(), 'ieos-config-'));
  temporaryDirs.push(directory);
  const keyPath = path.join(directory, 'key.pem');
  const certPath = path.join(directory, 'cert.pem');
  writeFileSync(keyPath, 'test private key');
  writeFileSync(certPath, 'test certificate');
  return { keyPath, certPath };
}

describe('server configuration', () => {
  it('defaults to HTTP loopback on port 3210', async () => {
    const { config } = await import('./config');
    expect(config).toMatchObject({ host: '127.0.0.1', port: 3210, tlsKeyPath: null, tlsCertPath: null });
  });

  it('uses a valid custom HTTP port', async () => {
    process.env.PORT = '4321';
    const { config } = await import('./config');
    expect(config.port).toBe(4321);
    expect(config.tlsKeyPath).toBeNull();
  });

  it('accepts TLS paths with a custom port', async () => {
    process.env.PORT = '4431';
    const { keyPath, certPath } = createTlsFiles();
    process.env.IEOS_TLS_KEY_PATH = keyPath;
    process.env.IEOS_TLS_CERT_PATH = certPath;

    const { config } = await import('./config');

    expect(config).toMatchObject({ port: 4431, tlsKeyPath: keyPath, tlsCertPath: certPath });
    expect(tlsTest.createSecureContext).toHaveBeenCalledWith({
      key: readFileSync(keyPath),
      cert: readFileSync(certPath),
    });
  });

  it.each(['', '0', '65536', '3210.5', 'abc'])('rejects invalid PORT=%j', async (port) => {
    process.env.PORT = port;
    await expect(import('./config')).rejects.toThrow('PORT must be an integer between 1 and 65535.');
  });

  it.each([
    ['IEOS_TLS_KEY_PATH', 'key.pem', 'IEOS_TLS_CERT_PATH'],
    ['IEOS_TLS_CERT_PATH', 'cert.pem', 'IEOS_TLS_KEY_PATH'],
  ])('rejects half-configured TLS when %s is set', async (setKey, fileName, unsetKey) => {
    process.env[setKey] = fileName;
    delete process.env[unsetKey];
    await expect(import('./config')).rejects.toThrow('IEOS_TLS_KEY_PATH and IEOS_TLS_CERT_PATH must be set together.');
  });

  it('rejects missing TLS files before startup', async () => {
    process.env.IEOS_TLS_KEY_PATH = 'missing-key.pem';
    process.env.IEOS_TLS_CERT_PATH = 'missing-cert.pem';
    await expect(import('./config')).rejects.toThrow('TLS configuration could not be loaded');
  });

  it('rejects a missing TLS certificate before startup', async () => {
    const { keyPath } = createTlsFiles();
    process.env.IEOS_TLS_KEY_PATH = keyPath;
    process.env.IEOS_TLS_CERT_PATH = path.join(path.dirname(keyPath), 'missing-cert.pem');
    await expect(import('./config')).rejects.toThrow('TLS configuration could not be loaded');
  });

  it('reports invalid TLS material clearly', async () => {
    const { keyPath, certPath } = createTlsFiles();
    process.env.IEOS_TLS_KEY_PATH = keyPath;
    process.env.IEOS_TLS_CERT_PATH = certPath;
    tlsTest.createSecureContext.mockImplementation(() => { throw new Error('invalid certificate material'); });
    await expect(import('./config')).rejects.toThrow('TLS configuration is invalid: invalid certificate material');
  });

  it('ignores non-loopback IEOS_HOST values', async () => {
    process.env.IEOS_HOST = '0.0.0.0';
    const { config } = await import('./config');
    expect(config.host).toBe('127.0.0.1');
  });
});
