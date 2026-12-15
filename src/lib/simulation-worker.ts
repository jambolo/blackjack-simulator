import type { SimulationTask } from './types';
import { runWorkerTask } from './worker-task';

self.onmessage = (e: MessageEvent<SimulationTask>) => runWorkerTask(e.data, (m) => self.postMessage(m));
