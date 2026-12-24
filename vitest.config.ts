import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'tests/e2e/**'],
    // Integration tests spawn the Prisma CLI; one worker per core overloads the machine and times them out.
    maxWorkers: 8,
    minWorkers: 1,
  },
});
