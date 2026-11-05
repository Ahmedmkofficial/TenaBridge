import { startWorker, type WorkerInstance } from './worker.js';

let worker: WorkerInstance | null = null;
let startupPromise: Promise<WorkerInstance> | null = null;
let shutdownPromise: Promise<void> | null = null;

export function handleShutdown(signal: NodeJS.Signals): Promise<void> {
  if (shutdownPromise) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    console.log(`Received ${signal}. Shutting down worker gracefully...`);

    const forceTimeout = setTimeout(() => {
      console.error('Graceful shutdown timeout exceeded. Forcing termination.');
      process.exit(1);
    }, 10000);

    try {
      let startupFailed = false;
      if (startupPromise) {
        try {
          worker = await startupPromise;
        } catch {
          startupFailed = true;
        }
      }

      if (startupFailed) {
        clearTimeout(forceTimeout);
        process.exitCode = 1;
        return;
      }

      if (worker) {
        await worker.stop();
      }

      clearTimeout(forceTimeout);
      console.log('Worker shut down successfully.');
      process.exitCode = 0;
    } catch (err: unknown) {
      clearTimeout(forceTimeout);
      console.error('Error occurred while shutting down worker:', err);
      process.exitCode = 1;
    }
  })();

  return shutdownPromise;
}

process.on('SIGINT', () => {
  void handleShutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void handleShutdown('SIGTERM');
});

try {
  startupPromise = startWorker();
  worker = await startupPromise;
} catch (err: unknown) {
  console.error('Failed to start TenaBridge background worker:', err);
  process.exitCode = 1;
}
