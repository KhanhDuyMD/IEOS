import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  appListen: vi.fn(),
  httpsListen: vi.fn(),
  createHttpsServer: vi.fn(),
  createApp: vi.fn(),
  preflightDatabase: vi.fn(),
  ensureLocalData: vi.fn(),
  recoverExpiredWritingAssessments: vi.fn(),
  resumeDiagnosticStudyPlanJobs: vi.fn(),
  readFileSync: vi.fn(() => Buffer.from('fixture')),
  existsSync: vi.fn(() => false),
  config: {
    port: 3210,
    host: '127.0.0.1',
    tlsKeyPath: null as string | null,
    tlsCertPath: null as string | null,
  },
}));

vi.mock('node:https', () => ({
  createServer: mocks.createHttpsServer,
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    existsSync: mocks.existsSync,
    readFileSync: mocks.readFileSync,
  };
});

vi.mock('./app', () => ({
  createApp: mocks.createApp,
}));

vi.mock('./config', () => ({
  config: mocks.config,
}));

vi.mock('./db/client', () => ({
  databaseFilePath: 'D:\\IEOS\\tmp-main-test.db',
  prisma: { $disconnect: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('./schema-preflight', () => ({
  preflightDatabase: mocks.preflightDatabase,
}));

vi.mock('./repositories', () => ({
  ensureLocalData: mocks.ensureLocalData,
  recoverExpiredWritingAssessments: mocks.recoverExpiredWritingAssessments,
}));

vi.mock('./tutor-service', () => ({
  resumeDiagnosticStudyPlanJobs: mocks.resumeDiagnosticStudyPlanJobs,
}));

import { main } from './main';

describe('server startup recovery gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.config.tlsKeyPath = null;
    mocks.config.tlsCertPath = null;
    mocks.preflightDatabase.mockResolvedValue(undefined);
    mocks.ensureLocalData.mockResolvedValue(undefined);
    mocks.recoverExpiredWritingAssessments.mockResolvedValue(0);
    mocks.resumeDiagnosticStudyPlanJobs.mockResolvedValue(undefined);
    mocks.appListen.mockReturnValue({ close: vi.fn() });
    mocks.httpsListen.mockReturnValue({ close: vi.fn() });
    mocks.createHttpsServer.mockReturnValue({ listen: mocks.httpsListen });
    mocks.createApp.mockReturnValue({
      get: vi.fn(),
      use: vi.fn(),
      listen: mocks.appListen,
    });
  });

  it.each([false, true])('does not start HTTP or HTTPS listener while Tutor recovery is pending (tls=%s)', async (tls) => {
    if (tls) {
      mocks.config.tlsKeyPath = 'tls.key';
      mocks.config.tlsCertPath = 'tls.crt';
    }
    let resolveRecovery!: () => void;
    mocks.resumeDiagnosticStudyPlanJobs.mockReturnValue(new Promise<void>((resolve) => {
      resolveRecovery = resolve;
    }));

    let settled = false;
    const startup = main().then(() => {
      settled = true;
    });

    await vi.waitFor(() => expect(mocks.resumeDiagnosticStudyPlanJobs).toHaveBeenCalledOnce());
    await new Promise<void>((resolve) => setTimeout(resolve, 10));

    expect(settled).toBe(false);
    expect(mocks.appListen).not.toHaveBeenCalled();
    expect(mocks.createHttpsServer).not.toHaveBeenCalled();
    expect(mocks.httpsListen).not.toHaveBeenCalled();

    resolveRecovery();
    await startup;

    expect(settled).toBe(true);
    if (tls) {
      expect(mocks.createHttpsServer).toHaveBeenCalledOnce();
      expect(mocks.httpsListen).toHaveBeenCalledOnce();
      expect(mocks.appListen).not.toHaveBeenCalled();
    } else {
      expect(mocks.appListen).toHaveBeenCalledOnce();
      expect(mocks.createHttpsServer).not.toHaveBeenCalled();
      expect(mocks.httpsListen).not.toHaveBeenCalled();
    }
  });

  it.each([false, true])('does not start HTTP or HTTPS listener while Writing recovery is pending (tls=%s)', async (tls) => {
    if (tls) {
      mocks.config.tlsKeyPath = 'tls.key';
      mocks.config.tlsCertPath = 'tls.crt';
    }
    let resolveWritingRecovery!: (count: number) => void;
    mocks.recoverExpiredWritingAssessments.mockReturnValue(new Promise<number>((resolve) => {
      resolveWritingRecovery = resolve;
    }));

    let settled = false;
    const startup = main().then(() => {
      settled = true;
    });

    await vi.waitFor(() => expect(mocks.recoverExpiredWritingAssessments).toHaveBeenCalledOnce());
    await new Promise<void>((resolve) => setTimeout(resolve, 10));

    expect(settled).toBe(false);
    expect(mocks.resumeDiagnosticStudyPlanJobs).not.toHaveBeenCalled();
    expect(mocks.appListen).not.toHaveBeenCalled();
    expect(mocks.createHttpsServer).not.toHaveBeenCalled();
    expect(mocks.httpsListen).not.toHaveBeenCalled();

    resolveWritingRecovery(0);
    await startup;

    expect(settled).toBe(true);
    expect(mocks.resumeDiagnosticStudyPlanJobs).toHaveBeenCalledOnce();
  });

  it.each([
    ['writing recovery', 'recoverExpiredWritingAssessments'],
    ['tutor recovery', 'resumeDiagnosticStudyPlanJobs'],
  ] as const)('fails startup without starting listeners when %s rejects', async (_label, failingHook) => {
    mocks[failingHook].mockRejectedValue(new Error(`${failingHook} failed`));

    await expect(main()).rejects.toThrow(`${failingHook} failed`);

    expect(mocks.appListen).not.toHaveBeenCalled();
    expect(mocks.createHttpsServer).not.toHaveBeenCalled();
    expect(mocks.httpsListen).not.toHaveBeenCalled();
  });
});
