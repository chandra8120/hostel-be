import validateId from '../middleware/validate-id.js';
import express from "express";
import breakfastController from "../controllers/breakfast.controller.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/", auth, breakfastController.createBreakfast);

router.get("/", breakfastController.getAllBreakfasts);

router.get("/:id", breakfastController.getBreakfastById);


router.patch("/:id", auth, breakfastController.updateBreakfast);

router.delete("/:id", auth, breakfastController.deleteBreakfast);

export default router;
