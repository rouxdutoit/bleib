import { UserError } from './domain.js';

export class BrowserAuth {
  private sessions = new WeakMap<object, { pending: boolean; retryAt: number }>();
  private guests = 0;
  private guestDelay = 0;
  private guestRetryAt = 0;

  constructor(private now: () => number) {}

  async unlock(session: object, trusted: boolean, authenticate: () => Promise<void>) {
    if (!trusted && (this.guests >= 2 || this.guestRetryAt > this.now())) {
      throw new UserError('Wait a moment before trying again.');
    }
    await this.verify(session, async () => {
      if (!trusted) this.guests++;
      try {
        await authenticate();
        this.guestDelay = 0;
        this.guestRetryAt = 0;
      } catch (error) {
        if (!trusted) {
          this.guestDelay = Math.min(60_000, Math.max(1000, 2 * this.guestDelay));
          this.guestRetryAt = this.now() + this.guestDelay;
        }
        throw error;
      } finally {
        if (!trusted) this.guests--;
      }
    });
  }

  async verify<T>(session: object, authenticate: () => Promise<T>) {
    const previous = this.sessions.get(session);
    if (previous && (previous.pending || previous.retryAt > this.now())) {
      throw new UserError('Wait a moment before trying again.');
    }
    const attempt = { pending: true, retryAt: 0 };
    this.sessions.set(session, attempt);
    try {
      return await authenticate();
    } catch (error) {
      attempt.retryAt = this.now() + 1000;
      throw error;
    } finally {
      attempt.pending = false;
    }
  }
}
