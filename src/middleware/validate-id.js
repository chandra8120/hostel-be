import mongoose from 'mongoose';

export default function validateId(req, res, next, value) {
  if (!mongoose.isObjectIdOrHexString(value)) {
    return res.status(400).json({ message: 'Invalid ID' });
  }
  next();
}
