export const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export function money(value, label = 'Amount') {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000000 || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) fail(400, `${label} must be a non-negative amount with at most two decimals`);
  return Math.round(value * 100) / 100;
}
export const round = value => Math.round(value * 100) / 100;
export function text(value, label, max = 500) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400, `${label} is required (maximum ${max} characters)`);
  return value.trim();
}
export function date(value, label = 'Date') {
  const result = new Date(value);
  if (!value || Number.isNaN(result.getTime())) fail(400, `Invalid ${label}`);
  return result;
}
export function paymentBalance(amount, paid, incoming) {
  money(incoming, 'Payment');
  if (incoming <= 0 || round(paid + incoming) > amount) fail(400, 'Payment must be positive and cannot exceed the outstanding balance');
  return round(paid + incoming);
}
export function settlement(deposit, outstanding, deductions) {
  money(deductions, 'Deductions');
  const balance = round(deposit - outstanding - deductions);
  return { deposit, outstanding, deductions, refund: Math.max(0, balance), payable: Math.max(0, -balance) };
}
export function csv(rows, columns) {
  const escape = value => {
    let s = String(value ?? '');
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return [columns.map(escape).join(','), ...rows.map(row => columns.map(key => escape(row[key])).join(','))].join('\r\n');
}
