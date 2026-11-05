export interface WorkerInstance {
  start: () => Promise<void>;
  stop: () => Promise<void>;
}

export function createWorker(): WorkerInstance {
  let isRunning = false;

  async function start(): Promise<void> {
    if (isRunning) {
      console.warn('Worker is already running.');
      return;
    }

    console.log('Starting TenaBridge background worker...');
    isRunning = true;
    console.log('TenaBridge background worker started successfully.');
  }

  async function stop(): Promise<void> {
    if (!isRunning) {
      console.warn('Worker is not running.');
      return;
    }

    console.log('Stopping TenaBridge background worker...');
    isRunning = false;
    console.log('TenaBridge background worker stopped successfully.');
  }

  return {
    start,
    stop,
  };
}

export async function startWorker(): Promise<WorkerInstance> {
  const worker = createWorker();
  await worker.start();
  return worker;
}
