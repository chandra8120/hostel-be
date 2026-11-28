import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import Admin from '../models/admin.model.js';
import Student from '../models/students.model.js';
import { Branch, Admission, Audit } from '../models/operations.model.js';
import auth, { roles } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { asyncHandler as wrap } from '../middleware/errors.js';
import { fail, text, date } from '../utils/domain.js';
import pick from '../utils/pick.js';
import { transaction } from '../services/allocation.service.js';
const router = express.Router();
const limited = rateLimit();
const publicLimit = rateLimit({ limit: 10, windowMs: 60 * 60 * 1000 });
const signupLimit = rateLimit({ limit: 5, windowMs: 60 * 60 * 1000 });
const loopbackAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const token = (id, extra = {}) => jwt.sign({ id, ...extra }, process.env.JWT_SECRET, { expiresIn: '12h', algorithm: 'HS256' });
export const studentToken = (id, version, setup = false, deferred = false) => token(id, { kind: 'student', version, setup, deferred });
export function password(value) {
  if (typeof value !== 'string' || value.length < 10 || Buffer.byteLength(value) > 72) fail(400, 'Password must be at least 10 characters and at most 72 bytes');
  return value;
}
export function phone(value) {
  if (typeof value !== 'string' || !/^\+?[0-9]{10,15}$/.test(value)) fail(400, 'Use a valid phone number (10–15 digits)');
  return value;
}
export function branchBody(body) {
  const result = pick(body, ['name', 'slug', 'address', 'phone', 'description', 'facilities', 'photos', 'published', 'noticeDays', 'paymentInstructions']);
  if (result.slug !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(result.slug)) fail(400, 'Public slug must contain lowercase letters, numbers and hyphens');
  if (result.photos && (!Array.isArray(result.photos) || result.photos.length > 10 || result.photos.some(url => !/^https:\/\//.test(url)))) fail(400, 'Use at most ten HTTPS photo URLs');
  if (result.facilities && (!Array.isArray(result.facilities) || result.facilities.length > 30 || result.facilities.some(v => typeof v !== 'string' || v.length > 100))) fail(400, 'Invalid facilities');
  return result;
}
router.post('/admin/signup', signupLimit, wrap(async (req, res) => {
  const localRequest = loopbackAddresses.has(req.socket.remoteAddress);
  if (!localRequest || process.env.NODE_ENV === 'production' || process.env.ALLOW_LOCAL_HOSTEL_SIGNUP !== 'true') {
    fail(403, 'Hostel registration is unavailable on this server.');
  }
  const body = req.body ?? {};
  const name = text(body.name, 'Owner name', 100);
  const number = phone(body.phone);
  const secret = body.password;
  if (typeof secret !== 'string' || Array.from(secret).length < 8 ||
      !/[A-Z]/.test(secret) || !/[a-z]/.test(secret) ||
      !/[0-9]/.test(secret) || !/[\p{P}\p{S}]/u.test(secret)) {
    fail(400, 'Use at least 8 characters with an uppercase letter, a lowercase letter, a number, and a special symbol.');
  }
  if (Buffer.byteLength(secret, 'utf8') > 72) fail(400, 'Password must be at most 72 bytes.');
  const branchName = text(body.branchName, 'Hostel name', 100);
  const address = text(body.address, 'Hostel address');
  const branchPhone = body.branchPhone ? phone(body.branchPhone) : number;
  const ownerId = new mongoose.Types.ObjectId();
  const branchId = new mongoose.Types.ObjectId();
  const slugBase = branchName.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').slice(0, 75).replace(/^-|-$/g, '') || 'hostel';
  const slug = `${slugBase}-${branchId}`;
  const hashed = await bcrypt.hash(secret, 12);
  try {
    await transaction(async session => {
      await Admin.create([{ _id: ownerId, organizationId: ownerId, name, phone: number, password: hashed, role: 'owner', branchIds: [branchId] }], { session });
      await Branch.create([{ _id: branchId, organizationId: ownerId, name: branchName, address, phone: branchPhone, slug, published: false }], { session });
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.phone) fail(409, 'That phone number is already registered. Sign in to your workspace.');
    throw error;
  }
  res.status(201).json({ message: 'Hostel registered. Sign in to your workspace.' });
}));
router.post('/admin/login', limited, wrap(async (req, res) => {
  const number = phone(req.body.phone);
  if (typeof req.body.password !== 'string' || req.body.password.length > 256) fail(400, 'Password is required');
  const admin = await Admin.findOne({ phone: number }).select('+sessionVersion');
  if (!admin || !await bcrypt.compare(req.body.password, admin.password)) fail(401, 'Invalid phone number or password');
  if (!admin.organizationId) fail(503, 'Owner must run the organization migration before sign in');
  res.json({ token: token(admin._id, { kind: 'admin', version: admin.sessionVersion }), user: { id: admin._id, name: admin.name, role: admin.role } });
}));
router.post('/portal/login', limited, wrap(async (req, res) => {
  if (typeof req.body.password !== 'string' || req.body.password.length > 256) fail(400, 'Password is required');
  const filter = { phone: phone(req.body.phone), vacateDate: null, portalPassword: { $type: 'string' }, organizationId: { $type: 'objectId' }, branchId: { $type: 'objectId' } };
  const invalidLogin = req.body.branch
    ? 'Invalid phone number or password for this hostel.'
    : 'Unable to sign in. Check your phone number and password, or use the login link from your hostel.';
  if (req.body.branch) {
    const branch = await Branch.findOne({ slug: text(req.body.branch, 'Branch slug', 100) });
    if (!branch) fail(401, invalidLogin);
    Object.assign(filter, { branchId: branch._id, organizationId: branch.organizationId });
  }
  const students = await Student.find(filter).limit(2).select('+portalPassword +portalVersion +portalSetupExpiresAt');
  const [student] = students;
  if (students.length !== 1 || !await bcrypt.compare(req.body.password, student.portalPassword)) fail(401, invalidLogin);
  if (student.portalSetupExpiresAt && student.portalSetupExpiresAt <= new Date()) fail(401, 'Temporary password expired. Ask the hostel office for a new one.');
  const passwordChangeRequired = Boolean(student.portalSetupExpiresAt);
  res.json({ token: studentToken(student._id, student.portalVersion, passwordChangeRequired), passwordChangeRequired });
}));
router.get('/public/hostels/:slug', wrap(async (req, res) => {
  const branch = await Branch.findOne({ slug: req.params.slug, published: true }).select('name slug address phone description facilities photos');
  if (!branch) fail(404, 'Hostel page not found');
  res.json(branch);
}));
router.post('/public/hostels/:slug/admissions', publicLimit, wrap(async (req, res) => {
  const branch = await Branch.findOne({ slug: req.params.slug, published: true });
  if (!branch) fail(404, 'Hostel page not found');
  const data = { name: text(req.body.name, 'Name', 100), phone: phone(req.body.phone), message: text(req.body.message, 'Message', 1000), ...(req.body.email && { email: text(req.body.email, 'Email', 254) }), ...(req.body.joiningDate && { joiningDate: date(req.body.joiningDate) }) };
  await Admission.create({ ...data, organizationId: branch.organizationId, branchId: branch._id });
  res.status(201).json({ message: 'Your enquiry has been received. The hostel office will contact you.' });
}));
router.get('/admin/me', auth, wrap(async (req, res) => {
  const branches = await Branch.find({ organizationId: req.user.organizationId, ...(req.user.role !== 'owner' && { _id: { $in: req.user.branchIds } }) });
  res.json({ user: req.user, branches });
}));
router.post('/admin/password', auth, limited, wrap(async (req, res) => {
  const admin = await Admin.findById(req.user._id);
  if (typeof req.body.currentPassword !== 'string' || !await bcrypt.compare(req.body.currentPassword, admin.password)) fail(400, 'Current password is incorrect');
  await Admin.updateOne({ _id: admin._id }, { $set: { password: await bcrypt.hash(password(req.body.password), 12) }, $inc: { sessionVersion: 1 } });
  res.json({ message: 'Password changed. Sign in again on all devices.' });
}));
router.post('/admin/:id/reset-password', auth, roles('owner'), limited, wrap(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(400, 'Invalid staff ID');
  const result = await Admin.updateOne({ _id: req.params.id, organizationId: req.user.organizationId, role: { $ne: 'owner' } }, { $set: { password: await bcrypt.hash(password(req.body.password), 12) }, $inc: { sessionVersion: 1 } });
  if (!result.matchedCount) fail(404, 'Staff account not found');
  res.json({ message: 'Staff password reset and previous sessions revoked' });
}));
router.get('/branches', auth, wrap(async (req, res) => res.json(await Branch.find({ organizationId: req.user.organizationId, ...(req.user.role !== 'owner' && { _id: { $in: req.user.branchIds } }) }))));
router.post('/branches', auth, roles('owner'), wrap(async (req, res) => {
  const branch = await Branch.create({ ...branchBody(req.body), organizationId: req.user.organizationId });
  await Admin.updateOne({ _id: req.user._id }, { $addToSet: { branchIds: branch._id } });
  res.status(201).json(branch);
}));
router.patch('/branches/:id', auth, roles('owner'), wrap(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(400, 'Invalid branch ID');
  const branch = await Branch.findOneAndUpdate({ _id: req.params.id, organizationId: req.user.organizationId }, { $set: branchBody(req.body) }, { new: true, runValidators: true });
  if (!branch) fail(404, 'Branch not found');
  res.json(branch);
}));
router.get('/admin', auth, roles('owner'), wrap(async (req, res) => res.json(await Admin.find({ organizationId: req.user.organizationId }).select('-password'))));
router.post('/admin', auth, roles('owner'), wrap(async (req, res) => {
  if (!['manager', 'staff'].includes(req.body.role)) fail(400, 'Select manager or staff role');
  if (!Array.isArray(req.body.branchIds) || !req.body.branchIds.length || req.body.branchIds.some(id => !mongoose.isObjectIdOrHexString(id))) fail(400, 'Select valid branches');
  const ids = [...new Set(req.body.branchIds)];
  if (await Branch.countDocuments({ _id: { $in: ids }, organizationId: req.user.organizationId }) !== ids.length) fail(400, 'Branches must belong to this organization');
  const admin = await Admin.create({ name: text(req.body.name, 'Name', 100), phone: phone(req.body.phone), password: await bcrypt.hash(password(req.body.password), 12), role: req.body.role, branchIds: ids, organizationId: req.user.organizationId });
  await Audit.create({ organizationId: req.user.organizationId, actorId: req.user._id, action: 'staff.created', targetId: String(admin._id) });
  res.status(201).json({ id: admin._id, message: 'Staff account created' });
}));
router.delete('/admin/:id', auth, roles('owner'), wrap(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(400, 'Invalid admin ID');
  const removed = await Admin.findOneAndDelete({ _id: req.params.id, organizationId: req.user.organizationId, role: { $ne: 'owner' } });
  if (!removed) fail(404, 'Staff account not found; owner accounts cannot be deleted');
  await Audit.create({ organizationId: req.user.organizationId, actorId: req.user._id, action: 'staff.deleted', targetId: req.params.id });
  res.json({ message: 'Staff access revoked' });
}));
router.patch('/admin/:id', auth, roles('owner'), wrap(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(400, 'Invalid admin ID');
  if (!['manager', 'staff'].includes(req.body.role) || !Array.isArray(req.body.branchIds) || !req.body.branchIds.length || req.body.branchIds.some(id => !mongoose.isObjectIdOrHexString(id))) fail(400, 'Select a role and valid branches');
  const ids = [...new Set(req.body.branchIds)];
  if (await Branch.countDocuments({ _id: { $in: ids }, organizationId: req.user.organizationId }) !== ids.length) fail(400, 'Branches must belong to this organization');
  const admin = await Admin.findOneAndUpdate({ _id: req.params.id, organizationId: req.user.organizationId, role: { $ne: 'owner' } }, { $set: { role: req.body.role, branchIds: ids }, $inc: { sessionVersion: 1 } }, { new: true, runValidators: true }).select('-password');
  if (!admin) fail(404, 'Staff account not found');
  res.json({ message: 'Staff permissions updated and previous sessions revoked', admin });
}));
export default router;
