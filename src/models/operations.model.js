import mongoose from 'mongoose';
const { Schema } = mongoose;
const ref = (model, required = true) => ({ type: Schema.Types.ObjectId, ref: model, required });
const scope = { organizationId: ref('Admin'), branchId: ref('Branch') };
const str = (max = 500) => ({ type: String, trim: true, maxlength: max, required: true });
const amount = { type: Number, min: 0, required: true };
function model(name, fields, indexes = []) {
  const schema = new Schema(fields, { timestamps: true });
  indexes.forEach(([keys, opts]) => schema.index(keys, opts));
  return mongoose.model(name, schema);
}
export const Branch = model('Branch', { organizationId: ref('Admin'), name: str(100), slug: { ...str(100), unique: true }, address: str(), phone: str(20), description: { type: String, maxlength: 3000, default: '' }, facilities: [String], photos: [String], published: { type: Boolean, default: false }, noticeDays: { type: Number, default: 30, min: 0, max: 365 }, paymentInstructions: { type: String, maxlength: 2000, default: '' } });
export const Payment = model('Payment', { ...scope, studentId: ref('Students'), feeId: ref('Fee', false), amount, method: { type: String, enum: ['cash', 'online', 'bank'], required: true }, reference: { type: String, maxlength: 120 }, receiptNo: { type: String, required: true, unique: true }, requestId: str(100), collectedBy: ref('Admin') }, [[{ organizationId: 1, requestId: 1 }, { unique: true }]]);
export const Expense = model('Expense', { ...scope, title: str(150), category: { type: String, enum: ['rent', 'electricity', 'groceries', 'salary', 'maintenance', 'other'], required: true }, amount, date: { type: Date, required: true }, note: { type: String, maxlength: 1000 }, createdBy: ref('Admin') });
export const Complaint = model('Complaint', { ...scope, studentId: ref('Students'), title: str(150), description: str(2000), category: { type: String, enum: ['water', 'wifi', 'cleaning', 'electrical', 'other'], default: 'other' }, status: { type: String, enum: ['open', 'in-progress', 'resolved'], default: 'open' }, resolution: { type: String, maxlength: 1000, default: '' } });
export const Notice = model('Notice', { ...scope, title: str(150), message: str(3000), expiresAt: { type: Date, default: null }, createdBy: ref('Admin') });
export const MealPlan = model('MealPlan', { ...scope, day: { type: String, enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], required: true }, breakfast: str(), lunch: str(), dinner: str() }, [[{ branchId: 1, day: 1 }, { unique: true }]]);
export const MealOptOut = model('MealOptOut', { ...scope, studentId: ref('Students'), date: str(10), meal: { type: String, enum: ['breakfast', 'lunch', 'dinner'], required: true } }, [[{ studentId: 1, date: 1, meal: 1 }, { unique: true }]]);
export const Visitor = model('Visitor', { ...scope, studentId: ref('Students'), name: str(100), phone: str(20), purpose: str(), checkedInAt: { type: Date, default: Date.now }, checkedOutAt: { type: Date, default: null }, createdBy: ref('Admin') });
export const Leave = model('Leave', { ...scope, studentId: ref('Students'), reason: str(1000), from: { type: Date, required: true }, until: { type: Date, required: true }, status: { type: String, enum: ['pending', 'approved', 'rejected', 'returned'], default: 'pending' }, returnedAt: Date });
export const Admission = model('Admission', { ...scope, name: str(100), phone: str(20), email: { type: String, maxlength: 254 }, message: str(1000), joiningDate: Date, status: { type: String, enum: ['new', 'contacted', 'accepted', 'closed'], default: 'new' } });
export const Reminder = model('Reminder', { ...scope, studentId: ref('Students'), feeId: ref('Fee'), monthKey: str(20), email: str(254), message: str(2000), status: { type: String, enum: ['queued', 'sending', 'sent', 'failed'], default: 'queued' }, error: { type: String, maxlength: 500 }, sentAt: Date }, [[{ feeId: 1, monthKey: 1 }, { unique: true }]]);
export const Audit = model('Audit', { organizationId: ref('Admin'), branchId: ref('Branch', false), actorId: ref('Admin'), action: str(100), targetId: String });
