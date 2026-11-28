import mongoose from 'mongoose';
import Room from '../models/room.model.js';
import Student from '../models/students.model.js';
import { fail } from '../utils/domain.js';
export async function transaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } catch (error) {
    if (error.code === 20 || /Transaction numbers are only allowed/.test(error.message)) fail(503, 'This operation requires MongoDB Atlas or a replica set');
    throw error;
  } finally { await session.endSession(); }
}
export async function lockRoom(roomId, scope, session) {
  if (!mongoose.isObjectIdOrHexString(roomId)) fail(400, 'Invalid room ID');
  const room = await Room.findOneAndUpdate({ _id: roomId, ...scope }, { $inc: { lockVersion: 1 } }, { new: true, session });
  if (!room) fail(404, 'Room not found in this branch');
  return room;
}
export function chooseBed(beds, occupied, requested) {
  const used = new Set(occupied.map(s => s.bedNo));
  if (occupied.length >= beds) fail(409, 'Room is full');
  if (requested !== undefined && (!Number.isInteger(requested) || requested < 1 || requested > beds)) fail(400, 'Invalid bed number');
  if (requested !== undefined && used.has(requested)) fail(409, 'This bed is already occupied');
  return requested ?? Array.from({ length: beds }, (_, i) => i + 1).find(n => !used.has(n));
}
export async function allocate(room, studentId, requested, session) {
  const occupied = await Student.find({ roomId: room._id, vacateDate: null, ...(studentId && { _id: { $ne: studentId } }) }).select('bedNo').session(session);
  if (occupied.some(s => !s.bedNo)) fail(409, 'Existing bed assignments need migration before admitting students');
  return chooseBed(room.beds, occupied, requested);
}
export async function refresh(room, session) {
  const count = await Student.countDocuments({ roomId: room._id, vacateDate: null }).session(session);
  await Room.updateOne({ _id: room._id }, { $set: { status: count >= room.beds ? 'occupied' : 'available' } }, { session });
}
