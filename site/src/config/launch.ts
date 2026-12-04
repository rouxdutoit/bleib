// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Launch switches for bleib everywhere 1.0. Each one stays false until the fact it stands for is true and checked, so
 * this code can reach `live` before launch without changing what the site says. Turn on one switch per fact, each in
 * its own reviewed pull request. Store listings, npm and the AI-app connectors keep their own switches in `install.ts`.
 */
export const LAUNCH = {
  /**
   * Encrypted sync between the Chrome, Edge and Firefox extensions is open to everyone (wave 1): the hosted sync
   * service is in production and the store builds include sync.
   */
  sync: false,
  /**
   * Every post-quantum evidence gate passes: only hybrid ML-KEM-768 + X25519 stanzas in every envelope type, X25519
   * rejected on write and at the client and Worker boundary, two-way interop with the Go age CLI, the served site and
   * delivered extension and companion versions checked, and the TLS group rechecked on every public host.
   */
  postQuantum: false,
  /** The hosted web wallet for phones is open to everyone (wave 2). */
  phone: false,
  /** bleib is free for everyone, sync included: the paid-plan wording is retired. */
  free: false,
} as const;
