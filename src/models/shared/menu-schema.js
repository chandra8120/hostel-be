import mongoose from 'mongoose';

export const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export default function createMenuSchema() {
  return new mongoose.Schema(Object.fromEntries(days.map((day) => [day, {
    type: String, required: true,
  }])), { timestamps: true });
}
