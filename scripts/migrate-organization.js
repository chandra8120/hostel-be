import 'dotenv/config';
import mongoose from 'mongoose';
import Admin from '../src/models/admin.model.js';
import Room from '../src/models/room.model.js';
import Student from '../src/models/students.model.js';
import Fee from '../src/models/fee.model.js';
import { Branch, Payment } from '../src/models/operations.model.js';
import { loadConfig } from '../src/config/env.js';
import { transaction } from '../src/services/allocation.service.js';
import { reconcileRoomIndexes } from '../src/services/room-index.service.js';
const apply = process.argv.includes('--apply');
try {
  const config = loadConfig();
  await mongoose.connect(config.mongodbUri, { autoIndex: false });
  if (!process.env.MIGRATION_OWNER_PHONE || !process.env.MIGRATION_BRANCH_SLUG) throw new Error('Set MIGRATION_OWNER_PHONE and MIGRATION_BRANCH_SLUG. All legacy records will be assigned to that shared organization.');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(process.env.MIGRATION_BRANCH_SLUG)) throw new Error('Invalid branch slug');
  const owner = await Admin.findOne({ phone: process.env.MIGRATION_OWNER_PHONE });
  if (!owner) throw new Error('Selected owner does not exist');
  if (owner.organizationId && String(owner.organizationId) !== String(owner._id)) throw new Error('Selected account already belongs to another organization. Select its actual owner.');
  const rooms = await Room.find({ organizationId: { $exists: false } });
  const students = await Student.find({ organizationId: { $exists: false } });
  const fees = await Fee.find({ organizationId: { $exists: false } });
  const invalid = [];
  for (const room of rooms) {
    if (!Number.isInteger(room.beds) || room.beds < 1 || !Number.isInteger(room.roomNo) || room.roomNo < 1 || !Number.isFinite(room.amount) || room.amount < 0 || room.sharing > room.beds) invalid.push(`Room ${room._id} has invalid capacity/rent details`);
    const active = students.filter(s => !s.vacateDate && String(s.roomId) === String(room._id));
    if (active.length > room.beds) invalid.push(`Room ${room.roomNo} is over capacity`);
  }
  for (const s of students) {
    if (!rooms.some(r => String(r._id) === String(s.roomId))) invalid.push(`Student ${s._id} refers to a missing/already-scoped room`);
    if (s.totalAmount < 0 || s.paidAmount < 0 || s.paidAmount > s.totalAmount || s.dueAmount !== Math.round((s.totalAmount - s.paidAmount) * 100) / 100) invalid.push(`Student ${s._id} has inconsistent admission balances`);
  }
  const phones = new Set();
  for (const s of students.filter(s => !s.vacateDate)) {
    if (phones.has(String(s.phone))) invalid.push('Duplicate active student phones must be resolved');
    phones.add(String(s.phone));
  }
  for (const fee of fees) {
    if (!students.some(s => String(s._id) === String(fee.studentId))) invalid.push(`Fee ${fee._id} has no legacy student`);
    if (!rooms.some(r => String(r._id) === String(fee.roomId))) invalid.push(`Fee ${fee._id} has no legacy room`);
    if (!Number.isFinite(fee.amount) || !Number.isFinite(fee.paidAmount) || fee.amount < 0 || fee.paidAmount < 0 || fee.paidAmount > fee.amount) invalid.push(`Fee ${fee._id} has an invalid payment balance`);
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', rooms: rooms.length, students: students.length, fees: fees.length, problems: invalid }, null, 2));
  if (invalid.length) throw new Error('Resolve all reported data problems before applying migration');
  if (apply) {
    await transaction(async session => {
      let branch = await Branch.findOne({ slug: process.env.MIGRATION_BRANCH_SLUG }).session(session);
      if (branch && String(branch.organizationId) !== String(owner._id)) throw new Error('Branch slug belongs to another organization');
      if (!branch) [branch] = await Branch.create([{ organizationId: owner._id, name: process.env.MIGRATION_BRANCH_NAME || 'Main Hostel', slug: process.env.MIGRATION_BRANCH_SLUG, address: process.env.MIGRATION_BRANCH_ADDRESS || 'Update address in Settings', phone: owner.phone }], { session });
      const scope = { organizationId: owner._id, branchId: branch._id };
      await Admin.updateMany({ organizationId: { $exists: false } }, { $set: { organizationId: owner._id, role: 'staff', branchIds: [branch._id] } }, { session });
      await Admin.updateOne({ _id: owner._id }, { $set: { organizationId: owner._id, role: 'owner' }, $addToSet: { branchIds: branch._id } }, { session });
      for (const room of rooms) {
        const active = students.filter(s => !s.vacateDate && String(s.roomId) === String(room._id)).sort((a,b) => String(a._id).localeCompare(String(b._id)));
        await Room.updateOne({ _id: room._id }, { $set: { ...scope, status: active.length >= room.beds ? 'occupied' : 'available' } }, { session });
        for (let i = 0; i < active.length; i++) await Student.updateOne({ _id: active[i]._id }, { $set: { bedNo: i + 1 } }, { session });
      }
      await Student.updateMany({ _id: { $in: students.map(s => s._id) } }, { $set: scope }, { session });
      await Fee.updateMany({ _id: { $in: fees.map(f => f._id) } }, { $set: scope }, { session });
      // Preserve historical payments as opening receipts; timestamp retains reporting period.
      for (const s of students) if (s.paidAmount > 0) await Payment.updateOne({ organizationId: owner._id, requestId: `opening-student-${s._id}` }, { $setOnInsert: { ...scope, studentId: s._id, amount: s.paidAmount, method: s.payType, receiptNo: `OPENING-${s._id}`, collectedBy: owner._id, createdAt: s.createdAt || s.dateOfJoining } }, { upsert: true, session, timestamps: false });
      for (const fee of fees) if (fee.paidAmount > 0) await Payment.updateOne({ organizationId: owner._id, requestId: `opening-fee-${fee._id}` }, { $setOnInsert: { ...scope, studentId: fee.studentId, feeId: fee._id, amount: fee.paidAmount, method: 'cash', reference: 'Legacy opening balance; original method unknown', receiptNo: `OPENING-${fee._id}`, collectedBy: owner._id, createdAt: fee.paidDate || fee.updatedAt } }, { upsert: true, session, timestamps: false });
    });
    // Create declared indexes without dropping unrelated indexes.
    await Promise.all([reconcileRoomIndexes(), Student.createIndexes(), Fee.createIndexes(), Payment.createIndexes(), Branch.createIndexes()]);
    console.log('Migration complete. Review branch details and reset staff/portal credentials before launch.');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
