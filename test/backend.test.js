import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { feePeriod, generateMonthlyFees } from '../src/services/fee.service.js';
import Student from '../src/models/students.model.js';
import Fee from '../src/models/fee.model.js';
import Contact from '../src/models/contact.model.js';
import Room from '../src/models/room.model.js';
import Lunch from '../src/models/lunch.model.js';
import pick from '../src/utils/pick.js';
import { assertRoomCapacity, syncRoomStatus } from '../src/services/room.service.js';
import auth from '../src/middleware/auth.js';
import Admin from '../src/models/admin.model.js';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

test('room occupancy excludes vacated students and the student being moved', async (t) => {
  t.mock.method(Room, 'findById', async () => ({ roomNo: 1, beds: 2 }));
  const filters = [];
  t.mock.method(Student, 'countDocuments', async (filter) => { filters.push(filter); return 2; });
  await assert.rejects(assertRoomCapacity('room', 'student'), { status: 409 });
  assert.deepEqual(filters[0], { roomId: 'room', vacateDate: null, _id: { $ne: 'student' } });
  let update;
  t.mock.method(Room, 'updateOne', async (...args) => { update = args; });
  await syncRoomStatus('room');
  assert.equal(update[1].$set.status, 'occupied');
  Student.countDocuments.mock.mockImplementation(async () => 1);
  await syncRoomStatus('room');
  assert.equal(update[1].$set.status, 'available');
});

test('deleted administrators cannot use otherwise valid tokens', async (t) => {
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'offline-test-secret';
  t.mock.method(Admin, 'findById', () => ({ select: async () => null }));
  const token = jwt.sign({ id: '507f1f77bcf86cd799439011' }, process.env.JWT_SECRET);
  let status;
  const response = { status(value) { status = value; return this; }, json() {} };
  try {
    await auth({ headers: { authorization: `Bearer ${token}` } }, response, () => assert.fail('Access must be denied'));
    assert.equal(status, 401);
  } finally {
    if (secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secret;
  }
});

test('fee periods reject invalid inputs and respect the billing timezone', () => {
  for (const month of [0, 13, -1, 1.5, '2', NaN]) assert.throws(() => feePeriod(month, 2026), { status: 400 });
  assert.throws(() => feePeriod(1, 0), { status: 400 });
  const old = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata';
  try {
    assert.deepEqual(feePeriod(undefined, undefined, new Date('2026-01-31T20:00:00Z')), { month: 2, year: 2026 });
  } finally {
    if (old === undefined) delete process.env.TZ;
    else process.env.TZ = old;
  }
});

test('fee generation uses upserts, skips future joiners and tolerates concurrent insert conflicts', async (t) => {
  const students = [
    { _id: 'one', roomId: { _id: 'room', amount: 100 }, dateOfJoining: new Date('2026-01-01') },
    { _id: 'two', roomId: { _id: 'room', amount: 100 }, dateOfJoining: new Date('2026-01-01') },
    { _id: 'future', roomId: { _id: 'room', amount: 100 }, dateOfJoining: new Date('2027-01-01') },
  ];
  const session = { withTransaction: async work => work(), endSession: async () => {} };
  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Student, 'find', () => ({ select: async () => students }));
  t.mock.method(Student, 'findOneAndUpdate', filter => ({ populate: async () => students.find(s => s._id === filter._id) }));
  const calls = [];
  t.mock.method(Fee, 'updateOne', async (...args) => {
    calls.push(args);
    if (args[0].studentId === 'two') throw { code: 11000 };
    return { upsertedCount: 1 };
  });
  assert.equal(await generateMonthlyFees(2, 2026, { branchId: 'branch', organizationId: 'org' }), 1);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0][2], { upsert: true, runValidators: true, session });
  assert.equal(calls[0][1].$setOnInsert.amount, 100);
});

test('schemas validate menu days, room capacity and contact status', () => {
  assert.ok(new Lunch({ monday: 'rice' }).validateSync());
  assert.ok(new Room({ beds: 0 }).validateSync().errors.beds);
  assert.ok(new Contact({ status: 'unknown' }).validateSync().errors.status);
  assert.equal(new Contact().status, 'pending');
  assert.deepEqual(pick({ adminId: 'attacker', name: 'allowed', $set: {} }, ['name']), { name: 'allowed' });
});

test('HTTP routes reject private access and bad input without a database', async (t) => {
  const previousFlag = process.env.ALLOW_LOCAL_HOSTEL_SIGNUP;
  const previousMode = process.env.NODE_ENV;
  delete process.env.ALLOW_LOCAL_HOSTEL_SIGNUP;
  t.after(() => {
    if (previousFlag === undefined) delete process.env.ALLOW_LOCAL_HOSTEL_SIGNUP;
    else process.env.ALLOW_LOCAL_HOSTEL_SIGNUP = previousFlag;
    if (previousMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousMode;
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const path of ['/students', '/students/507f1f77bcf86cd799439011', '/fees']) {
      assert.equal((await fetch(base + path)).status, 401);
    }
    assert.equal((await fetch(base + '/rooms/invalid')).status, 401);
    assert.equal((await fetch(base + '/missing')).status, 404);
    const invalidJson = await fetch(base + '/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
    assert.equal(invalidJson.status, 400);
    const signup = await fetch(base + '/admin/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'a', phone: '123', password: 'weak' }) });
    assert.equal(signup.status, 403);
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_LOCAL_HOSTEL_SIGNUP = 'true';
    for (const password of ['Abcde1!', 'hostel1!', 'HOSTEL1!', 'Hostel12']) {
      const response = await fetch(base + '/admin/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Owner', phone: '9876543210', password, branchName: 'Hostel', address: 'Test address' }),
      });
      assert.equal(response.status, 400);
      assert.match((await response.json()).message, /Use at least 8 characters/);
    }
    assert.equal((await fetch(base + '/missing')).headers.get('x-powered-by'), null);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
