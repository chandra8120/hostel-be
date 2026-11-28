import validateId from '../middleware/validate-id.js';
import express from "express";
import feeController from "../controllers/fee.controller.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/generate", auth, feeController.generateFeesNow);

router.get("/", auth, feeController.getAllFees);

router.get("/pending", auth, feeController.getPendingFees);

router.get("/student/:studentId", auth, feeController.getFeesByStudent);

router.get("/:id", auth, feeController.getFeeById);

router.patch("/:id/pay", auth, feeController.markFeePaid);

router.delete("/:id", auth, feeController.deleteFee);

export default router;
