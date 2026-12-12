import { releasedText, sensitiveKind, type Receipt } from './domain.js';

export function summarize(receipts: Iterable<Receipt>, now: number,
  exposure?: { inserted: Iterable<Receipt>; uncertain: Iterable<Receipt> }) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const duringWeek = (rows: Iterable<Receipt>) => [...rows].filter(receipt => {
    const time = Date.parse(receipt.time);
    return releasedText(receipt) && time >= start.getTime() && time <= now;
  });
  const week = duringWeek(receipts);
  const seen = exposure ? duringWeek(exposure.inserted) : week;
  const uncertain = exposure ? duringWeek(exposure.uncertain) : [];
  const agents = new Set(week.map(receipt => receipt.browser_site ?? receipt.agent_id)).size;
  const facts = week.reduce((count, receipt) => count + receipt.entries.length, 0);
  const browserInsertions = seen.filter(receipt => receipt.browser_write).length;
  const unconfirmedInsertions = uncertain.length;
  const hostedHealth = seen.some(receipt => receipt.kinds.includes('health') && receipt.destination !== 'local');
  const healthKnown = ![...seen, ...uncertain].some(receipt => receipt.destination !== 'local' &&
    (receipt.kinds.includes('private') || receipt.sensitive_kinds === undefined || uncertain.includes(receipt) && receipt.kinds.includes('health')));
  const summary = agents ? `This week ${agents} ${agents === 1 ? 'AI' : 'AIs'} saw ${facts} ${facts === 1 ? 'fact' : 'facts'}.`
    : 'Your wallet hasn’t shared any facts this week.';
  const unknown = [...seen, ...uncertain].some(receipt => receipt.sensitive_kinds === undefined || uncertain.includes(receipt));
  const sensitive = seen.some(receipt => (receipt.sensitive_kinds?.length ?? 0) > 0 || receipt.kinds.some(sensitiveKind));
  const reassurance = unknown ? 'Review this week’s receipts for sensitive information.' : sensitive ? 'Sensitive information was shared with your approval.' : 'Nothing sensitive.';
  const health = hostedHealth ? 'Your wallet shared health information with a hosted AI this week.'
    : 'Review your receipts for details about health information.';
  return { agents, facts, summary, reassurance, health, hostedHealth, healthKnown, browserInsertions, unconfirmedInsertions,
    privacy: unknown ? 'unknown' : sensitive ? 'sensitive' : 'ordinary', since: start.toISOString() };
}
