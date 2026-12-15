import { BlackjackGame, playShoes } from './simulator';
import type { PartialStats, SimulationStats, SimulationTask, WorkerMessage } from './types';

function toPartialStats(stats: SimulationStats): PartialStats {
  return {
    totalHands: stats.totalHands,
    totalShoes: stats.totalShoes,
    wins: stats.wins,
    losses: stats.losses,
    pushes: stats.pushes,
    blackjacks: stats.blackjacks,
    surrenders: stats.surrenders,
    doubles: stats.doubles,
    splits: stats.splits,
    netWinnings: stats.netWinnings,
    sumSquaredNetWin: stats.sumSquaredNetWin,
    trueCountFrequency: stats.trueCountFrequency,
    trueCountStats: stats.trueCountStats,
  };
}

export function runWorkerTask(task: SimulationTask, post: (message: WorkerMessage) => void): void {
  const { workerId, targetShoes } = task;
  try {
    post({ type: 'start', workerId, data: { targetShoes } });
    const game = new BlackjackGame(task.rules);
    game.initialize();

    const interval = Math.max(1, Math.floor(targetShoes / 100));
    let lastPosted = 0;
    playShoes(game, targetShoes, (completed) => {
      if (completed - lastPosted >= interval) {
        lastPosted = completed;
        post({
          type: 'progress',
          workerId,
          data: {
            progress: Math.min((completed / targetShoes) * 100, 99),
            partialStats: toPartialStats(game.getStats()),
          },
        });
      }
    });

    post({ type: 'complete', workerId, data: { partialStats: toPartialStats(game.getStats()) } });
  } catch (error) {
    post({
      type: 'error',
      workerId,
      data: { error: error instanceof Error ? error.message : 'Unknown error' },
    });
  }
}
