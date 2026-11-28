import mongoose from "mongoose";

const feeSchema = new mongoose.Schema({
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Students", required: true },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    amount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ["pending", "paid"], default: "pending" },
    paidDate: { type: Date, default: null },
}, { timestamps: true });

feeSchema.index({ studentId: 1, month: 1, year: 1 }, { unique: true });

export default mongoose.model("Fee", feeSchema);
