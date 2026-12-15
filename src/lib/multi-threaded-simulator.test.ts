import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getEffectiveWorkerCount,
  isMultiThreadedSupported,
  runSimulationMultiThreaded,
} from './multi-threaded-simulator';
import { DEFAULT_RULES } from './types';
import type { PartialStats, TrueCountStats } from './types';

class FakeWorker {
  static instances: FakeWorker[] = [];
  posted: unknown[] = [];
  terminated = false;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;

  constructor(_url?: unknown, _options?: unknown) {
    FakeWorker.instances.push(this);
  }
  postMessage(m: unknown): void {
    this.posted.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(data: unknown): void {
    this.onmessage?.({ data });
  }
}

function snap(totalHands: number, extra: Partial<PartialStats> = {}): PartialStats {
  return {
    totalHands,
    totalShoes: 1,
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
    sumSquaredNetWin: 0,
    ...extra,
  };
}

function tcs(hands: number): TrueCountStats {
  return {
    hands,
    wins: hands,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    netWinnings: hands,
    winRate: 0,
    betAmount: 0,
    totalReturns: hands,
  };
}

function stubWorkers(hc: number): void {
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('navigator', { hardwareConcurrency: hc });
}

beforeEach(() => {
  FakeWorker.instances = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('worker count helpers', () => {
  it('returns 1 without Worker', () => {
    expect(getEffectiveWorkerCount(1000)).toBe(1);
  });

  it('caps by hardware, 8 and targetShoes', () => {
    stubWorkers(16);
    expect(getEffectiveWorkerCount(1000)).toBe(8);
    expect(getEffectiveWorkerCount(3)).toBe(3);
  });

  it('uses hardwareConcurrency when small and defaults to 4', () => {
    stubWorkers(2);
    expect(getEffectiveWorkerCount(1000)).toBe(2);
    stubWorkers(0);
    expect(getEffectiveWorkerCount(1000)).toBe(4);
  });

  it('ignores invalid targetShoes', () => {
    stubWorkers(16);
    expect(getEffectiveWorkerCount(0)).toBe(8);
    expect(getEffectiveWorkerCount(NaN)).toBe(8);
  });

  it('reports support', () => {
    expect(isMultiThreadedSupported()).toBe(false);
    stubWorkers(4);
    expect(isMultiThreadedSupported()).toBe(true);
  });
});

describe('runSimulationMultiThreaded', () => {
  it('rejects invalid targetShoes without creating workers', async () => {
    stubWorkers(4);
    for (const bad of [0, -1, 1.5, NaN]) {
      await expect(runSimulationMultiThreaded(DEFAULT_RULES, bad)).rejects.toSatisfy(
        (e: unknown) => e instanceof RangeError && e.message.includes('targetShoes')
      );
    }
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('rejects when pre-aborted', async () => {
    stubWorkers(4);
    const c = new AbortController();
    c.abort();
    await expect(runSimulationMultiThreaded(DEFAULT_RULES, 5, undefined, c.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('falls back to main thread without Worker', async () => {
    const stats = await runSimulationMultiThreaded(DEFAULT_RULES, 1);
    expect(stats.totalShoes).toBe(1);
  });

  it('splits work, reports live stats and completes', async () => {
    stubWorkers(2);
    const onProgress = vi.fn();
    const p = runSimulationMultiThreaded(DEFAULT_RULES, 5, onProgress);
    const [w0, w1] = FakeWorker.instances;
    expect(FakeWorker.instances).toHaveLength(2);
    expect(w0.posted[0]).toMatchObject({ targetShoes: 3, workerId: 0 });
    expect(w1.posted[0]).toMatchObject({ targetShoes: 2, workerId: 1 });

    w0.emit({ type: 'progress', workerId: 0, data: { progress: 50, partialStats: snap(100) } });
    w0.emit({ type: 'progress', workerId: 0, data: { progress: 60, partialStats: snap(150) } });
    w1.emit({
      type: 'progress',
      workerId: 1,
      data: { progress: 40, partialStats: snap(50, { wins: 30, losses: 10, netWinnings: -10 }) },
    });
    const [pct, live] = onProgress.mock.calls[onProgress.mock.calls.length - 1];
    expect(pct).toBe(50);
    expect(live.totalHands).toBe(200);
    expect(live.winRate).toBeCloseTo(75);
    expect(live.houseEdge).toBeCloseTo(5);

    w0.emit({ type: 'complete', workerId: 0, data: { partialStats: snap(300) } });
    w1.emit({ type: 'complete', workerId: 1, data: { partialStats: snap(200) } });
    const result = await p;
    expect(result.totalHands).toBe(500);
    expect(onProgress.mock.calls[onProgress.mock.calls.length - 1][0]).toBe(100);
    expect(w0.terminated && w1.terminated).toBe(true);
  });

  it('merges sumSquaredNetWin across workers', async () => {
    stubWorkers(2);
    const p = runSimulationMultiThreaded(DEFAULT_RULES, 2);
    const [w0, w1] = FakeWorker.instances;
    w0.emit({
      type: 'complete',
      workerId: 0,
      data: { partialStats: snap(2, { netWinnings: 2, sumSquaredNetWin: 2 }) },
    });
    w1.emit({
      type: 'complete',
      workerId: 1,
      data: { partialStats: snap(2, { netWinnings: -1, sumSquaredNetWin: 5 }) },
    });
    const result = await p;
    expect(result.sumSquaredNetWin).toBe(7);
    expect(result.totalHands).toBe(4);
    expect(result.standardDeviation).toBeCloseTo(Math.sqrt(7 / 4 - (1 / 4) ** 2), 10);
  });

  it('merges true count maps and computes bet size', async () => {
    stubWorkers(2);
    const p = runSimulationMultiThreaded(DEFAULT_RULES, 2);
    const [w0, w1] = FakeWorker.instances;
    w0.emit({
      type: 'complete',
      workerId: 0,
      data: { partialStats: snap(10, { trueCountFrequency: { 6: 2, 1: 1 }, trueCountStats: { 6: tcs(2) } }) },
    });
    w1.emit({
      type: 'complete',
      workerId: 1,
      data: { partialStats: snap(10, { trueCountFrequency: { 6: 3 }, trueCountStats: { 6: tcs(3) } }) },
    });
    const result = await p;
    expect(result.trueCountFrequency).toEqual({ 6: 5, 1: 1 });
    expect(result.trueCountStats[6].hands).toBe(5);
    expect(result.trueCountStats[6].betAmount).toBe(8);
  });

  it('rejects on worker error message and ignores later messages', async () => {
    stubWorkers(2);
    const onProgress = vi.fn();
    const p = runSimulationMultiThreaded(DEFAULT_RULES, 4, onProgress);
    const [w0, w1] = FakeWorker.instances;
    w1.emit({ type: 'error', workerId: 1, data: { error: 'boom' } });
    await expect(p).rejects.toThrow('Worker 1 error: boom');
    expect(w0.terminated && w1.terminated).toBe(true);
    w0.emit({ type: 'progress', workerId: 0, data: { progress: 10, partialStats: snap(1) } });
    expect(onProgress).not.toHaveBeenCalled();
  });

  it('rejects on worker onerror', async () => {
    stubWorkers(2);
    const p = runSimulationMultiThreaded(DEFAULT_RULES, 4);
    FakeWorker.instances[0].onerror?.({ message: 'bad' });
    await expect(p).rejects.toThrow('Worker 0 error: bad');
  });

  it('aborts mid-run and manages the listener', async () => {
    stubWorkers(2);
    const c = new AbortController();
    const add = vi.spyOn(c.signal, 'addEventListener');
    const p = runSimulationMultiThreaded(DEFAULT_RULES, 4, undefined, c.signal);
    expect(add).toHaveBeenCalledWith('abort', expect.any(Function), { once: true });
    c.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.instances.every(w => w.terminated)).toBe(true);

    FakeWorker.instances = [];
    const c2 = new AbortController();
    const remove = vi.spyOn(c2.signal, 'removeEventListener');
    const p2 = runSimulationMultiThreaded(DEFAULT_RULES, 2, undefined, c2.signal);
    FakeWorker.instances.forEach((w, i) =>
      w.emit({ type: 'complete', workerId: i, data: { partialStats: snap(1) } })
    );
    await p2;
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
  });
});
