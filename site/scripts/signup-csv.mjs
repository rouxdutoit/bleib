// Prefix formula-like fields before CSV quoting, including after ignored leading whitespace.
export function signupCsvCell(value) {
  const text = String(value);
  const protectedText = /^(?:[\t\r\n]|[\p{White_Space}\p{Cc}\p{Cf}]*[=+@\-＝＋＠－])/u.test(text)
    ? "'" + text : text;
  return '"' + protectedText.replaceAll('"', '""') + '"';
}
