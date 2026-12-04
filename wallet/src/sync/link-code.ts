// The bleib-sync/1 link code: a 128-bit claim as 26 Crockford base32 digits and a modulo-37 check symbol.
// This module has no imports, so Hosted's Worker can import it on its own.

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const checkSymbols = alphabet + '*~$=U';
const dataDigits = 26;
const claimBytes = 16;
// Grouped 5/5/5/5/6 with the check symbol on the last group, or ungrouped, in either case.
const format = /^(?:[A-Za-z0-9*~$=]{27}|(?:[A-Za-z0-9*~$=]{5}-){4}[A-Za-z0-9*~$=]{7})$/u;

export type LinkCodeResult = { ok: true; claim: Uint8Array } | { ok: false; error: 'LINK_CODE' };

function claimNumber(claim: Uint8Array) {
  if (!(claim instanceof Uint8Array) || claim.length !== claimBytes) throw new RangeError('A link claim has 16 bytes.');
  return claim.reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);
}

const symbolFor = (value: bigint) => checkSymbols.charAt(Number(value % 37n));

// The check symbol for a 16-byte claim.
export function linkCodeCheckSymbol(claim: Uint8Array) {
  return symbolFor(claimNumber(claim));
}

// Groups 27 ungrouped symbols as 5-5-5-5-7; returns grouped input unchanged.
export function groupLinkCode(code: string) {
  if (code.length !== dataDigits + 1 || code.includes('-')) return code;
  return [code.slice(0, 5), code.slice(5, 10), code.slice(10, 15), code.slice(15, 20), code.slice(20)].join('-');
}

// The grouped display form of a 16-byte claim.
export function encodeLinkCode(claim: Uint8Array) {
  let value = claimNumber(claim);
  const check = symbolFor(value);
  let digits = '';
  for (let index = 0; index < dataDigits; index++) {
    digits = alphabet.charAt(Number(value & 31n)) + digits;
    value >>= 5n;
  }
  return groupLinkCode(digits + check);
}

// Accepts the grouped or ungrouped form in either case, mapping I and L to 1 and O to 0, including in the check symbol.
export function parseLinkCode(text: string): LinkCodeResult {
  const invalid = { ok: false, error: 'LINK_CODE' } as const;
  if (typeof text !== 'string' || !format.test(text)) return invalid;
  const normalized = text.toUpperCase().replaceAll('-', '').replace(/[IL]/gu, '1').replaceAll('O', '0');
  let value = 0n;
  for (const symbol of normalized.slice(0, dataDigits)) {
    const digit = alphabet.indexOf(symbol);
    if (digit < 0) return invalid;
    value = value * 32n + BigInt(digit);
  }
  if (value >= 1n << 128n || symbolFor(value) !== normalized.charAt(dataDigits)) return invalid;
  const claim = new Uint8Array(claimBytes);
  for (let index = claim.length - 1; index >= 0; index--) {
    claim[index] = Number(value & 255n);
    value >>= 8n;
  }
  return { ok: true, claim };
}
