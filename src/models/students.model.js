import mongoose from "mongoose";

const studentSchema = new mongoose.Schema({
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    bedNo: { type: Number, min: 1, validate: Number.isInteger },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    portalPassword: { type: String, select: false },
    portalSetupExpiresAt: { type: Date, select: false },
    portalVersion: { type: Number, default: 0, select: false },
    deposit: { type: Number, min: 0, default: 0 },
    noticeDate: { type: Date, default: null },
    expectedVacateDate: { type: Date, default: null },
    checkout: { type: mongoose.Schema.Types.Mixed, default: null },
    name: { type: String, required: true }, 
    phone:{type:Number,required:true},
    address: { type: String, required: true }, 
    adharCard: { type: String, required: true }, 
    photo: { type: String, default: '' },
    payType: { type: String, enum: ["online", "cash"], required: true }, 
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    dueAmount: { type: Number, default: 0, min: 0 },
    dateOfJoining: { type: Date, required: true },
    vacateDate: { type: Date, default: null }, 
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true }, 
}, { timestamps: true });
studentSchema.index({ roomId: 1, bedNo: 1 }, { unique: true, partialFilterExpression: { vacateDate: null, bedNo: { $type: 'number' } } });
studentSchema.index({ branchId: 1, phone: 1 }, { unique: true, partialFilterExpression: { vacateDate: null, branchId: { $type: 'objectId' } } });
studentSchema.index({ phone: 1, vacateDate: 1 });

export default mongoose.model("Students", studentSchema);
