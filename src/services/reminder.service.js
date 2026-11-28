import nodemailer from 'nodemailer';
import Fee from '../models/fee.model.js';
import { Reminder } from '../models/operations.model.js';
import { round } from '../utils/domain.js';
export async function queueReminders(scope) {
  const fees = await Fee.find({ ...scope, status: 'pending' }).populate('studentId', 'name email');
  let queued = 0, skipped = 0;
  const monthKey = new Date().toISOString().slice(0, 7);
  for (const fee of fees) {
    if (!fee.studentId?.email || fee.amount <= fee.paidAmount) { skipped++; continue; }
    const result = await Reminder.updateOne({ feeId: fee._id, monthKey }, { $setOnInsert: { ...scope, studentId: fee.studentId._id, email: fee.studentId.email, message: `Hello ${fee.studentId.name}, your hostel fee balance for ${fee.month}/${fee.year} is INR ${round(fee.amount - fee.paidAmount)}. Please contact your hostel office for payment.`, status: 'queued' } }, { upsert: true });
    queued += result.upsertedCount;
  }
  return { queued, skipped };
}
export async function deliverReminders(scope) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) return { configured: false, sent: 0, failed: 0 };
  const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', ...(process.env.SMTP_USER && { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }), connectionTimeout: 10000, socketTimeout: 15000 });
  let sent = 0, failed = 0;
  for (let i = 0; i < 50; i++) {
    const reminder = await Reminder.findOneAndUpdate({ ...scope, status: 'queued' }, { $set: { status: 'sending' } }, { new: true });
    if (!reminder) break;
    try {
      await transport.sendMail({ from: process.env.SMTP_FROM, to: reminder.email, subject: 'Hostel fee reminder', text: reminder.message });
      reminder.status = 'sent'; reminder.sentAt = new Date(); sent++;
    } catch { reminder.status = 'failed'; reminder.error = 'Email delivery failed. Check SMTP configuration and provider logs.'; failed++; }
    await reminder.save();
  }
  transport.close();
  return { configured: true, sent, failed };
}
