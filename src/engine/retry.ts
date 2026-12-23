export interface RetryOptions {
  /** Total tries, including the first. */
  attempts?: number;
  /** Milliseconds before the second try; doubles after each failure. */
  delay?: number;
  wait?: (ms: number) => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Run `task` until it succeeds, backing off between tries; rejects with the last error. */
export async function withRetry<T>(task: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 4, delay = 1000, wait = sleep } = options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await wait(delay * 2 ** (attempt - 1));
    }
  }
}
