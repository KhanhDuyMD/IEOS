import { createApp } from './app';
import { config } from './config';
import { prisma } from './db/client';
import { ensureLocalData } from './repositories';

async function main(): Promise<void> {
  await prisma.$connect();
  await ensureLocalData(prisma);
  const app = createApp(prisma);
  const server = app.listen(config.port, config.host, () => {
    console.log(`IELTS server listening at http://${config.host}:${config.port}`);
  });
  const shutdown = async (): Promise<void> => {
    server.close();
    await prisma.$disconnect();
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

main().catch(async (error: unknown) => {
  console.error(error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
