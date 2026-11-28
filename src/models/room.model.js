import mongoose from "mongoose";

const roomSchema = new mongoose.Schema({
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    lockVersion: { type: Number, default: 0 },
    roomNo: { type: Number, required: true, min: 1, validate: Number.isInteger },
    floor: { type: Number, required: true }, // Floor number
    beds: { type: Number, required: true, min: 1, validate: Number.isInteger }, // Total beds in room
    sharing: { type: Number,  required: true }, // Type of sharing
    amount: { type: Number, required: true, min: 0 }, // Rent amount
    status: { type: String, enum: ["available", "occupied"], default: "available" }, // Room availability
    facilities: { type: [String], default: [] }
}, { timestamps: true });
roomSchema.index({ branchId: 1, roomNo: 1 }, { unique: true });

export default mongoose.model("Room", roomSchema);
  
