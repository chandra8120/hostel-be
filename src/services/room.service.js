import Room from '../models/room.model.js';
import Student from '../models/students.model.js';

export async function syncRoomStatus(roomId) {
  const room = await Room.findById(roomId);
  if (!room) return;
  const count = await Student.countDocuments({ roomId, vacateDate: null });
  await Room.updateOne({ _id: roomId }, { $set: { status: count >= room.beds ? 'occupied' : 'available' } });
}

export async function assertRoomCapacity(roomId, excludeStudentId) {
  const room = await Room.findById(roomId);
  if (!room) throw Object.assign(new Error('Room not found'), { status: 404 });
  const filter = { roomId, vacateDate: null };
  if (excludeStudentId) filter._id = { $ne: excludeStudentId };
  if (await Student.countDocuments(filter) >= room.beds) {
    throw Object.assign(new Error(`Room No ${room.roomNo} is already full.`), { status: 409 });
  }
  return room;
}
