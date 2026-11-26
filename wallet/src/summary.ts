import { sensitiveKind, type Receipt } from './domain.js';

export function summarize(receipts: Iterable<Receipt>, now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const week = [...receipts].filter(receipt => {
    const time = Date.parse(receipt.time);
    return receipt.content.length > 0 && time >= start.getTime() && time <= now;
  });
  const agents = new Set(week.map(receipt => receipt.browser_site ?? receipt.agent_id)).size;
  const facts = week.reduce((count, receipt) => count + receipt.entries.length, 0);
  const hasBrowserDrafts = week.some(receipt => receipt.browser_site);
  const hostedHealth = week.some(receipt => receipt.kinds.includes('health') && receipt.destination !== 'local');
  const healthKnown = !week.some(receipt => receipt.destination !== 'local' &&
    (receipt.kinds.includes('private') || receipt.sensitive_kinds === undefined));
  const summary = agents ? `This week ${agents} ${agents === 1 ? 'AI' : 'AIs'} saw ${facts} ${facts === 1 ? 'fact' : 'facts'}.`
    : 'Your wallet hasn’t shared any facts this week.';
  const unknown = week.some(receipt => receipt.sensitive_kinds === undefined);
  const sensitive = week.some(receipt => (receipt.sensitive_kinds?.length ?? 0) > 0 || receipt.kinds.some(sensitiveKind));
  const reassurance = unknown ? 'Review this week’s receipts for sensitive information.' : sensitive ? 'Sensitive information was shared with your approval.' : 'Nothing sensitive.';
  const health = hostedHealth ? 'Your wallet shared health information with a hosted AI this week.'
    : 'Your wallet hasn’t shared health information with a hosted AI this week.';
  return { agents, facts, summary, reassurance, health, hostedHealth, healthKnown, hasBrowserDrafts,
    privacy: unknown ? 'unknown' : sensitive ? 'sensitive' : 'ordinary', since: start.toISOString() };
}
