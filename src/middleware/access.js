import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Admin from '../models/admin.model.js';
import Student from '../models/students.model.js';
import { Branch } from '../models/operations.model.js';
import { fail } from '../utils/domain.js';

async function loadStudentSession(decoded) {
  const student = await Student.findById(decoded.id).select('+portalVersion +portalSetupExpiresAt');
  if (!student || student.vacateDate || decoded.version !== student.portalVersion || !student.organizationId || !student.branchId) fail(401, 'Student session is no longer active');
  if (Boolean(decoded.setup) !== Boolean(student.portalSetupExpiresAt) || (decoded.setup && student.portalSetupExpiresAt <= new Date())) fail(401, 'Student setup session expired. Please sign in again.');
  return student;
}

export async function authenticateStudentSocket(token) {
  const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (decoded.kind !== 'student' || !Number.isFinite(decoded.exp) || !mongoose.isObjectIdOrHexString(decoded.id) || (decoded.setup && !decoded.deferred)) fail(401, 'Student portal session required');
  const student = await loadStudentSession(decoded);
  const expiresAt = Math.min(decoded.exp * 1000, student.portalSetupExpiresAt?.getTime() ?? Infinity);
  return { student, expiresAt };
}

export async function identity(req, res, next) {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return res.status(401).json({ message: 'Please sign in' });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!mongoose.isObjectIdOrHexString(decoded.id)) throw new Error();
  } catch { return res.status(401).json({ message: 'Invalid or expired session' }); }
  try {
    if (decoded.kind === 'student') {
      const student = await loadStudentSession(decoded);
      req.student = student;
      req.studentSetupDeferred = decoded.setup === true && decoded.deferred === true;
      req.scope = { organizationId: student.organizationId, branchId: student.branchId };
    } else {
      const admin = await Admin.findById(decoded.id).select('-password +sessionVersion');
      if (!admin) return res.status(401).json({ message: 'Admin no longer exists' });
      if ((decoded.version ?? 0) !== admin.sessionVersion) return res.status(401).json({ message: 'Session revoked. Please sign in again.' });
      if (!admin.organizationId) return res.status(503).json({ message: 'Account requires the organization migration. Contact the owner.' });
      req.user = admin;
    }
    next();
  } catch (error) { next(error); }
}
export default function auth(req, res, next) {
  return identity(req, res, error => {
    if (error) return next(error);
    if (!req.user) return res.status(403).json({ message: 'Administrator access required' });
    next();
  });
}
export const roles = (...allowed) => (req, res, next) => {
  if (!req.user || !allowed.includes(req.user.role)) return res.status(403).json({ message: 'Your role does not permit this action' });
  next();
};
export async function branchScope(req, res, next) {
  try {
    const branchId = req.headers['x-branch-id'] || req.user.branchIds?.[0];
    if (!mongoose.isObjectIdOrHexString(branchId)) fail(400, 'Select a branch first');
    const branch = await Branch.findOne({ _id: branchId, organizationId: req.user.organizationId });
    if (!branch || (req.user.role !== 'owner' && !req.user.branchIds.some(id => String(id) === String(branchId)))) fail(403, 'Branch access denied');
    req.branch = branch;
    req.scope = { organizationId: req.user.organizationId, branchId: branch._id };
    next();
  } catch (error) { next(error); }
}
