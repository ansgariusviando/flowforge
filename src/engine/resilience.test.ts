import { describe, expect, it } from 'vitest';
import { executeWithRetry } from './resilience';

describe('Resilience Engine', () => {
  it('retries failed tasks with exponential backoff and eventually succeeds', async () => {
    let calls = 0;
    const retryDelays: number[] = [];

    const result = await executeWithRetry(
      async () => {
        calls++;
        if (calls < 3) {
          throw new Error(`Temporary glitch #${calls}`);
        }
        return 'summary ready';
      },
      { maxRetries: 2, baseDelayMs: 5, timeoutMs: 200, jitterMs: 0 },
      (info) => {
        retryDelays.push(info.delayMs);
      },
    );

    expect(result).toBe('summary ready');
    expect(calls).toBe(3);
    expect(retryDelays).toEqual([5, 10]);
  });

  it('rejects with a timeout error when a task hangs too long', async () => {
    await expect(
      executeWithRetry(
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 80));
          return 'too late';
        },
        { maxRetries: 0, baseDelayMs: 5, timeoutMs: 15 },
      ),
    ).rejects.toThrow(/Timed out after 15ms/);
  });

  it('throws the last error after all retry attempts are exhausted', async () => {
    let calls = 0;

    await expect(
      executeWithRetry(
        async () => {
          calls++;
          throw new Error('Rate limit 429');
        },
        { maxRetries: 2, baseDelayMs: 5, timeoutMs: 200, jitterMs: 0 },
      ),
    ).rejects.toThrow('Rate limit 429');

    expect(calls).toBe(3);
  });
});