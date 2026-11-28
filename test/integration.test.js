import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app, { isAllowedOrigin } from '../src/app.js';
import { once } from 'node:events';
import WebSocket from 'ws';
import { attachNoticeSockets } from '../src/services/notice-socket.service.js';
import Admin from '../src/models/admin.model.js';
import Student from '../src/models/students.model.js';
import Room from '../src/models/room.model.js';
import { reconcileRoomIndexes } from '../src/services/room-index.service.js';
import Fee from '../src/models/fee.model.js';
import { Branch, Payment } from '../src/models/operations.model.js';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
const uri = process.env.MONGODB_TEST_URI;
test('replica-set API integration', { skip: !uri, timeout: 90000 }, async t => {
  // Destructive teardown is restricted to an explicit, loopback test database.
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/hostel_test_[a-zA-Z0-9_]+\?/.test(uri)) throw new Error('Use a loopback MongoDB URI with a unique hostel_test_ database');
  process.env.JWT_SECRET ||= 'integration-test-secret';
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.ok(hello.setName, 'Tests require a replica set');
  for (const model of Object.values(mongoose.models)) await model.init();
  const server = app.listen(0, '127.0.0.1');
  const closeNoticeSockets = attachNoticeSockets(server, isAllowedOrigin);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ownerId = new mongoose.Types.ObjectId(), otherId = new mongoose.Types.ObjectId();
  let branch, branchB, ownerToken, staffToken, room, student, fee, portalToken, temporaryPassword;
  async function call(path, method = 'GET', body, token = ownerToken, branchId = branch?._id) {
    const response = await fetch(base + path, { method, headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(branchId && { 'X-Branch-Id': String(branchId) }), ...(body !== undefined && { 'Content-Type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
    const data = await response.json().catch(() => null);
    return { status: response.status, data, headers: response.headers };
  }
  const residentBody = (number, roomId = room?._id) => ({ name: 'Student ' + number, phone: '98765432' + String(number).padStart(2, '0'), address: 'Test address', adharCard: '123456789012', payType: 'cash', totalAmount: 1000, dueAmount: 800, deposit: 3000, dateOfJoining: '2026-01-01', roomId: String(roomId) });
  try {
    await Admin.create([{ _id: ownerId, organizationId: ownerId, role: 'owner', name: 'Owner', phone: '9876500000', password: await bcrypt.hash('secure-password', 4) }, { _id: otherId, organizationId: otherId, role: 'owner', name: 'Other owner', phone: '9876500001', password: 'not-used' }]);
    ownerToken = jwt.sign({ id: ownerId, kind: 'admin' }, process.env.JWT_SECRET);
    branch = (await call('/branches', 'POST', { name: 'Main Hostel', slug: 'test-main', address: 'Test address', phone: '9876500000', published: true })).data;
    assert.ok(branch._id);
    branchB = await Branch.create({ name: 'Other Hostel', organizationId: otherId, slug: 'test-other', address: 'Other address', phone: '9876500001' });
    await t.test('signup is closed by default; login and role boundaries work', async () => {
      assert.equal((await call('/admin/signup', 'POST', { name: 'Intruder' }, null)).status, 403);
      assert.equal((await call('/admin/login', 'POST', { phone: '9876500000', password: 'secure-password' }, null)).status, 200);
      const staff = await call('/admin', 'POST', { name: 'Staff', phone: '9876500002', password: 'staff-password', role: 'staff', branchIds: [branch._id] });
      assert.equal(staff.status, 201);
      staffToken = jwt.sign({ id: staff.data.id, kind: 'admin' }, process.env.JWT_SECRET);
      assert.equal((await call('/admin/' + ownerId, 'DELETE', undefined, staffToken)).status, 403);
      assert.equal((await call('/rooms', 'POST', {}, staffToken)).status, 403);
      assert.equal((await call('/rooms', 'GET', undefined, ownerToken, branchB._id)).status, 403);
      assert.equal((await call('/rooms', 'GET', undefined, staffToken, branchB._id)).status, 403);
      assert.equal((await call('/rooms/invalid')).status, 400);
    });
    await t.test('concurrent admissions cannot allocate the same bed', async () => {
      const response = await call('/rooms', 'POST', { roomNo: 101, floor: 0, beds: 1, sharing: 1, amount: 5000, facilities: ['Wi-Fi'] });
      assert.equal(response.status, 201); room = response.data.data;
      const admissions = await Promise.all([call('/students', 'POST', residentBody(1)), call('/students', 'POST', residentBody(2))]);
      assert.deepEqual(admissions.map(r => r.status).sort(), [201, 409]);
      const registration = admissions.find(r => r.status === 201).data;
      student = registration.data;
      temporaryPassword = registration.temporaryPassword;
      assert.equal(temporaryPassword, String(student.phone));
      assert.equal(student.portalPassword, undefined);
      assert.equal(student.bedNo, 1);
      assert.equal(student.paidAmount, 200);
      assert.equal((await Room.findById(room._id)).status, 'occupied');
      assert.equal(await Student.countDocuments({ roomId: room._id, vacateDate: null }), 1);
      const directory = await call('/students');
      assert.equal(directory.data[0].adharCard, undefined);
      assert.equal(directory.data[0].address, undefined);
      assert.equal((await call('/students/' + student._id, 'GET', undefined, staffToken)).status, 403);
      assert.equal(await Payment.countDocuments({ studentId: student._id }), 1);
    });
    await t.test('branch-local room numbers and student transfers preserve occupancy', async () => {
      const otherToken = jwt.sign({ id: otherId, kind: 'admin' }, process.env.JWT_SECRET);
      await Room.collection.createIndex({ roomNo: 1 }, { unique: true });
      const blocked = await call('/rooms', 'POST', { roomNo: 101, floor: 0, beds: 1, sharing: 1, amount: 1000 }, otherToken, branchB._id);
      assert.equal(blocked.status, 409);
      assert.match(blocked.data.message, /legacy room-number index/);
      assert.equal(await reconcileRoomIndexes(), true);
      assert.equal(await reconcileRoomIndexes(), false);
      assert.equal((await call('/rooms', 'POST', { roomNo: 101, floor: 0, beds: 1, sharing: 1, amount: 1000 }, otherToken, branchB._id)).status, 201);
      const duplicate = await call('/rooms', 'POST', { roomNo: 101, floor: 0, beds: 1, sharing: 1, amount: 1000 });
      assert.equal(duplicate.status, 409);
      assert.match(duplicate.data.message, /already exists in the selected branch/);
      assert.equal((await call('/students/' + student._id, 'GET', undefined, otherToken, branchB._id)).status, 404);
      const next = (await call('/rooms', 'POST', { roomNo: 102, floor: 0, beds: 2, sharing: 2, amount: 5500 })).data.data;
      assert.equal((await call('/students/' + student._id, 'PATCH', { roomId: next._id, bedNo: 2 })).status, 200);
      assert.equal((await Room.findById(room._id)).status, 'available');
      assert.equal((await call('/rooms/' + next._id, 'PATCH', { beds: 1, sharing: 1 })).status, 409);
      const map = await call('/rooms/beds');
      assert.equal(map.data.find(r => r._id === next._id).allocation[1].student.name, student.name);
    });
    await t.test('fee generation is repeatable; partial payments are immutable and idempotent', async () => {
      const first = await call('/fees/generate', 'POST', { month: 2, year: 2026 });
      assert.equal(first.status, 201); assert.equal(first.data.created, 1);
      assert.equal((await call('/fees/generate', 'POST', { month: 2, year: 2026 })).data.created, 0);
      fee = await Fee.findOne({ studentId: student._id });
      const body = { studentId: student._id, feeId: String(fee._id), amount: 1000, method: 'cash', requestId: 'payment-one' };
      const payments = await Promise.all([call('/payments', 'POST', body), call('/payments', 'POST', body)]);
      assert.ok(payments.every(p => p.status === 200 || p.status === 201), JSON.stringify(payments));
      assert.equal(payments[0].data._id, payments[1].data._id);
      assert.equal((await Fee.findById(fee._id)).paidAmount, 1000);
      assert.equal((await call('/payments', 'POST', { ...body, amount: 2000 })).status, 409);
      assert.equal((await call('/payments', 'POST', { ...body, requestId: 'too-much', amount: 99999 })).status, 400);
      assert.equal((await call('/payments/' + payments[0].data._id + '/receipt')).data.branch.name, 'Main Hostel');
      assert.equal((await call('/fees/' + fee._id + '/pay', 'PATCH', { paidAmount: 0 })).status, 409);
    });
    await t.test('student portal isolates records and supports self-service', async () => {
      const credentials = { phone: String(student.phone), password: temporaryPassword };
      const duplicate = await Student.collection.insertOne({
        phone: student.phone, branchId: branchB._id, organizationId: otherId,
        portalPassword: await bcrypt.hash(temporaryPassword, 4), vacateDate: null,
      });
      try {
        assert.equal((await call('/portal/login', 'POST', credentials, null)).status, 401);
        assert.equal((await call('/portal/login', 'POST', { ...credentials, branch: branch.slug }, null)).status, 200);
      } finally {
        await Student.collection.deleteOne({ _id: duplicate.insertedId });
      }
      const login = await call('/portal/login', 'POST', credentials, null);
      assert.equal(login.status, 200);
      assert.equal(login.data.passwordChangeRequired, true);
      const setupToken = login.data.token;
      assert.equal((await call('/portal/me', 'GET', undefined, setupToken)).status, 403);
      const deferred = await call('/portal/password/defer', 'POST', {}, setupToken);
      assert.equal(deferred.status, 200);
      assert.equal((await call('/portal/me', 'GET', undefined, deferred.data.token)).data.student._id, student._id);
      assert.equal((await call('/portal/password/setup', 'POST', { password: 'student-password', confirmPassword: 'student-password' }, deferred.data.token)).status, 403);
      assert.equal((await call('/portal/password/setup', 'POST', { password: 'student-password', confirmPassword: 'different-password' }, setupToken)).status, 400);
      const setup = await call('/portal/password/setup', 'POST', { password: 'student-password', confirmPassword: 'student-password' }, setupToken);
      assert.equal(setup.status, 200);
      portalToken = setup.data.token;
      assert.equal((await call('/portal/me', 'GET', undefined, setupToken)).status, 401);
      assert.equal((await call('/portal/me', 'GET', undefined, deferred.data.token)).status, 401);
      assert.equal((await call('/portal/login', 'POST', credentials, null)).status, 401);
      assert.equal((await call('/portal/login', 'POST', { ...credentials, password: 'student-password' }, null)).data.passwordChangeRequired, false);
      const me = await call('/portal/me', 'GET', undefined, portalToken);
      assert.equal(me.data.student._id, student._id); assert.equal(me.data.student.adharCard, undefined);
      assert.equal((await call('/admin/me', 'GET', undefined, portalToken)).status, 403);
      assert.equal((await call('/portal/fees', 'GET', undefined, portalToken)).data.length, 1);
      const complaint = await call('/portal/complaints', 'POST', { title: 'Wi-Fi issue', description: 'No connection', category: 'wifi' }, portalToken);
      assert.equal(complaint.status, 201);
      assert.equal((await call('/complaints/' + complaint.data._id, 'PATCH', { status: 'resolved', resolution: 'Router restarted' }, staffToken)).status, 200);
      const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0,10);
      assert.equal((await call('/portal/meal-opt-outs', 'POST', { date: tomorrow, meal: 'lunch' }, portalToken)).status, 201);
      assert.equal((await call('/meal-opt-outs?date=' + tomorrow)).data.estimates.lunch, 0);
      assert.equal((await call('/portal/leaves', 'POST', { from: new Date(Date.now()+86400000).toISOString(), until: new Date(Date.now()+172800000).toISOString(), reason: 'Family visit' }, portalToken)).status, 201);
      assert.equal((await call('/portal/password', 'POST', { currentPassword: 'wrong-password', password: 'changed-student-password' }, portalToken)).status, 400);
      assert.equal((await call('/portal/password', 'POST', { currentPassword: 'student-password', password: credentials.phone }, portalToken)).status, 400);
      assert.equal((await call('/portal/password', 'POST', { currentPassword: 'student-password', password: 'changed-student-password' }, portalToken)).status, 200);
      assert.equal((await call('/portal/me', 'GET', undefined, portalToken)).status, 401);
      assert.equal((await call('/portal/login', 'POST', { ...credentials, password: 'student-password' }, null)).status, 401);
      const changedLogin = await call('/portal/login', 'POST', { ...credentials, password: 'changed-student-password' }, null);
      assert.equal(changedLogin.status, 200);
      portalToken = changedLogin.data.token;
    });
    await t.test('menus, notices, expenses, visitors, admissions and reports work', async () => {
      assert.equal((await call('/menus/monday', 'PUT', { breakfast: 'Idli', lunch: 'Rice', dinner: 'Roti' })).status, 200);
      const otherStudent = await Student.collection.insertOne({ organizationId: otherId, branchId: branchB._id, phone: '9999999999', portalVersion: 0, vacateDate: null });
      const otherToken = jwt.sign({ id: String(otherStudent.insertedId), kind: 'student', version: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const sockets = [portalToken, portalToken, otherToken].map(token => {
        const socket = new WebSocket(base.replace('http:', 'ws:') + '/portal/notice-socket');
        socket.once('open', () => socket.send(JSON.stringify({ token })));
        return socket;
      });
      try {
        const timeout = AbortSignal.timeout(5000);
        await Promise.all(sockets.map(async socket => {
          const [message] = await once(socket, 'message', { signal: timeout });
          assert.equal(JSON.parse(message).type, 'ready');
        }));
        const otherEvents = [];
        sockets[2].on('message', message => otherEvents.push(JSON.parse(message)));
        const events = Promise.all(sockets.slice(0, 2).map(socket => once(socket, 'message', { signal: timeout })));
        const notice = await call('/notices', 'POST', { title: 'Water supply', message: 'Water supply update' });
        assert.equal(notice.status, 201);
        for (const [message] of await events) assert.deepEqual(JSON.parse(message), { type: 'notice:published', id: notice.data._id });
        assert.equal((await call('/portal/notices/' + notice.data._id, 'GET', undefined, otherToken)).status, 404);
        assert.deepEqual(otherEvents, []);
        assert.equal((await call('/portal/notices/' + notice.data._id, 'GET', undefined, portalToken)).data.title, 'Water supply');
      } finally {
        for (const socket of sockets) socket.terminate();
        await Student.collection.deleteOne({ _id: otherStudent.insertedId });
      }
      assert.equal((await call('/portal/notices', 'GET', undefined, portalToken)).data.length, 1);
      assert.equal((await call('/expenses', 'POST', { title: 'Groceries', category: 'groceries', amount: 500, date: new Date().toISOString() })).status, 201);
      const visitor = await call('/visitors', 'POST', { studentId: student._id, name: 'Parent', phone: '9876500011', purpose: 'Visit' });
      assert.equal(visitor.status, 201);
      assert.equal((await call('/visitors/' + visitor.data._id + '/checkout', 'POST', {})).status, 200);
      assert.equal((await call('/public/hostels/test-main', 'GET', undefined, null)).status, 200);
      assert.equal((await call('/public/hostels/test-main/admissions', 'POST', { name: 'Enquirer', phone: '9876500022', message: 'Need a room' }, null)).status, 201);
      assert.equal((await call('/admissions')).data.length, 1);
      const report = await call('/reports');
      assert.equal(report.data.activeStudents, 1); assert.equal(report.data.collections, 1200); assert.equal(report.data.expenses, 500);
      assert.equal((await call('/reminders/queue', 'POST', {})).status, 200);
    });
    await t.test('checkout releases the bed, retains history and revokes student access', async () => {
      const checkout = await call('/students/' + student._id + '/checkout', 'POST', { deductions: 100, note: 'Test checkout' });
      assert.equal(checkout.status, 200);
      assert.equal(checkout.data.summary.outstanding, 5300);
      assert.equal(checkout.data.summary.payable, 2400);
      assert.equal((await Student.findById(student._id)).vacateDate instanceof Date, true);
      assert.equal((await call('/portal/me', 'GET', undefined, portalToken)).status, 401);
      assert.equal((await call('/students/' + student._id, 'DELETE')).status, 409);
      assert.equal((await call('/reports')).data.activeStudents, 0);
      assert.equal((await call('/students/' + student._id + '/checkout', 'POST', {})).status, 409);
    });
    await t.test('staff password reset revokes existing sessions', async () => {
      const staffId = jwt.verify(staffToken, process.env.JWT_SECRET).id;
      assert.equal((await call('/admin/' + staffId + '/reset-password', 'POST', { password: 'new-staff-password' })).status, 200);
      assert.equal((await call('/students', 'GET', undefined, staffToken)).status, 401);
      assert.equal((await call('/admin/login', 'POST', { phone: '9876500002', password: 'new-staff-password' }, null)).status, 200);
    });
    await t.test('legacy migration dry-run, apply and encrypted recovery work on isolated fixture databases', async () => {
      const suffix = Date.now();
      const legacyName = `hostel_test_legacy_${suffix}`, recoveryName = `hostel_restore_test_${suffix}`;
      const client = mongoose.connection.getClient();
      const legacyDb = client.db(legacyName), recoveryDb = client.db(recoveryName);
      const fixtureUri = uri.replace(/\/hostel_test_[^?]+\?/, '/' + legacyName + '?');
      const recoveryUri = uri.replace(/\/hostel_test_[^?]+\?/, '/' + recoveryName + '?');
      const legacyOwner = new mongoose.Types.ObjectId(), legacyRoom = new mongoose.Types.ObjectId(), legacyStudent = new mongoose.Types.ObjectId();
      const common = { ...process.env, DOTENV_CONFIG_PATH: '.env.test-does-not-exist', MONGODB_URI: fixtureUri, JWT_SECRET: 'test-only-secret-for-cli-migration', MIGRATION_OWNER_PHONE: '9999900000', MIGRATION_BRANCH_SLUG: 'legacy-main', BACKUP_KEY: randomBytes(32).toString('base64') };
      function cli(script, args = [], extra = {}) {
        const result = spawnSync(process.execPath, [script, ...args], { env: { ...common, ...extra }, encoding: 'utf8', timeout: 20000, windowsHide: true });
        assert.ifError(result.error); assert.equal(result.status, 0, result.stderr + result.stdout);
        return result.stdout;
      }
      try {
        await legacyDb.collection('admins').insertOne({ _id: legacyOwner, name: 'Legacy Owner', phone: '9999900000', password: 'hash-not-used' });
        await legacyDb.collection('rooms').insertOne({ _id: legacyRoom, adminId: legacyOwner, roomNo: 1, floor: 0, beds: 2, sharing: 2, amount: 1000 });
        await legacyDb.collection('rooms').createIndex({ roomNo: 1 }, { unique: true });
        await legacyDb.collection('students').insertOne({ _id: legacyStudent, adminId: legacyOwner, roomId: legacyRoom, name: 'Legacy Student', phone: 9999900001, address: 'Test address', adharCard: '123456789012', photo: '', payType: 'cash', totalAmount: 1000, paidAmount: 200, dueAmount: 800, dateOfJoining: new Date('2026-01-01'), vacateDate: null });
        await legacyDb.collection('fees').insertOne({ studentId: legacyStudent, roomId: legacyRoom, month: 1, year: 2026, amount: 1000, paidAmount: 100, status: 'pending', paidDate: null, updatedAt: new Date() });
        assert.match(cli('scripts/migrate-organization.js'), /dry-run/);
        assert.equal((await legacyDb.collection('students').findOne()).organizationId, undefined);
        assert.match(cli('scripts/migrate-organization.js', ['--apply']), /Migration complete/);
        const migrated = await legacyDb.collection('students').findOne();
        assert.equal(migrated.organizationId.toString(), legacyOwner.toString()); assert.equal(migrated.bedNo, 1);
        assert.equal((await legacyDb.collection('admins').findOne()).role, 'owner');
        assert.equal(await legacyDb.collection('payments').countDocuments(), 2);
        assert.equal((await legacyDb.collection('rooms').indexes()).some(i => i.name === 'roomNo_1'), false);
        const backupOutput = cli('scripts/backup.js');
        const file = backupOutput.match(/Encrypted backup saved: (.+)/)?.[1].trim();
        assert.ok(file);
        assert.match(cli('scripts/restore.js', [], { RESTORE_URI: recoveryUri, RESTORE_FILE: file }), /Restored into an empty recovery database/);
        assert.equal(await recoveryDb.collection('students').countDocuments(), 1);
        assert.equal((await recoveryDb.collection('students').findOne())._id.toString(), legacyStudent.toString());
        const refusal = spawnSync(process.execPath, ['scripts/restore.js'], { env: { ...common, RESTORE_URI: recoveryUri, RESTORE_FILE: file }, encoding: 'utf8', timeout: 10000, windowsHide: true });
        assert.equal(refusal.status, 1); assert.match(refusal.stderr, /completely empty/);
      } finally { await legacyDb.dropDatabase(); await recoveryDb.dropDatabase(); }
    });
    await t.test('local hostel signup creates isolated owner workspaces', async () => {
      const previousFlag = process.env.ALLOW_LOCAL_HOSTEL_SIGNUP;
      const previousMode = process.env.NODE_ENV;
      const signup = { name: 'New Owner', phone: '9876500015', password: 'Hostel1!', branchName: 'Same Hostel', address: 'Test address', role: 'staff', organizationId: String(ownerId), branchIds: [branch._id] };
      process.env.ALLOW_LOCAL_HOSTEL_SIGNUP = 'true';
      try {
        process.env.NODE_ENV = 'production';
        assert.equal((await call('/admin/signup', 'POST', signup, null)).status, 403);
        process.env.NODE_ENV = 'test';
        assert.equal((await call('/admin/signup', 'POST', signup, null)).status, 201);
        assert.equal((await call('/admin/signup', 'POST', signup, null)).status, 409);
        assert.equal((await call('/admin/signup', 'POST', { ...signup, phone: '9876500016' }, null)).status, 201);
        const login = await call('/admin/login', 'POST', signup, null);
        const second = await call('/admin/login', 'POST', { ...signup, phone: '9876500016' }, null);
        assert.equal(login.data.user.role, 'owner');
        const [firstBranch] = (await call('/branches', 'GET', undefined, login.data.token)).data;
        const [secondBranch] = (await call('/branches', 'GET', undefined, second.data.token)).data;
        assert.equal(firstBranch.organizationId, login.data.user.id);
        assert.equal(firstBranch.published, false);
        assert.notEqual(firstBranch.slug, secondBranch.slug);
        assert.deepEqual((await call('/rooms', 'GET', undefined, login.data.token, firstBranch._id)).data, []);
        const firstFloorRoom = { roomNo: 1, floor: 1, beds: 2, sharing: 2, amount: 5000 };
        assert.equal((await call('/rooms', 'POST', firstFloorRoom, login.data.token, firstBranch._id)).status, 201);
        assert.equal((await call('/rooms', 'POST', firstFloorRoom, second.data.token, secondBranch._id)).status, 201);
        assert.equal((await call('/rooms', 'POST', firstFloorRoom, second.data.token, secondBranch._id)).status, 409);
        assert.equal((await call('/rooms', 'GET', undefined, login.data.token, secondBranch._id)).status, 403);
        assert.equal(await Branch.countDocuments({ name: signup.branchName }), 2);
      } finally {
        if (previousFlag === undefined) delete process.env.ALLOW_LOCAL_HOSTEL_SIGNUP;
        else process.env.ALLOW_LOCAL_HOSTEL_SIGNUP = previousFlag;
        if (previousMode === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousMode;
      }
    });
  } finally {
    closeNoticeSockets();
    await new Promise(resolve => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
