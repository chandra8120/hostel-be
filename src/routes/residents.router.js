import express from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import Student from '../models/students.model.js';
import Room from '../models/room.model.js';
import Fee from '../models/fee.model.js';
import { Payment, Audit } from '../models/operations.model.js';
import { roles } from '../middleware/auth.js';
import validateId from '../middleware/validate-id.js';
import { asyncHandler as wrap } from '../middleware/errors.js';
import { transaction, lockRoom, allocate, refresh } from '../services/allocation.service.js';
import { fail, money, round, text, date, settlement } from '../utils/domain.js';
import { password, phone } from './session.router.js';
import pick from '../utils/pick.js';
const router = express.Router();
const managers = roles('owner', 'manager');
async function temporaryPortalAccess(temporaryPassword = randomBytes(18).toString('base64url')) {
  const portalPassword = await bcrypt.hash(temporaryPassword, 12);
  return { temporaryPassword, fields: { portalPassword, portalSetupExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000) } };
}
router.param('id', validateId);
function studentBody(body, create = false) {
  const data = pick(body, ['name', 'phone', 'email', 'address', 'adharCard', 'photo', 'payType', 'totalAmount', 'deposit', 'dateOfJoining', 'roomId', 'bedNo']);
  if (create || data.name !== undefined) data.name = text(data.name, 'Name', 100);
  if (create || data.phone !== undefined) data.phone = phone(data.phone);
  if (create || data.address !== undefined) data.address = text(data.address, 'Address');
  if (create || data.adharCard !== undefined) { if (!/^\d{12}$/.test(data.adharCard)) fail(400, 'Aadhaar must contain 12 digits'); }
  if (data.photo && !/^https:\/\//.test(data.photo)) fail(400, 'Photo must be an HTTPS URL');
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) fail(400, 'Invalid email');
  if (create || data.totalAmount !== undefined) money(data.totalAmount, 'Admission fee');
  if (data.deposit !== undefined) money(data.deposit, 'Deposit');
  if (create || data.dateOfJoining !== undefined) data.dateOfJoining = date(data.dateOfJoining, 'joining date');
  return data;
}
const safeStudent = student => {
  const data = student.toObject ? student.toObject() : { ...student };
  delete data.portalPassword; delete data.portalVersion; delete data.portalSetupExpiresAt;
  return data;
};
router.get('/students', wrap(async (req, res) => {
  const students = await Student.find(req.scope).select('-adharCard -address -photo').populate('roomId', 'roomNo floor sharing').sort({ createdAt: -1 });
  res.json(students);
}));
router.get('/students/:id', managers, wrap(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, ...req.scope });
  if (!student) fail(404, 'Student not found');
  res.json(safeStudent(student));
}));
router.post('/students', managers, wrap(async (req, res) => {
  const body = studentBody(req.body, true);
  // Existing clients submit total and due; infer the opening payment once.
  const paid = req.body.paidAmount ?? (req.body.dueAmount !== undefined ? round(body.totalAmount - money(req.body.dueAmount, 'Due amount')) : 0);
  money(paid, 'Paid amount');
  if (paid > body.totalAmount) fail(400, 'Paid amount exceeds the admission fee');
  const { temporaryPassword, fields } = await temporaryPortalAccess(body.phone);
  const student = await transaction(async session => {
    const room = await lockRoom(body.roomId, req.scope, session);
    if (await Student.exists({ ...req.scope, phone: body.phone, vacateDate: null }).session(session)) fail(409, 'An active student already uses this phone in this branch');
    const bedNo = await allocate(room, null, body.bedNo, session);
    const [created] = await Student.create([{ ...body, ...fields, ...req.scope, adminId: req.user._id, bedNo, paidAmount: paid, dueAmount: round(body.totalAmount - paid) }], { session });
    if (paid) await Payment.create([{ ...req.scope, studentId: created._id, amount: paid, method: body.payType, requestId: `admission-${created._id}`, receiptNo: `HM-${mongoose.Types.ObjectId.createFromTime(Math.floor(Date.now()/1000)).toString().slice(0,8)}-${created._id}`, collectedBy: req.user._id }], { session });
    await refresh(room, session);
    return created;
  });
  res.status(201).json({ message: 'Student registered and bed allocated', data: safeStudent(student), temporaryPassword });
}));
router.patch('/students/:id', managers, wrap(async (req, res) => {
  const body = studentBody(req.body);
  const student = await transaction(async session => {
    const student = await Student.findOne({ _id: req.params.id, ...req.scope }).session(session);
    if (!student) fail(404, 'Student not found');
    if (student.vacateDate) fail(409, 'Checked-out records are read-only');
    const oldRoom = await lockRoom(student.roomId, req.scope, session);
    const room = !body.roomId || String(body.roomId) === String(student.roomId) ? oldRoom : await lockRoom(body.roomId, req.scope, session);
    if (body.phone && await Student.exists({ ...req.scope, phone: body.phone, vacateDate: null, _id: { $ne: student._id } }).session(session)) fail(409, 'Phone already belongs to an active student');
    if (body.totalAmount !== undefined && body.totalAmount !== student.totalAmount) fail(400, 'Admission fee cannot be edited after registration; use recorded payments');
    if (body.deposit !== undefined && body.deposit !== student.deposit) fail(400, 'Deposit cannot be changed after registration');
    const sameRoom = String(room._id) === String(student.roomId);
    const bedNo = await allocate(room, student._id, body.bedNo ?? (sameRoom ? student.bedNo : undefined), session);
    student.set({ ...body, roomId: room._id, bedNo });
    await student.save({ session });
    await refresh(oldRoom, session);
    if (!sameRoom) await refresh(room, session);
    return student;
  });
  res.json({ message: 'Student updated', data: safeStudent(student) });
}));
router.post('/students/:id/portal-access', managers, wrap(async (req, res) => {
  const hashed = await bcrypt.hash(password(req.body.password), 12);
  const student = await Student.findOneAndUpdate({ _id: req.params.id, ...req.scope, vacateDate: null }, { $set: { portalPassword: hashed }, $unset: { portalSetupExpiresAt: 1 }, $inc: { portalVersion: 1 } });
  if (!student) fail(404, 'Active student not found');
  res.json({ message: 'Portal password set; previous sessions revoked' });
}));
router.post('/students/:id/portal-invite', managers, wrap(async (req, res) => {
  const { temporaryPassword, fields } = await temporaryPortalAccess();
  const student = await Student.findOneAndUpdate({ _id: req.params.id, ...req.scope, vacateDate: null }, { $set: fields, $inc: { portalVersion: 1 } });
  if (!student) fail(404, 'Active student not found');
  res.json({ temporaryPassword });
}));
router.post('/students/:id/notice', managers, wrap(async (req, res) => {
  const expected = date(req.body.expectedVacateDate, 'expected checkout date');
  if (expected < new Date()) fail(400, 'Expected checkout must be in the future');
  const student = await Student.findOneAndUpdate({ _id: req.params.id, ...req.scope, vacateDate: null }, { $set: { noticeDate: new Date(), expectedVacateDate: expected } }, { new: true });
  if (!student) fail(404, 'Active student not found');
  const required = req.branch.noticeDays;
  res.json({ message: 'Notice recorded', noticeDays: required, shortNotice: expected - Date.now() < required * 86400000, data: safeStudent(student) });
}));
router.post('/students/:id/checkout', managers, wrap(async (req, res) => {
  const deductions = money(req.body.deductions ?? 0, 'Deductions');
  const note = typeof req.body.note === 'string' ? req.body.note.slice(0, 1000) : '';
  const result = await transaction(async session => {
    const student = await Student.findOne({ _id: req.params.id, ...req.scope }).session(session);
    if (!student) fail(404, 'Student not found');
    if (student.vacateDate) fail(409, 'Student already checked out');
    const room = await lockRoom(student.roomId, req.scope, session);
    const fees = await Fee.find({ studentId: student._id, ...req.scope }).session(session);
    const outstanding = round(student.dueAmount + fees.reduce((sum, fee) => sum + fee.amount - fee.paidAmount, 0));
    // Settlement is a quote/record; cash transfers are explicitly recorded separately.
    const summary = settlement(student.deposit || 0, outstanding, deductions);
    student.vacateDate = new Date();
    student.checkout = { ...summary, note, settled: false, at: student.vacateDate };
    await student.save({ session });
    await Audit.create([{ ...req.scope, actorId: req.user._id, action: 'student.checkout', targetId: String(student._id) }], { session });
    await refresh(room, session);
    return { summary, student: safeStudent(student) };
  });
  res.json({ message: 'Checked out. Refund/payable is a settlement record; no money was transferred.', ...result });
}));
router.delete('/students/:id', managers, (req, res) => res.status(409).json({ message: 'Use checkout to preserve student and payment history' }));
router.get('/rooms', wrap(async (req, res) => res.json(await Room.find(req.scope).sort({ floor: 1, roomNo: 1 }))));
router.get('/rooms/status/:status', wrap(async (req, res) => {
  if (!['available', 'occupied'].includes(req.params.status)) fail(400, 'Invalid status');
  res.json(await Room.find({ ...req.scope, status: req.params.status }));
}));
router.get('/rooms/beds', wrap(async (req, res) => {
  const rooms = await Room.find(req.scope).sort({ floor: 1, roomNo: 1 }).lean();
  const students = await Student.find({ ...req.scope, vacateDate: null }).select('name roomId bedNo').lean();
  res.json(rooms.map(room => ({ ...room, allocation: Array.from({ length: room.beds }, (_, i) => ({ bedNo: i + 1, student: students.find(s => String(s.roomId) === String(room._id) && s.bedNo === i + 1) || null })) })));
}));
router.get('/rooms/:id', wrap(async (req, res) => {
  const room = await Room.findOne({ _id: req.params.id, ...req.scope });
  if (!room) fail(404, 'Room not found');
  res.json(room);
}));
function roomBody(body, create = false) {
  const data = pick(body, ['roomNo', 'floor', 'beds', 'sharing', 'amount', 'facilities']);
  for (const field of ['roomNo', 'floor', 'beds', 'sharing']) if (create || data[field] !== undefined) {
    if (!Number.isInteger(data[field]) || data[field] < (field === 'floor' ? 0 : 1) || data[field] > 10000) fail(400, `Invalid ${field}`);
  }
  if (create || data.amount !== undefined) money(data.amount, 'Rent');
  if (data.facilities && (!Array.isArray(data.facilities) || data.facilities.length > 30 || data.facilities.some(v => typeof v !== 'string' || v.length > 100))) fail(400, 'Invalid facilities');
  return data;
}
router.post('/rooms', managers, wrap(async (req, res) => {
  const body = roomBody(req.body, true);
  if (body.sharing > body.beds) fail(400, 'Sharing cannot exceed beds');
  const room = await Room.create({ ...body, ...req.scope, adminId: req.user._id, status: 'available' });
  res.status(201).json({ message: 'Room created', data: room });
}));
router.patch('/rooms/:id', managers, wrap(async (req, res) => {
  const body = roomBody(req.body);
  const room = await transaction(async session => {
    const room = await lockRoom(req.params.id, req.scope, session);
    const occupants = await Student.find({ roomId: room._id, vacateDate: null }).select('bedNo').session(session);
    if (body.beds && (occupants.length > body.beds || occupants.some(s => s.bedNo > body.beds))) fail(409, 'Move students out of affected beds before reducing capacity');
    room.set(body);
    if (room.sharing > room.beds) fail(400, 'Sharing cannot exceed beds');
    room.status = occupants.length >= room.beds ? 'occupied' : 'available';
    await room.save({ session });
    return room;
  });
  res.json({ message: 'Room updated', data: room });
}));
router.delete('/rooms/:id', managers, wrap(async (req, res) => {
  await transaction(async session => {
    const room = await lockRoom(req.params.id, req.scope, session);
    if (await Student.exists({ roomId: room._id }).session(session)) fail(409, 'Room has student history and cannot be deleted');
    await Room.deleteOne({ _id: room._id }, { session });
  });
  res.json({ message: 'Room deleted' });
}));
router.use((error, req, res, next) => {
  if (error.code !== 11000 || error.keyPattern?.roomNo !== 1) return next(error);
  const message = error.keyPattern.branchId === 1
    ? 'This room number already exists in the selected branch.'
    : 'A legacy room-number index is blocking this room number. Ask the administrator to update the database indexes.';
  res.status(409).json({ message });
});
export default router;
