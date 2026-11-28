import validateId from '../middleware/validate-id.js';
import express from "express";
import * as dinnerController from "../controllers/dinner.controller.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/", auth, dinnerController.createDinner);

router.get("/", dinnerController.getDinner);

router.patch("/:id", auth, dinnerController.updateDinner);

router.delete("/:id", auth, dinnerController.deleteDinner);

export default router;
