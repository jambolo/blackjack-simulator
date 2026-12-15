import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlackjackGame } from './simulator';
import { DEFAULT_RULES } from './types';
import type { WorkerMessage } from './types';
import { runWorkerTask } from './worker-task';

const FIELDS = [
  'totalHands',
  'totalShoes',
  'wins',
  'losses',
  'pushes',
  'blackjacks',
  'surrenders',
  'doubles',
  'splits',
  'netWinnings',
  'sumSquaredNetWin',
  'trueCountFrequency',
  'trueCountStats',
].sort();

function run(targetShoes: number): WorkerMessage[] {
  const messages: WorkerMessage[] = [];
  runWorkerTask({ rules: DEFAULT_RULES, targetShoes, workerId: 2 }, (m) =>
    messages.push(structuredClone(m)),
  );
  return messages;
}

describe('runWorkerTask', () => {
  afterEach(() => vi.restoreAllMocks());

  it('posts start, progress, complete', () => {
    const messages = run(3);
    expect(messages[0]).toEqual({ type: 'start', workerId: 2, data: { targetShoes: 3 } });
    const progress = messages.filter((m) => m.type === 'progress');
    expect(progress).toHaveLength(3);
    const values = progress.map((m) => (m.type === 'progress' ? m.data.progress : -1));
    expect(values[0]).toBeCloseTo(33.333, 2);
    expect(values[1]).toBeCloseTo(66.666, 2);
    expect(values[2]).toBeCloseTo(99, 5);
    const last = messages[messages.length - 1];
    expect(last.type).toBe('complete');
    if (last.type === 'complete') {
      expect(last.data.partialStats.totalShoes).toBe(3);
      expect(last.data.partialStats.totalHands).toBeGreaterThan(0);
      expect(Object.keys(last.data.partialStats).sort()).toEqual(FIELDS);
    }
    expect(messages.every((m) => m.workerId === 2)).toBe(true);
  });

  it('throttles progress for larger runs', () => {
    const progress = run(250).filter((m) => m.type === 'progress');
    expect(progress).toHaveLength(125);
    expect(progress.every((m) => m.type === 'progress' && m.data.progress <= 99)).toBe(true);
  });

  it('posts error for Error throws', () => {
    vi.spyOn(BlackjackGame.prototype, 'playHand').mockImplementation(() => {
      throw new Error('boom');
    });
    expect(run(3)).toEqual([
      { type: 'start', workerId: 2, data: { targetShoes: 3 } },
      { type: 'error', workerId: 2, data: { error: 'boom' } },
    ]);
  });

  it('posts Unknown error for non-Error throws', () => {
    vi.spyOn(BlackjackGame.prototype, 'playHand').mockImplementation(() => {
      throw 'x';
    });
    expect(run(3)).toEqual([
      { type: 'start', workerId: 2, data: { targetShoes: 3 } },
      { type: 'error', workerId: 2, data: { error: 'Unknown error' } },
    ]);
  });
});
