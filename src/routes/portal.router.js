import express from 'express';
import bcrypt from 'bcryptjs';
import Student from '../models/students.model.js';
import Fee from '../models/fee.model.js';
import { Branch, Payment, Complaint, Notice, MealPlan, MealOptOut, Leave } from '../models/operations.model.js';
import { identity } from '../middleware/auth.js';
import { asyncHandler as wrap } from '../middleware/errors.js';
import { fail, text, date } from '../utils/domain.js';
import { password, studentToken } from './session.router.js';
import validateId from '../middleware/validate-id.js';
const router = express.Router();
router.use(identity, (req, res, next) => req.student ? next() : res.status(403).json({ message: 'Student access required' }));
router.post('/password/defer', wrap(async (req, res) => {
  if (!req.student.portalSetupExpiresAt) fail(403, 'Password setup is unavailable');
  res.json({ token: studentToken(req.student._id, req.student.portalVersion, true, true) });
}));
router.post('/password/setup', wrap(async (req, res) => {
  if (!req.student.portalSetupExpiresAt || req.studentSetupDeferred) fail(403, 'Password setup is unavailable');
  const nextPassword = password(req.body.password);
  if (nextPassword !== req.body.confirmPassword) fail(400, 'Passwords must match');
  const student = await Student.findById(req.student._id).select('+portalPassword');
  if (!student || nextPassword === String(student.phone) || await bcrypt.compare(nextPassword, student.portalPassword)) fail(400, 'Choose a password different from your current password and phone number');
  const portalPassword = await bcrypt.hash(nextPassword, 12);
  const updated = await Student.findOneAndUpdate({
    _id: req.student._id, vacateDate: null, portalVersion: req.student.portalVersion,
    portalSetupExpiresAt: { $gt: new Date() },
  }, { $set: { portalPassword }, $unset: { portalSetupExpiresAt: 1 }, $inc: { portalVersion: 1 } }, { new: true }).select('+portalVersion');
  if (!updated) fail(401, 'Setup session expired. Please sign in again.');
  res.json({ token: studentToken(updated._id, updated.portalVersion) });
}));
router.use((req, res, next) => req.student.portalSetupExpiresAt && !req.studentSetupDeferred
  ? res.status(403).json({ message: 'Set your password to continue' })
  : next());
router.param('id', validateId);
const own = req => ({ ...req.scope, studentId: req.student._id });
router.get('/me', wrap(async (req, res) => {
  const [student, branch] = await Promise.all([Student.findById(req.student._id).select('-adharCard -address -adminId -portalVersion').populate('roomId', 'roomNo floor'), Branch.findById(req.scope.branchId).select('name slug phone noticeDays paymentInstructions')]);
  res.json({ student, branch });
}));
router.post('/password', wrap(async (req, res) => {
  const student = await Student.findById(req.student._id).select('+portalPassword');
  if (!student?.portalPassword || typeof req.body.currentPassword !== 'string' || !await bcrypt.compare(req.body.currentPassword, student.portalPassword)) fail(400, 'Current password is incorrect');
  const nextPassword = password(req.body.password);
  if (nextPassword === req.body.currentPassword || nextPassword === String(student.phone)) fail(400, 'Choose a password different from your current password and phone number');
  const portalPassword = await bcrypt.hash(nextPassword, 12);
  const updated = await Student.findOneAndUpdate({
    _id: req.student._id, vacateDate: null, portalVersion: req.student.portalVersion,
    portalSetupExpiresAt: req.studentSetupDeferred ? { $gt: new Date() } : null,
  }, { $set: { portalPassword }, $unset: { portalSetupExpiresAt: 1 }, $inc: { portalVersion: 1 } }, { new: true }).select('+portalVersion');
  if (!updated) fail(401, 'Student session is no longer active');
  res.json({ message: 'Password changed.', token: studentToken(updated._id, updated.portalVersion) });
}));
router.get('/fees', wrap(async (req, res) => res.json(await Fee.find(own(req)).sort({ year: -1, month: -1 }))));
router.get('/payments', wrap(async (req, res) => res.json(await Payment.find(own(req)).sort({ createdAt: -1 }))));
router.get('/payments/:id/receipt', wrap(async (req, res) => {
  const payment = await Payment.findOne({ _id: req.params.id, ...own(req) }).populate('studentId', 'name phone');
  if (!payment) fail(404, 'Receipt not found');
  res.json({ payment, branch: await Branch.findById(req.scope.branchId).select('name address phone') });
}));
router.get('/notices', wrap(async (req, res) => res.json(await Notice.find({ ...req.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).sort({ createdAt: -1 }))));
router.get('/notices/:id', wrap(async (req, res) => {
  const notice = await Notice.findOne({ _id: req.params.id, ...req.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
  if (!notice) fail(404, 'Notice not found');
  res.json(notice);
}));
router.get('/menus', wrap(async (req, res) => res.json(await MealPlan.find(req.scope))));
router.get('/complaints', wrap(async (req, res) => res.json(await Complaint.find(own(req)).sort({ createdAt: -1 }))));
router.post('/complaints', wrap(async (req, res) => res.status(201).json(await Complaint.create({ ...own(req), title: text(req.body.title, 'Title', 150), description: text(req.body.description, 'Description', 2000), category: req.body.category || 'other' }))));
function mealOptOutWindow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = key => parts.find(p => p.type === key).value;
  const today = Date.parse(`${get('year')}-${get('month')}-${get('day')}`);
  const dateAfter = days => new Date(today + days * 86400000).toISOString().slice(0, 10);
  return { minDate: dateAfter(1), maxDate: dateAfter(30) };
}
router.get('/meal-opt-outs', wrap(async (req, res) => {
  const records = await MealOptOut.find(own(req)).sort({ date: -1 }).limit(60);
  res.json(req.query.includeWindow === 'true' ? { records, ...mealOptOutWindow() } : records);
}));
export function optOutDate(value, now = new Date()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, 'Use a valid date');
  const parsed = date(value);
  if (parsed.toISOString().slice(0, 10) !== value) fail(400, 'Invalid calendar date');
  const { minDate, maxDate } = mealOptOutWindow(now);
  if (value < minDate || value > maxDate) fail(400, 'Meal changes must be for tomorrow through the next 30 days');
  return value;
}
router.post('/meal-opt-outs', wrap(async (req, res) => {
  const target = optOutDate(req.body.date);
  if (!['breakfast', 'lunch', 'dinner'].includes(req.body.meal)) fail(400, 'Invalid meal');
  res.status(201).json(await MealOptOut.findOneAndUpdate({ ...own(req), date: target, meal: req.body.meal }, { $setOnInsert: { ...own(req), date: target, meal: req.body.meal } }, { new: true, upsert: true, runValidators: true }));
}));
router.delete('/meal-opt-outs/:id', wrap(async (req, res) => {
  const record = await MealOptOut.findOne({ _id: req.params.id, ...own(req) });
  if (!record) fail(404, 'Meal opt-out not found');
  optOutDate(record.date);
  await record.deleteOne();
  res.json({ message: 'Meal restored' });
}));
router.get('/leaves', wrap(async (req, res) => res.json(await Leave.find(own(req)).sort({ createdAt: -1 }))));
router.post('/leaves', wrap(async (req, res) => {
  const from = date(req.body.from), until = date(req.body.until);
  if (until <= from || from < new Date()) fail(400, 'Select a future departure and a later return');
  res.status(201).json(await Leave.create({ ...own(req), from, until, reason: text(req.body.reason, 'Reason', 1000) }));
}));
export default router;
