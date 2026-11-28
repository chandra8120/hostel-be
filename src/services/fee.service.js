import Fee from '../models/fee.model.js';
import Student from '../models/students.model.js';
import { transaction } from './allocation.service.js';
import { Branch } from '../models/operations.model.js';

export function feePeriod(month, year, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: process.env.TZ || 'Asia/Kolkata', month: 'numeric', year: 'numeric',
  }).formatToParts(now);
  month ??= Number(parts.find((part) => part.type === 'month').value);
  year ??= Number(parts.find((part) => part.type === 'year').value);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1970 || year > 9999) {
    throw Object.assign(new Error('Invalid month or year'), { status: 400 });
  }
  return { month, year };
}

export async function generateMonthlyFees(targetMonth, targetYear, scope) {
  const { month, year } = feePeriod(targetMonth, targetYear);
  if (!scope) {
    let total = 0;
    for (const branch of await Branch.find()) total += await generateMonthlyFees(month, year, { organizationId: branch.organizationId, branchId: branch._id });
    return total;
  }
  const students = await Student.find({ ...scope, vacateDate: null }).select('_id');
  let created = 0;
  for (const candidate of students) {
    try {
      created += await transaction(async session => {
        const student = await Student.findOneAndUpdate({ _id: candidate._id, ...scope, vacateDate: null }, { $set: { updatedAt: new Date() } }, { new: true, session }).populate('roomId', 'amount');
        if (!student?.roomId) return 0;
        const joined = feePeriod(undefined, undefined, student.dateOfJoining);
        if (joined.year * 12 + joined.month > year * 12 + month) return 0;
        const amount = student.roomId.amount;
        const result = await Fee.updateOne({ studentId: student._id, month, year }, { $setOnInsert: { ...scope, roomId: student.roomId._id, amount, status: amount === 0 ? 'paid' : 'pending' } }, { upsert: true, runValidators: true, session });
        return result.upsertedCount;
      });
    } catch (error) { if (error.code !== 11000) throw error; }
  }
  return created;
}
