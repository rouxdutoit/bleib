export function iban(value: string) {
  const code = value.replace(/ /gu, '').toUpperCase();
  const lengths: Record<string, number> = { AT: 20, BE: 16, CH: 21, DE: 22, ES: 24, FR: 27, GB: 22, IE: 22, IT: 27, LU: 20, NL: 18, PL: 28, PT: 25 };
  if (lengths[code.slice(0, 2)] !== code.length || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/u.test(code)) return false;
  let remainder = 0;
  for (const char of code.slice(4) + code.slice(0, 4)) {
    const digit = char.charCodeAt(0);
    remainder = (remainder * (digit < 65 ? 10 : 100) + (digit < 65 ? digit - 48 : digit - 55)) % 97;
  }
  return remainder === 1;
}

export function cardNumber(value: string) {
  const digits = value.replace(/[ -]/gu, '');
  if (!/^(?:[456]\d{11,17}|3[47]\d{12})\d$/u.test(digits) || new Set(digits).size < 2) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[index]);
    const weighted = (digits.length - index) % 2 ? digit : 2 * digit;
    sum += weighted > 9 ? weighted - 9 : weighted;
  }
  return sum % 10 === 0;
}

export function germanTaxId(value: string) {
  const digits = value.replace(/ /gu, '');
  if (!/^[1-9]\d{10}$/u.test(digits)) return false;
  const counts = Array<number>(10).fill(0);
  let product = 10;
  for (const char of digits.slice(0, 10)) {
    const digit = Number(char);
    counts[digit]!++;
    product = (((product + digit) % 10 || 10) * 2) % 11;
  }
  return counts.filter(count => count > 1).length === 1 && Math.max(...counts) <= 3 &&
    (11 - product) % 10 === Number(digits.at(-1));
}

export function germanInsuranceId(value: string) {
  const compact = value.replace(/ /gu, '').toUpperCase();
  const match = /^(\d{2})(\d{2})(\d{2})(\d{2})([A-Z])(\d{2})(\d)$/u.exec(compact);
  if (!match) return false;
  const [, office, day, month, year, letter, serial, check] = match;
  if (office === '00') return false;
  const date = new Date(Date.UTC(2000 + Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return false;
  const digits = office! + day + month + year + String(letter!.charCodeAt(0) - 64).padStart(2, '0') + serial;
  const weights = [2, 1, 2, 5, 7, 1, 2, 1, 2, 1, 2, 1];
  let sum = 0;
  for (let index = 0; index < weights.length; index++) {
    const product = Number(digits[index]) * weights[index]!;
    sum += Math.floor(product / 10) + product % 10;
  }
  return sum % 10 === Number(check);
}
