import validateId from '../middleware/validate-id.js';
import express from "express";
import multer from 'multer'
import auth from '../middleware/auth.js'

import phonepayController from "../controllers/phonepay.controller.js";


const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);


const storage=multer.memoryStorage()

const upload=multer({storage, limits: { fileSize: 2 * 1024 * 1024, files: 1 }, fileFilter(req, file, cb) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
    const error = new Error('Only PNG, JPEG, and WebP images are allowed');
    error.status = 400;
    return cb(error);
  }
  cb(null, true);
}}).single("image")

router.get('/admin', auth, phonepayController.getPhonepayByLoggedInAdmin);

router.post("/", auth,upload,phonepayController.createPhonepay);

router.get("/", phonepayController.getAllPhonepay);

router.get("/:id", phonepayController.getPhonepayById);

router.patch("/:id", auth, phonepayController.updatePhonepay);

router.delete("/:id", auth, phonepayController.deletePhonepay)



export default router
