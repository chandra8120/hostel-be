import validateId from '../middleware/validate-id.js';
import express from "express";
import * as lunchController from "../controllers/lunch.controller.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/", auth, lunchController.createLunch);

router.get("/", lunchController.getLunch);

router.patch("/:id", auth, lunchController.updateLunch);

router.delete("/:id", auth, lunchController.deleteLunch);

export default router;
