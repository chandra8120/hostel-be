import Room from '../models/room.model.js';

export async function reconcileRoomIndexes() {
  await Room.createIndexes();
  const indexes = await Room.collection.indexes();
  const legacy = indexes.find(index => index.name === 'roomNo_1' && index.unique &&
    Object.keys(index.key).length === 1 && index.key.roomNo === 1);
  if (!legacy) return false;

  try {
    await Room.collection.dropIndex(legacy.name);
    return true;
  } catch (error) {
    if (error.code !== 27) throw error;
    return false;
  }
}
