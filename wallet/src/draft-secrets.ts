import { cardNumber, germanInsuranceId, germanTaxId, iban } from './draft-identifiers.js';

export type SecretKind = 'token' | 'password' | 'key' | 'iban' | 'card' | 'address' | 'phone' | 'email' | 'tax' | 'insurance';
export type Finding = { kind: SecretKind; start: number; end: number };

type Rule = { kind: SecretKind; pattern: RegExp; valid?: (value: string) => boolean };
export const inspectionLimit = 16_384;
const examples = /example|placeholder|changeme|your[_-]?(?:api|token|secret|pass)|xxxxx|replace[_-]?me/u;

function entropy(value: string, floor: number) {
  if (examples.test(value.toLowerCase()) || /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/iu.test(value)) return false;
  const counts = new Map<string, number>();
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  let score = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    score -= p * Math.log2(p);
  }
  return score >= floor;
}

const token = (value: string) => entropy(value, 3);
const password = (value: string) => (/[\d!@#$%^&*_+.-]/u.test(value) || /\s/u.test(value)) && entropy(value, 2.6);
const email = (value: string) => !/@(?:example\.(?:com|net|org)|[^@]+\.(?:example|invalid|test)|localhost)$/iu.test(value);
function phone(value: string) {
  const digits = value.replace(/[^\d]/gu, '');
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  return digits.length >= 8 && digits.length <= 15 && new Set(digits).size >= 4;
}
function jwt(value: string) {
  try {
    const [header, , signature] = value.split('.');
    const parsed = JSON.parse(atob(header!.replaceAll('-', '+').replaceAll('_', '/'))) as { alg?: unknown };
    return typeof parsed.alg === 'string' && parsed.alg !== 'none' && token(signature!);
  } catch { return false; }
}

const rules: Rule[] = [
  // Known formats checked against the MIT Gitleaks rules. No network validation.
  { kind: 'token', pattern: /\b((?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,128}|sk-(?:proj-|ant-api\d{2}-)?[A-Za-z0-9_-]{20,180}|xox[baprs]-[A-Za-z0-9-]{16,120}|npm_[A-Za-z0-9]{36}))(?![A-Za-z0-9_-])/gu, valid: token },
  { kind: 'token', pattern: /\b(eyJ[A-Za-z0-9_-]{6,180}\.[A-Za-z0-9_-]{8,512}\.[A-Za-z0-9_-]{24,180})(?![A-Za-z0-9_-])/gu, valid: jwt },
  { kind: 'token', pattern: /\b(?:api[-_ ]?key|access[-_ ]?token|bearer|zugangstoken)\s{0,8}(?:[:=]\s{0,8})?["']?([A-Za-z0-9_+-]{24,160})(?![\w.-])/giu, valid: token },
  { kind: 'password', pattern: /\b(?:password|passwort|kennwort)\s{0,8}(?:[:=]|\bis\b|\bist\b)\s{0,8}(?:"([^"\r\n]{8,160})"|'([^'\r\n]{8,160})'|([^\s<>"',;]{8,128}))/giu, valid: password },
  { kind: 'iban', pattern: /\b([A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?)(?!\w)/gu, valid: iban },
  { kind: 'card', pattern: /(?<![\w+\d])([3-6](?:[ -]?\d){12,18})(?!\d)/gu, valid: cardNumber },
  { kind: 'tax', pattern: /\b(?:steuer(?:identifikationsnummer|[- ]?id)|tax (?:id|identification number))\s{0,8}(?:[:=]\s{0,8})?((?:\d ?){10}\d)(?!\d)/giu, valid: germanTaxId },
  { kind: 'insurance', pattern: /\b(?:sozialversicherungsnummer|rentenversicherungsnummer|german social security number|social insurance number)\s{0,8}(?:[:=]\s{0,8})?(\d{2} ?\d{6} ?[A-Z] ?\d{3})(?!\w)/giu, valid: germanInsuranceId },
  { kind: 'address', pattern: /\b(\d{1,5} (?:[A-Z][\p{L}'-]{1,30} ){1,4}(?:Street|St\.|Road|Rd\.|Avenue|Ave\.|Lane|Drive|Court|Boulevard),? [A-Z][\p{L} .'-]{1,34},? [A-Z]{2} \d{5}(?:-\d{4})?)\b/gu },
  { kind: 'address', pattern: /\b([\p{Lu}][\p{L}-]{1,35}(?:straße|str\.|weg|allee|platz|gasse) \d{1,4}[a-z]?,? \d{5} [\p{Lu}][\p{L}-]{1,30}(?: [\p{Lu}][\p{L}-]{1,30})?)(?![\p{L}\d])/gu },
  { kind: 'phone', pattern: /(?:\b(?:phone(?: number)?|tel\.?|telefon(?:nummer)?|handy(?:nummer)?)\s{0,8}[:=]\s{0,8}|(?=\+[1-9]))(\+?\(?\d{1,4}\)?(?:[ .()-]{0,3}\d){7,14})(?![\d-])/giu, valid: phone },
  { kind: 'email', pattern: /(?<![\w.+-])([A-Za-z0-9][A-Za-z0-9._+%-]{0,62}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?){0,4}\.[A-Za-z]{2,24})(?![\w@-])/gu, valid: email },
];

function privateKeys(text: string): Finding[] {
  const findings: Finding[] = [];
  const marker = /-----(BEGIN|END) ((?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?)-----/gu;
  let start: RegExpMatchArray | undefined;
  for (const match of text.matchAll(marker)) {
    if (match[1] === 'BEGIN') { start = match; continue; }
    if (start && start[2] === match[2]) {
      const length = match.index - start.index! - start[0].length;
      if (length > 0 && length <= 8192) findings.push({ kind: 'key', start: start.index!, end: match.index + match[0].length });
    }
    start = undefined;
  }
  return findings;
}

export function inspectDraft(text: string): Finding[] {
  const bounded = text.slice(0, inspectionLimit);
  const findings = privateKeys(bounded).slice(0, 24);
  if (findings.length === 24) return findings;
  for (const { kind, pattern, valid } of rules) {
    for (const match of bounded.matchAll(pattern)) {
      const value = match.slice(1).find(part => part !== undefined)!;
      if (valid && !valid(value)) continue;
      const start = match.index + match[0].lastIndexOf(value);
      const end = start + value.length;
      if (!findings.some(item => start < item.end && item.start < end)) findings.push({ kind, start, end });
      if (findings.length === 24) return findings.sort((a, b) => a.start - b.start);
    }
  }
  return findings.sort((a, b) => a.start - b.start);
}
