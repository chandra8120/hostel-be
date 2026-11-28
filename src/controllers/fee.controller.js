import Fee from "../models/fee.model.js";
import { generateMonthlyFees, feePeriod } from '../services/fee.service.js';

const generateFeesNow = async (req, res, next) => {
    try {
        const { month, year } = req.body;
        const created = await generateMonthlyFees(month, year);
        res.status(201).json({ message: `Generated ${created} fee record(s)` });
    } catch (error) {
        return next(error);
    }
};

const getAllFees = async (req, res, next) => {
    try {
        const { month, year, status } = req.query;
        const filter = {};
        if (month !== undefined) feePeriod(Number(month), year === undefined ? undefined : Number(year));
        if (year !== undefined) feePeriod(month === undefined ? undefined : Number(month), Number(year));
        if (status && !['pending', 'paid'].includes(status)) return res.status(400).json({ message: 'Invalid fee status' });
        if (month) filter.month = Number(month);
        if (year) filter.year = Number(year);
        if (status) filter.status = status;

        const fees = await Fee.find(filter)
            .populate("studentId", "name phone")
            .populate("roomId", "roomNo floor");
        res.status(200).json(fees);
    } catch (error) {
        return next(error);
    }
};

const getPendingFees = async (req, res, next) => {
    try {
        const fees = await Fee.find({ status: "pending" })
            .populate("studentId", "name phone")
            .populate("roomId", "roomNo floor");
        res.status(200).json(fees);
    } catch (error) {
        return next(error);
    }
};

const getFeesByStudent = async (req, res, next) => {
    try {
        const fees = await Fee.find({ studentId: req.params.studentId }).sort({ year: -1, month: -1 });
        res.status(200).json(fees);
    } catch (error) {
        return next(error);
    }
};

const getFeeById = async (req, res, next) => {
    try {
        const fee = await Fee.findById(req.params.id);
        if (!fee) {
            return res.status(404).json({ message: "Fee record not found" });
        }
        res.status(200).json(fee);
    } catch (error) {
        return next(error);
    }
};

const markFeePaid = async (req, res, next) => {
    try {
        const { paidAmount } = req.body;
        const fee = await Fee.findById(req.params.id);
        if (!fee) {
            return res.status(404).json({ message: "Fee record not found" });
        }

        if (paidAmount !== undefined && (typeof paidAmount !== 'number' || !Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > fee.amount)) {
            return res.status(400).json({ message: 'Paid amount must be between zero and the fee amount' });
        }
        fee.paidAmount = paidAmount ?? fee.amount;
        fee.status = fee.paidAmount >= fee.amount ? "paid" : "pending";
        fee.paidDate = fee.status === "paid" ? new Date() : null;
        await fee.save();

        res.status(200).json({ message: "Fee updated", data: fee });
    } catch (error) {
        return next(error);
    }
};

const deleteFee = async (req, res, next) => {
    try {
        const deleted = await Fee.findByIdAndDelete(req.params.id);
        if (!deleted) {
            return res.status(404).json({ message: "Fee record not found" });
        }
        res.status(200).json({ message: "Fee record deleted successfully" });
    } catch (error) {
        return next(error);
    }
};

export default {
    generateMonthlyFees,
    generateFeesNow,
    getAllFees,
    getPendingFees,
    getFeesByStudent,
    getFeeById,
    markFeePaid,
    deleteFee,
};
