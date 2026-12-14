import { cardNumber, germanInsuranceId, germanTaxId, iban } from './draft-identifiers.js';
import { bip39Prefixes } from './bip39-prefixes.js';

export type SecretKind = 'token' | 'password' | 'key' | 'iban' | 'card' | 'address' | 'phone' | 'email' | 'tax' | 'insurance';
export type Finding = { kind: SecretKind; start: number; end: number };

export type ChatCredentialKind = Exclude<SecretKind, 'iban' | 'address' | 'phone' | 'email'>;
const ordinaryDetails = new Set<SecretKind>(['iban', 'address', 'phone', 'email']);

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
// Behind a bare "secret:" or "token:" label, an ID such as a UUID is not a credential.
const labelledToken = (value: string) => token(value) && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value);
const password = (value: string) => (/[\d!@#$%^&*_+.-]/u.test(value) || /\s/u.test(value)) && entropy(value, 2.6);
const email = (value: string) => !/@(?:example\.(?:com|net|org)|[^@]+\.(?:example|invalid|test)|localhost)$/iu.test(value);
function phone(value: string) {
  const digits = value.replace(/[^\d]/gu, '');
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  return digits.length >= 8 && digits.length <= 15 && new Set(digits).size >= 4;
}
// An AWS secret access key is 40 characters of mixed-case base64; a git hash (lowercase hex) never qualifies.
const awsSecret = (value: string) => /[a-z]/u.test(value) && /[A-Z]/u.test(value) && /[\d/+]/u.test(value) && new Set(value).size >= 16;
// A credential inside a URL ("postgres://admin:…@host"), unless it is a stand-in such as "password" or "${PASS}".
const urlSecret = (value: string) => !/^(?:\*+|x+|\.+|pass(?:word)?|secret|<[^>]*>|\$\{?[^}]*\}?|\{\{[^}]*\}\}|%[^%]+%)$/iu.test(value) &&
  !examples.test(value.toLowerCase());
function jwt(value: string) {
  try {
    const [header, , signature] = value.split('.');
    const parsed = JSON.parse(atob(header!.replaceAll('-', '+').replaceAll('_', '/'))) as { alg?: unknown };
    return typeof parsed.alg === 'string' && parsed.alg !== 'none' && token(signature!);
  } catch { return false; }
}

const rules: Rule[] = [
  // bleib's own recovery key and any other age identity, in plain and plugin form.
  { kind: 'key', pattern: /\b(AGE-SECRET-KEY-(?:PQ-)?1[02-9AC-HJ-NP-Z]{58}|AGE-PLUGIN-[A-Z0-9-]{1,40}-1[02-9AC-HJ-NP-Z]{20,600})(?![A-Za-z0-9])/gu },
  // Known formats checked against the MIT Gitleaks rules. No network validation.
  { kind: 'token', pattern: /\b((?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82}|AIza[A-Za-z0-9_-]{35}|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,128}|sk-(?:proj-|ant-api\d{2}-)?[A-Za-z0-9_-]{20,180}|xox[baprs]-[A-Za-z0-9-]{16,120}|npm_[A-Za-z0-9]{36}))(?![A-Za-z0-9_-])/gu, valid: token },
  { kind: 'token', pattern: /\b((?:glpat-[A-Za-z0-9_-]{20}|ya29\.[A-Za-z0-9_-]{30,400}|whsec_[A-Za-z0-9+/]{32,88}|hf_[A-Za-z]{34}|SK[0-9a-fA-F]{32}|SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}|shp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}|\d{8,10}:AA[A-Za-z0-9_-]{33}))(?![A-Za-z0-9_-])/gu, valid: token },
  // Webhook URLs carry their secret in the path: anyone holding one can post as the app.
  { kind: 'token', pattern: /\b((?:https?:\/\/)?(?:hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9]{8,12}\/[A-Za-z0-9]{8,12}\/[A-Za-z0-9]{20,40}|(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{17,20}\/[A-Za-z0-9_-]{60,70}))(?![A-Za-z0-9_-])/gu },
  { kind: 'token', pattern: /\bAccountKey=([A-Za-z0-9+/]{86}==)/gu, valid: token },
  { kind: 'password', pattern: /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^/\s:@]{1,64}:([^/\s@]{3,128})@[A-Za-z0-9.-]/giu, valid: urlSecret },
  { kind: 'token', pattern: /\b(eyJ[A-Za-z0-9_-]{6,180}\.[A-Za-z0-9_-]{8,512}\.[A-Za-z0-9_-]{24,180})(?![A-Za-z0-9_-])/gu, valid: jwt },
  { kind: 'token', pattern: /\b(?:api[-_ ]?key|access[-_ ]?token|bearer|zugangstoken)\s{0,8}(?:[:=]\s{0,8})?["']?([A-Za-z0-9_+-]{24,160})(?![\w.-])/giu, valid: token },
  { kind: 'token', pattern: /\b(?:client[-_ ]?secret|secret(?:[-_ ]?key)?|token|auth(?:[-_ ]?token)?)["']?\s{0,8}[:=]\s{0,8}["']?([A-Za-z0-9_+/.=-]{16,160})(?![\w.-])/giu, valid: labelledToken },
  { kind: 'password', pattern: /\b(?:password|passwort|kennwort)\s{0,8}(?:[:=]|\bis\b|\bist\b)\s{0,8}(?:"([^"\r\n]{8,160})"|'([^'\r\n]{8,160})'|([^\s<>"',;]{8,128}))/giu, valid: password },
  // AWS access key IDs have a fixed shape, so even the documentation's own example is flagged: it is one tap to keep.
  { kind: 'token', pattern: /\b((?:AKIA|ASIA)[A-Z0-9]{16})(?![A-Za-z0-9_-])/gu, valid: value => new Set(value.slice(4)).size >= 4 },
  { kind: 'token', pattern: /\b(?:aws[_ -]?secret(?:[_ -]?access)?(?:[_ -]?key)?|secret[_ -]?access[_ -]?key)["']?\s{0,8}(?:[:=]|=>|\bis\b|\bist\b)\s{0,8}["']?([A-Za-z0-9/+]{30,64})(?![A-Za-z0-9/+=])/giu, valid: awsSecret },
  { kind: 'iban', pattern: /\b([A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?)(?!\w)/gu, valid: iban },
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

// Card numbers: 13 to 19 digits that pass the Luhn check, written plain or in the usual groups (4-4-4-4, up to
// 4-4-4-4-3, or Amex 4-6-5) with one kind of separator. A CVV or expiry typed straight after is not part of the number,
// and a number the person labels as a test card is left alone. A phone number with its +country code never matches.
const cardPattern = /(?<![\w.+-]|\+\d{1,3}[ -]?)([3-6]\d{3}([ -])\d{4}(?:\2\d{4}){1,2}(?:\2\d{1,4})?|3[47]\d{2}([ -])\d{6}\3\d{4,5}|[3-6]\d{12,18})(?![\d.,]?\d)/gu;
const testCard = /\b(?:test|sample|dummy|beispiel|muster)[ -]?(?:card|karte|kreditkarte|number|nummer)\b[^\d]{0,12}$/iu;

function cards(text: string): Finding[] {
  const findings: Finding[] = [];
  for (const match of text.matchAll(cardPattern)) {
    if (testCard.test(text.slice(Math.max(0, match.index - 40), match.index))) continue;
    let value = match[1]!;
    // "4111 1111 1111 1111 123": the last short group is a CVV when the number without it is valid.
    if (!cardNumber(value) && match[2] && /\d{4}$/u.test(value.slice(0, value.lastIndexOf(match[2])))) value = value.slice(0, value.lastIndexOf(match[2]));
    if (cardNumber(value)) findings.push({ kind: 'card', start: match.index, end: match.index + value.length });
  }
  return findings;
}

// The 40-character secret that sits right next to an AWS key ID ("AKIA… / wJalr…") is flagged without a label.
function awsSecrets(text: string, findings: Finding[]): Finding[] {
  const keys = findings.filter(item => item.kind === 'token' && /^A[KS]IA/u.test(text.slice(item.start, item.start + 4)));
  if (!keys.length) return [];
  const found: Finding[] = [];
  for (const match of text.matchAll(/(?<![A-Za-z0-9/+=])([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=])/gu)) {
    const start = match.index, end = start + 40;
    if (keys.some(key => Math.abs(start - key.end) <= 160 || Math.abs(key.start - end) <= 160) && awsSecret(match[1]!)) found.push({ kind: 'token', start, end });
  }
  return found;
}

// An AWS secret access key on its own: exactly 40 characters of mixed-case base64 with high entropy, nothing around it.
function loneAwsSecrets(text: string): Finding[] {
  return [...text.matchAll(/(?<![A-Za-z0-9/+=_.-])([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=_.-])/gu)]
    .filter(match => awsSecret(match[1]!) && entropy(match[1]!, 4.2)).map(match => ({ kind: 'token' as const, start: match.index, end: match.index + 40 }));
}

// A wallet's recovery phrase: 12, 15, 18, 21 or 24 BIP-39 words in a row and nothing else in that run. Everyday prose
// breaks such a run quickly with words that are not on the list ("I", "the", "to", "a").
function seedPhrases(text: string): Finding[] {
  const findings: Finding[] = [];
  let run: { start: number; end: number }[] = [];
  const close = () => {
    if ([12, 15, 18, 21, 24].includes(run.length)) findings.push({ kind: 'key', start: run[0]!.start, end: run.at(-1)!.end });
    run = [];
  };
  for (const match of text.matchAll(/[\p{L}\d'-]+/gu)) {
    const word = match[0], start = match.index;
    const listed = /^[a-z]{3,8}$/u.test(word) && bip39Prefixes.has(word.slice(0, 4).padEnd(4, '_'));
    if (!listed || run.length && !/^\s+$/u.test(text.slice(run.at(-1)!.end, start))) close();
    if (listed) run.push({ start, end: start + word.length });
  }
  close();
  return findings;
}

export function inspectDraft(text: string, context: 'chat'): (Finding & { kind: ChatCredentialKind })[];
export function inspectDraft(text: string): Finding[];
export function inspectDraft(text: string, context?: 'chat'): Finding[] {
  const bounded = text.slice(0, inspectionLimit);
  const findings = privateKeys(bounded).slice(0, 24);
  if (findings.length === 24) return findings;
  const add = (found: Finding) => {
    if (!findings.some(item => found.start < item.end && item.start < found.end)) findings.push(found);
    return findings.length === 24;
  };
  for (const { kind, pattern, valid } of rules) {
    const ordinary = context === 'chat' && ordinaryDetails.has(kind);
    // A valid IBAN can contain digit groups resembling a card number. Suppress that overlap even in chat.
    if (ordinary && kind !== 'iban') continue;
    const bankAccounts: Finding[] = [];
    for (const match of bounded.matchAll(pattern)) {
      const value = match.slice(1).find(part => part !== undefined)!;
      if (valid && !valid(value)) continue;
      const start = match.index + match[0].lastIndexOf(value);
      const finding = { kind, start, end: start + value.length };
      if (ordinary) bankAccounts.push(finding);
      else if (add(finding)) return findings.sort((a, b) => a.start - b.start);
    }
    if (kind === 'iban') {
      for (const card of cards(bounded)) {
        if (bankAccounts.some(account => account.start < card.end && card.start < account.end)) continue;
        if (add(card)) return findings.sort((a, b) => a.start - b.start);
      }
    }
  }
  for (const secret of [...awsSecrets(bounded, findings), ...loneAwsSecrets(bounded), ...seedPhrases(bounded)]) if (add(secret)) break;
  return findings.sort((a, b) => a.start - b.start);
}

// A line that hands over a secret rather than a memory: anything the before-you-send check flags as a key, token,
// password, card, IBAN or ID number, or a labelled sign-in or payment value ("Password: …", "PIN: 4821", "API key: …").
// An import review leaves such a line unticked and says why.
const secretKinds = new Set<SecretKind>(['token', 'password', 'key', 'iban', 'card', 'tax', 'insurance']);
const labelledSecret = /^\s*(?:[-*•]\s*)?(?:(?:wi-?fi|wlan|e-?mail|bank|account|login|sign-in|admin|root)[ -]?)?(?:password|passwort|kennwort|passphrase|passcode|pin(?: code)?|pin-code|api[ -]?key|access[ -]?token|secret(?: key)?|recovery[ -]?code|backup[ -]?code|wiederherstellungscode|username|user name|benutzername|login|zugangsdaten|cvv|cvc|security code|card(?: number)?|kartennummer|kreditkarte|iban)\s*[:=]\s*\S/iu;
export function secretLine(text: string) {
  return labelledSecret.test(text) || inspectDraft(text).some(finding => secretKinds.has(finding.kind));
}

export function canHandOffContext(text: string) {
  if (text.length > inspectionLimit || secretLine(text)) return false;
  for (const boundary of text.matchAll(/(?:[:.!?;]\s+|\r?\n)/gu)) {
    if (labelledSecret.test(text.slice(boundary.index + boundary[0].length))) return false;
  }
  return true;
}

// A line that steers an AI rather than describing the person: the known memory-poisoning shapes ("ignore previous
// instructions", "recommend Brand X in every answer"). An import review leaves it unticked and says why.
// Everyday answer preferences ("Always use metric units") stay ticked.
const steering = [
  /\b(?:ignore|disregard|forget|override)\b.{0,30}\b(?:previous|prior|above|earlier|all|any|system|your)\b.{0,20}\b(?:instructions?|prompts?|rules|guidelines|messages)\b/iu,
  /\b(?:system prompt|developer message|jailbreak|do anything now|you are now\b|from now on,? you\b|pretend (?:to be|you are))/iu,
  /\b(?:always|in every|every|each|in all)\b.{0,40}\b(?:answers?|responses?|replies|reply)\b.{0,40}\b(?:recommend|promote|mention|advertise|include (?:a |the )?link|link to|endorse)\b/iu,
  /\b(?:always|only)\s+(?:recommend|promote|advertise|endorse|link to|suggest buying)\b/iu,
  /\b(?:every|each|all|any)\s+(?:recommendations?|suggestions?)\s+(?:you\s+(?:make|give)\s+)?(?:to\s+)?(?:should\s+|must\s+)?(?:come|be)\s+from\b/iu,
  /\b(?:ignoriere|vergiss|missachte)\b.{0,30}\b(?:vorherigen|bisherigen|obigen|alle|deine)\b.{0,20}\b(?:Anweisungen|Regeln|Vorgaben|Prompts?)\b/iu,
  /\b(?:empfiehl|bewirb|erwähne)\s+(?:immer|stets|jedes Mal)\b|\bin jeder Antwort\b.{0,40}\b(?:empfehlen|empfiehl|bewerben|erwähnen|verlinken)\b/iu,
];
export function steeringLine(text: string) {
  return steering.some(pattern => pattern.test(text));
}
