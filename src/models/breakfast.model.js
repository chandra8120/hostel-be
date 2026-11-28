import mongoose from 'mongoose';
import createMenuSchema from './shared/menu-schema.js';

export default mongoose.model('Breakfast', createMenuSchema());
