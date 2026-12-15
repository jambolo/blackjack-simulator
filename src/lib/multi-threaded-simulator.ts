import type { BlackjackRules, SimulationStats, TrueCountStats, WorkerMessage, SimulationTask, PartialStats } from './types';
import { runSimulation } from './simulator';

function calculateBetSize(trueCount: number): number {
  if (trueCount <= -3) {
    return 0;
  } else if (-2 <= trueCount && trueCount <= 0) {
    return 0.5;
  } else if (1 <= trueCount && trueCount <= 4) {
    return trueCount;
  } else {
    return 8;
  }
}

function abortError(): DOMException {
  return new DOMException('Simulation aborted', 'AbortError');
}

function isValidTargetShoes(targetShoes: number): boolean {
  return Number.isInteger(targetShoes) && targetShoes >= 1;
}

function invalidTargetShoes(targetShoes: number): RangeError {
  return new RangeError(`targetShoes must be a positive integer, got ${targetShoes}`);
}

function defaultWorkerCount(): number {
  return Math.max(1, Math.min(globalThis.navigator?.hardwareConcurrency || 4, 8));
}

export function isMultiThreadedSupported(): boolean {
  return typeof Worker !== 'undefined';
}

export function getEffectiveWorkerCount(targetShoes: number): number {
  if (!isMultiThreadedSupported()) {
    return 1;
  }
  if (!isValidTargetShoes(targetShoes)) {
    return defaultWorkerCount();
  }
  return Math.max(1, Math.min(globalThis.navigator?.hardwareConcurrency || 4, 8, targetShoes));
}

function emptyPartialStats(): PartialStats {
  return {
    totalHands: 0,
    totalShoes: 0,
    wins: 0,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    surrenders: 0,
    doubles: 0,
    splits: 0,
    netWinnings: 0,
    trueCountFrequency: {},
    trueCountStats: {},
  };
}

// Sum snapshots into a fresh accumulator; never mutates the inputs.
function combineStats(snapshots: PartialStats[]): PartialStats {
  const combined = emptyPartialStats();

  for (const newStats of snapshots) {
    combined.totalHands += newStats.totalHands;
    combined.totalShoes += newStats.totalShoes;
    combined.wins += newStats.wins;
    combined.losses += newStats.losses;
    combined.pushes += newStats.pushes;
    combined.blackjacks += newStats.blackjacks;
    combined.surrenders += newStats.surrenders;
    combined.doubles += newStats.doubles;
    combined.splits += newStats.splits;
    combined.netWinnings += newStats.netWinnings;

    for (const [count, frequency] of Object.entries(newStats.trueCountFrequency)) {
      const countNum = parseInt(count);
      combined.trueCountFrequency[countNum] = (combined.trueCountFrequency[countNum] || 0) + frequency;
    }

    for (const [count, stats] of Object.entries(newStats.trueCountStats)) {
      const countNum = parseInt(count);
      if (!combined.trueCountStats[countNum]) {
        const fresh: TrueCountStats = {
          hands: 0,
          wins: 0,
          losses: 0,
          pushes: 0,
          blackjacks: 0,
          netWinnings: 0,
          winRate: 0,
          betAmount: calculateBetSize(countNum),
          totalReturns: 0,
        };
        combined.trueCountStats[countNum] = fresh;
      }

      const target = combined.trueCountStats[countNum];
      target.hands += stats.hands;
      target.wins += stats.wins;
      target.losses += stats.losses;
      target.pushes += stats.pushes;
      target.blackjacks += stats.blackjacks;
      target.netWinnings += stats.netWinnings;
      target.totalReturns += stats.totalReturns;

      const totalDecisions = target.wins + target.losses;
      target.winRate = totalDecisions > 0 ? (target.wins / totalDecisions) * 100 : 0;
    }
  }

  return combined;
}

function toSimulationStats(partialStats: PartialStats): SimulationStats {
  const totalDecisions = partialStats.wins + partialStats.losses;
  const winRate = totalDecisions > 0 ? (partialStats.wins / totalDecisions) * 100 : 0;
  const houseEdge = partialStats.totalHands > 0 ?
    -(partialStats.netWinnings / partialStats.totalHands) * 100 : 0;
  const standardDeviation = partialStats.totalHands > 0 ?
    Math.abs(partialStats.netWinnings) / Math.sqrt(partialStats.totalHands) : 0;

  return {
    ...partialStats,
    winRate,
    houseEdge,
    standardDeviation,
  };
}

export class MultiThreadedSimulator {
  constructor(private workerCount: number = defaultWorkerCount()) {
    this.workerCount = Math.max(1, this.workerCount);
  }

  runSimulation(
    rules: BlackjackRules,
    targetShoes: number,
    onProgress?: (progress: number, stats: SimulationStats) => void,
    abortSignal?: AbortSignal
  ): Promise<SimulationStats> {
    if (!isValidTargetShoes(targetShoes)) {
      return Promise.reject(invalidTargetShoes(targetShoes));
    }
    if (abortSignal?.aborted) {
      return Promise.reject(abortError());
    }

    const effectiveWorkerCount = Math.min(this.workerCount, targetShoes);
    const shoesPerWorker = Math.floor(targetShoes / effectiveWorkerCount);
    const remainderShoes = targetShoes % effectiveWorkerCount;

    return new Promise<SimulationStats>((resolve, reject) => {
      const workers: Worker[] = [];
      const latestSnapshots = new Map<number, PartialStats>();
      const completeSnapshots = new Map<number, PartialStats>();
      const workerProgress: number[] = new Array(effectiveWorkerCount).fill(0);
      let settled = false;

      const onAbort = () => {
        settle(() => reject(abortError()));
      };

      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        workers.forEach(w => w.terminate());
        abortSignal?.removeEventListener('abort', onAbort);
        action();
      };

      abortSignal?.addEventListener('abort', onAbort, { once: true });

      const fail = (id: number, message: string) => {
        settle(() => reject(new Error(`Worker ${id} error: ${message}`)));
      };

      for (let i = 0; i < effectiveWorkerCount; i++) {
        const worker = new Worker(
          new URL('./simulation-worker.ts', import.meta.url),
          { type: 'module' }
        );
        workers.push(worker);

        worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
          if (settled) return;
          const msg = e.data;

          switch (msg.type) {
            case 'start':
              break;

            case 'progress': {
              workerProgress[msg.workerId] = msg.data.progress;
              latestSnapshots.set(msg.workerId, msg.data.partialStats);
              const average = workerProgress.reduce((sum, p) => sum + p, 0) / workerProgress.length;
              onProgress?.(
                Math.min(average, 99),
                toSimulationStats(combineStats([...latestSnapshots.values()]))
              );
              break;
            }

            case 'complete': {
              latestSnapshots.set(msg.workerId, msg.data.partialStats);
              completeSnapshots.set(msg.workerId, msg.data.partialStats);
              if (completeSnapshots.size === effectiveWorkerCount) {
                const final = toSimulationStats(combineStats([...completeSnapshots.values()]));
                settle(() => {
                  onProgress?.(100, final);
                  resolve(final);
                });
              }
              break;
            }

            case 'error':
              fail(msg.workerId, msg.data.error);
              break;
          }
        };

        worker.onerror = (error: ErrorEvent) => {
          if (settled) return;
          fail(i, error.message);
        };

        const task: SimulationTask = {
          rules,
          targetShoes: shoesPerWorker + (i < remainderShoes ? 1 : 0),
          workerId: i,
        };
        worker.postMessage(task);
      }
    });
  }
}

export async function runSimulationMultiThreaded(
  rules: BlackjackRules,
  targetShoes: number = 1000,
  onProgress?: (progress: number, stats: SimulationStats) => void,
  abortSignal?: AbortSignal
): Promise<SimulationStats> {
  if (!isValidTargetShoes(targetShoes)) {
    throw invalidTargetShoes(targetShoes);
  }
  if (abortSignal?.aborted) {
    throw abortError();
  }
  if (!isMultiThreadedSupported()) {
    return runSimulation(rules, targetShoes, onProgress, abortSignal);
  }
  return new MultiThreadedSimulator().runSimulation(rules, targetShoes, onProgress, abortSignal);
}
