import validateId from '../middleware/validate-id.js';
import express from "express";
import adminController from "../controllers/admin.controller.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/signup", adminController.signup);
router.post("/login", adminController.login);
router.get("/", auth, adminController.getAllAdmins);
router.get("/:id", auth, adminController.getAdminById);
router.delete("/:id", auth, adminController.deleteAdminById);

export default router;
