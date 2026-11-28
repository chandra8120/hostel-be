import express from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import Student from '../models/students.model.js';
import Room from '../models/room.model.js';
import Fee from '../models/fee.model.js';
import { Payment, Expense, Reminder, Complaint } from '../models/operations.model.js';
import { roles } from '../middleware/auth.js';
import validateId from '../middleware/validate-id.js';
import { asyncHandler as wrap } from '../middleware/errors.js';
import { transaction } from '../services/allocation.service.js';
import { generateMonthlyFees, feePeriod } from '../services/fee.service.js';
import { queueReminders, deliverReminders } from '../services/reminder.service.js';
import { fail, money, paymentBalance, round, csv, date, text } from '../utils/domain.js';
const router = express.Router();
const managers = roles('owner', 'manager');
router.param('id', validateId);
router.param('studentId', validateId);
router.get('/fees', wrap(async (req, res) => {
  const filter = { ...req.scope };
  if (req.query.month || req.query.year) Object.assign(filter, feePeriod(req.query.month ? Number(req.query.month) : undefined, req.query.year ? Number(req.query.year) : undefined));
  if (req.query.status) { if (!['paid', 'pending'].includes(req.query.status)) fail(400, 'Invalid status'); filter.status = req.query.status; }
  res.json(await Fee.find(filter).populate('studentId', 'name phone').populate('roomId', 'roomNo').sort({ year: -1, month: -1 }));
}));
router.get('/fees/pending', wrap(async (req, res) => res.json(await Fee.find({ ...req.scope, status: 'pending' }).populate('studentId', 'name phone'))));
router.get('/fees/student/:studentId', wrap(async (req, res) => res.json(await Fee.find({ ...req.scope, studentId: req.params.studentId }).sort({ year: -1, month: -1 }))));
router.post('/fees/generate', managers, wrap(async (req, res) => {
  const created = await generateMonthlyFees(req.body.month, req.body.year, req.scope);
  res.status(201).json({ message: `Generated ${created} fee records`, created });
}));
// The old cumulative setter is deliberately disabled: payment history is append-only.
router.patch('/fees/:id/pay', managers, (req, res) => res.status(409).json({ message: 'Record an incremental payment using POST /payments' }));
router.delete('/fees/:id', managers, (req, res) => res.status(409).json({ message: 'Fee records are retained for financial history' }));
router.get('/payments', wrap(async (req, res) => res.json(await Payment.find(req.scope).populate('studentId', 'name phone').sort({ createdAt: -1 }))));
router.post('/payments', managers, wrap(async (req, res) => {
  const amount = money(req.body.amount, 'Payment');
  const requestId = text(req.body.requestId, 'Payment request ID', 100);
  if (!['cash', 'online', 'bank'].includes(req.body.method)) fail(400, 'Invalid payment method');
  if (!mongoose.isObjectIdOrHexString(req.body.studentId) || (req.body.feeId && !mongoose.isObjectIdOrHexString(req.body.feeId))) fail(400, 'Invalid student or fee ID');
  const existing = await Payment.findOne({ organizationId: req.scope.organizationId, requestId });
  if (existing) {
    if (String(existing.branchId) !== String(req.scope.branchId) || String(existing.studentId) !== req.body.studentId || String(existing.feeId || '') !== (req.body.feeId || '') || existing.amount !== amount || existing.method !== req.body.method) fail(409, 'Request ID already used for a different payment');
    return res.json(existing);
  }
  let payment;
  try {
    payment = await transaction(async session => {
      const student = await Student.findOne({ _id: req.body.studentId, ...req.scope }).session(session);
      if (!student) fail(404, 'Student not found');
      // A student write serializes payment, fee generation and checkout.
      student.set('updatedAt', new Date());
      student.markModified('updatedAt');
      if (req.body.feeId) {
        const fee = await Fee.findOne({ _id: req.body.feeId, studentId: student._id, ...req.scope }).session(session);
        if (!fee) fail(404, 'Fee not found for this student');
        fee.paidAmount = paymentBalance(fee.amount, fee.paidAmount, amount);
        fee.status = fee.paidAmount === fee.amount ? 'paid' : 'pending';
        fee.paidDate = fee.status === 'paid' ? new Date() : null;
        await fee.save({ session });
      } else {
        student.paidAmount = paymentBalance(student.totalAmount, student.paidAmount, amount);
        student.dueAmount = round(student.totalAmount - student.paidAmount);
      }
      await student.save({ session });
      const [record] = await Payment.create([{ ...req.scope, studentId: student._id, ...(req.body.feeId && { feeId: req.body.feeId }), amount, method: req.body.method, reference: typeof req.body.reference === 'string' ? req.body.reference.slice(0, 120) : '', requestId, receiptNo: `HM-${randomUUID()}`, collectedBy: req.user._id }], { session });
      return record;
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    payment = await Payment.findOne({ organizationId: req.scope.organizationId, branchId: req.scope.branchId, requestId, studentId: req.body.studentId, amount, method: req.body.method, feeId: req.body.feeId || null });
    if (!payment) fail(409, 'Payment request conflict');
  }
  res.status(201).json(payment);
}));
router.get('/payments/:id/receipt', wrap(async (req, res) => {
  const payment = await Payment.findOne({ _id: req.params.id, ...req.scope }).populate('studentId', 'name phone');
  if (!payment) fail(404, 'Receipt not found');
  res.json({ payment, branch: { name: req.branch.name, address: req.branch.address, phone: req.branch.phone } });
}));
router.get('/expenses', managers, wrap(async (req, res) => res.json(await Expense.find(req.scope).sort({ date: -1 }))));
router.post('/expenses', managers, wrap(async (req, res) => {
  const record = await Expense.create({ ...req.scope, title: text(req.body.title, 'Title', 150), category: req.body.category, amount: money(req.body.amount), date: date(req.body.date), note: typeof req.body.note === 'string' ? req.body.note.slice(0, 1000) : '', createdBy: req.user._id });
  res.status(201).json(record);
}));
router.get('/reports', managers, wrap(async (req, res) => {
  const { month, year } = feePeriod(req.query.month ? Number(req.query.month) : undefined, req.query.year ? Number(req.query.year) : undefined);
  const timezone = process.env.TZ || 'Asia/Kolkata';
  const inPeriod = value => { const period = feePeriod(undefined, undefined, new Date(value)); return period.month === month && period.year === year; };
  const [students, rooms, fees, payments, expenses, complaints] = await Promise.all([
    Student.find(req.scope).select('vacateDate dueAmount deposit'), Room.find(req.scope).select('beds'), Fee.find(req.scope), Payment.find(req.scope), Expense.find(req.scope), Complaint.countDocuments({ ...req.scope, status: { $ne: 'resolved' } }),
  ]);
  const active = students.filter(s => !s.vacateDate).length;
  const beds = rooms.reduce((sum, room) => sum + room.beds, 0);
  const collections = round(payments.filter(p => inPeriod(p.createdAt)).reduce((sum, p) => sum + p.amount, 0));
  const expense = round(expenses.filter(e => inPeriod(e.date)).reduce((sum, e) => sum + e.amount, 0));
  const pending = round(fees.reduce((sum, fee) => sum + fee.amount - fee.paidAmount, 0) + students.reduce((sum, student) => sum + student.dueAmount, 0));
  res.json({ month, year, timezone, activeStudents: active, rooms: rooms.length, beds, occupiedBeds: active, vacantBeds: Math.max(0, beds - active), occupancy: beds ? Math.round(active / beds * 100) : 0, collections, expenses: expense, netCashFlow: round(collections - expense), outstanding: pending, openComplaints: complaints, depositLiability: round(students.filter(s => !s.vacateDate).reduce((sum, s) => sum + (s.deposit || 0), 0)) });
}));
router.get('/exports/:kind', managers, wrap(async (req, res) => {
  let rows, columns;
  if (req.params.kind === 'students') {
    const records = await Student.find(req.scope).populate('roomId', 'roomNo');
    columns = ['name', 'phone', 'room', 'bed', 'joiningDate', 'status', 'admissionDue'];
    rows = records.map(s => ({ name: s.name, phone: s.phone, room: s.roomId?.roomNo, bed: s.bedNo, joiningDate: s.dateOfJoining.toISOString().slice(0, 10), status: s.vacateDate ? 'vacated' : 'active', admissionDue: s.dueAmount }));
  } else if (req.params.kind === 'payments') {
    const records = await Payment.find(req.scope).populate('studentId', 'name');
    columns = ['receipt', 'student', 'amount', 'method', 'date'];
    rows = records.map(p => ({ receipt: p.receiptNo, student: p.studentId?.name, amount: p.amount, method: p.method, date: p.createdAt.toISOString() }));
  } else if (req.params.kind === 'expenses') { rows = await Expense.find(req.scope).lean(); columns = ['title', 'category', 'amount', 'date', 'note']; }
  else fail(400, 'Unknown export');
  res.type('text/csv').attachment(`${req.params.kind}.csv`).send(csv(rows, columns));
}));
router.get('/reminders', managers, wrap(async (req, res) => res.json({ configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM), records: await Reminder.find(req.scope).sort({ createdAt: -1 }).limit(200) })));
router.post('/reminders/queue', managers, wrap(async (req, res) => res.json(await queueReminders(req.scope))));
router.post('/reminders/send', managers, wrap(async (req, res) => res.json(await deliverReminders(req.scope))));
export default router;
