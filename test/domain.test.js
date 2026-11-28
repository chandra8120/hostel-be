import test from 'node:test';
import assert from 'node:assert/strict';
import { money, paymentBalance, settlement, csv } from '../src/utils/domain.js';
import { chooseBed } from '../src/services/allocation.service.js';
import { optOutDate } from '../src/routes/portal.router.js';
test('payment arithmetic rejects overpayments and currency precision errors', () => {
  assert.equal(paymentBalance(0.3, 0.1, 0.2), 0.3);
  for (const value of [-1, Infinity, NaN, '10', 1.001]) assert.throws(() => money(value), { status: 400 });
  assert.throws(() => paymentBalance(100, 80, 21), { status: 400 });
  assert.throws(() => paymentBalance(100, 0, 0), { status: 400 });
});
test('bed allocation selects a free bed and rejects duplicate and out-of-range requests', () => {
  assert.equal(chooseBed(3, [{ bedNo: 1 }, { bedNo: 3 }]), 2);
  assert.throws(() => chooseBed(2, [{ bedNo: 1 }], 1), { status: 409 });
  assert.throws(() => chooseBed(1, [{ bedNo: 1 }]), { status: 409 });
  assert.throws(() => chooseBed(3, [], 4), { status: 400 });
});
test('checkout quotes distinguish deposit refund and remaining payable', () => {
  assert.deepEqual(settlement(5000, 1200, 300), { deposit: 5000, outstanding: 1200, deductions: 300, refund: 3500, payable: 0 });
  assert.equal(settlement(1000, 1500, 200).payable, 700);
});
test('CSV exports escape quotes, line breaks and spreadsheet formulas', () => {
  const output = csv([{ name: '=IMPORTDATA("bad")', note: 'line1\nline2' }], ['name', 'note']);
  assert.ok(output.includes('"\'=IMPORTDATA(""bad"")"'));
  assert.ok(output.includes('"line1\nline2"'));
});
test('meal opt-outs enforce calendar validity and the next-day deadline', () => {
  const now = new Date('2026-03-01T12:00:00Z');
  assert.equal(optOutDate('2026-03-02', now), '2026-03-02');
  assert.equal(optOutDate('2026-03-31', now), '2026-03-31');
  for (const value of ['2026-02-28', '2026-03-01', '2026-02-30', '2026-04-01', 'bad']) assert.throws(() => optOutDate(value, now), { status: 400 });
});
