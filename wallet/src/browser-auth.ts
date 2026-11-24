import { UserError } from './domain.js';

type Session = { owner: boolean };

export class BrowserAuth {
  private sessions = new WeakMap<Session, { pending: boolean; retryAt: number }>();
  private guests = 0;

  constructor(private now: () => number) {}

  async verify<T>(session: Session, authenticate: () => Promise<T>) {
    const previous = this.sessions.get(session);
    if (previous && (previous.pending || previous.retryAt > this.now()) || !session.owner && this.guests >= 2) {
      throw new UserError('Wait a moment before trying again.');
    }
    const attempt = { pending: true, retryAt: 0 };
    this.sessions.set(session, attempt);
    if (!session.owner) this.guests++;
    try {
      return await authenticate();
    } catch (error) {
      attempt.retryAt = this.now() + 1000;
      throw error;
    } finally {
      attempt.pending = false;
      // Only admitted work occupies the shared budget. It never extends a global cooldown.
      if (!session.owner) this.guests--;
    }
  }
}
