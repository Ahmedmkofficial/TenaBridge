import { spawnSync } from 'node:child_process';

const result = spawnSync(
  'pnpm',
  ['prisma', 'migrate', 'deploy', '--config', 'prisma.config.ts'],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        'postgresql://tenabridge:tenabridge_dev_password@localhost:55432/tenabridge_test',
    },
    stdio: 'inherit',
  },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
