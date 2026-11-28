import express from 'express';
import { Complaint, Notice, MealPlan, MealOptOut, Visitor, Leave, Admission, Audit } from '../models/operations.model.js';
import Student from '../models/students.model.js';
import { roles } from '../middleware/auth.js';
import validateId from '../middleware/validate-id.js';
import { asyncHandler as wrap } from '../middleware/errors.js';
import { fail, text, date } from '../utils/domain.js';
import pick from '../utils/pick.js';
import mongoose from 'mongoose';
import { publishNoticeEvent } from '../services/notice-socket.service.js';
const router = express.Router();
const managers = roles('owner', 'manager');
router.param('id', validateId);
async function studentInBranch(id, scope) {
  if (!mongoose.isObjectIdOrHexString(id)) fail(400, 'Select a valid student');
  if (!await Student.exists({ _id: id, ...scope, vacateDate: null })) fail(404, 'Active student not found in this branch');
}
async function update(Model, req, body) {
  const record = await Model.findOneAndUpdate({ _id: req.params.id, ...req.scope }, { $set: body }, { new: true, runValidators: true });
  if (!record) fail(404, 'Record not found');
  return record;
}
router.get('/complaints', wrap(async (req, res) => res.json(await Complaint.find(req.scope).populate('studentId', 'name').sort({ createdAt: -1 }))));
router.post('/complaints', wrap(async (req, res) => {
  await studentInBranch(req.body.studentId, req.scope);
  res.status(201).json(await Complaint.create({ ...req.scope, studentId: req.body.studentId, title: text(req.body.title, 'Title', 150), description: text(req.body.description, 'Description', 2000), category: req.body.category || 'other' }));
}));
router.patch('/complaints/:id', wrap(async (req, res) => res.json(await update(Complaint, req, pick(req.body, ['status', 'resolution'])))));
router.get('/notices', wrap(async (req, res) => res.json(await Notice.find(req.scope).sort({ createdAt: -1 }))));
router.post('/notices', managers, wrap(async (req, res) => {
  const notice = await Notice.create({ ...req.scope, title: text(req.body.title, 'Title', 150), message: text(req.body.message, 'Message', 3000), ...(req.body.expiresAt && { expiresAt: date(req.body.expiresAt) }), createdBy: req.user._id });
  if (!notice.expiresAt || notice.expiresAt > new Date()) publishNoticeEvent(req.scope, 'notice:published', notice._id);
  res.status(201).json(notice);
}));
router.delete('/notices/:id', managers, wrap(async (req, res) => {
  const result = await Notice.deleteOne({ _id: req.params.id, ...req.scope });
  if (!result.deletedCount) fail(404, 'Notice not found');
  publishNoticeEvent(req.scope, 'notice:removed', req.params.id);
  res.json({ message: 'Notice removed' });
}));
router.get('/menus', wrap(async (req, res) => res.json(await MealPlan.find(req.scope))));
router.put('/menus/:day', managers, wrap(async (req, res) => {
  if (!['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].includes(req.params.day)) fail(400, 'Invalid weekday');
  const meals = Object.fromEntries(['breakfast', 'lunch', 'dinner'].map(key => [key, text(req.body[key], key)]));
  res.json(await MealPlan.findOneAndUpdate({ ...req.scope, day: req.params.day }, { $set: meals }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }));
}));
router.get('/meal-opt-outs', wrap(async (req, res) => {
  const target = req.query.date || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) fail(400, 'Invalid date');
  const [records, active] = await Promise.all([MealOptOut.find({ ...req.scope, date: target }).populate('studentId', 'name'), Student.countDocuments({ ...req.scope, vacateDate: null })]);
  res.json({ date: target, activeStudents: active, records, estimates: Object.fromEntries(['breakfast', 'lunch', 'dinner'].map(meal => [meal, Math.max(0, active - records.filter(r => r.meal === meal).length)])) });
}));
router.get('/visitors', wrap(async (req, res) => res.json(await Visitor.find(req.scope).populate('studentId', 'name').sort({ checkedInAt: -1 }))));
router.post('/visitors', wrap(async (req, res) => {
  await studentInBranch(req.body.studentId, req.scope);
  res.status(201).json(await Visitor.create({ ...req.scope, studentId: req.body.studentId, name: text(req.body.name, 'Visitor name', 100), phone: text(req.body.phone, 'Phone', 20), purpose: text(req.body.purpose, 'Purpose'), createdBy: req.user._id }));
}));
router.post('/visitors/:id/checkout', wrap(async (req, res) => {
  const visitor = await Visitor.findOneAndUpdate({ _id: req.params.id, ...req.scope, checkedOutAt: null }, { $set: { checkedOutAt: new Date() } }, { new: true });
  if (!visitor) fail(409, 'Visitor not found or already checked out');
  res.json(visitor);
}));
router.get('/leaves', wrap(async (req, res) => res.json(await Leave.find(req.scope).populate('studentId', 'name').sort({ createdAt: -1 }))));
router.post('/leaves', wrap(async (req, res) => {
  await studentInBranch(req.body.studentId, req.scope);
  const from = date(req.body.from), until = date(req.body.until);
  if (until <= from) fail(400, 'Expected return must be after departure');
  res.status(201).json(await Leave.create({ ...req.scope, studentId: req.body.studentId, reason: text(req.body.reason, 'Reason', 1000), from, until }));
}));
router.patch('/leaves/:id', wrap(async (req, res) => {
  const leave = await Leave.findOne({ _id: req.params.id, ...req.scope });
  if (!leave) fail(404, 'Leave not found');
  const allowed = leave.status === 'pending' ? ['approved', 'rejected'] : leave.status === 'approved' ? ['returned'] : [];
  if (!allowed.includes(req.body.status)) fail(409, 'Invalid leave status transition');
  const result = await Leave.findOneAndUpdate({ _id: leave._id, ...req.scope, status: leave.status }, { $set: { status: req.body.status, ...(req.body.status === 'returned' && { returnedAt: new Date() }) } }, { new: true });
  if (!result) fail(409, 'Leave changed. Refresh and retry');
  res.json(result);
}));
router.get('/admissions', managers, wrap(async (req, res) => res.json(await Admission.find(req.scope).sort({ createdAt: -1 }))));
router.patch('/admissions/:id', managers, wrap(async (req, res) => res.json(await update(Admission, req, { status: req.body.status }))));
router.get('/audit', roles('owner'), wrap(async (req, res) => res.json(await Audit.find({ organizationId: req.user.organizationId }).sort({ createdAt: -1 }).limit(200))));
export default router;
