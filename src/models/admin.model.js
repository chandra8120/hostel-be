import mongoose from "mongoose";

const adminSchema = new mongoose.Schema({
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    branchIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }],
    role: { type: String, enum: ['owner', 'manager', 'staff'], default: 'staff' },
    sessionVersion: { type: Number, default: 0, select: false },
}, { timestamps: true });

export default mongoose.model("Admin", adminSchema);
