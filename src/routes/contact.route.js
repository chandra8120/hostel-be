import validateId from '../middleware/validate-id.js';
import express from 'express'
import contactController from '../controllers/contact.controller.js'
import auth from '../middleware/auth.js'

const router=express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/",contactController.createContact)

router.get("/",auth,contactController.getAllContact)

router.get("/:id",auth,contactController.getContactById)

router.patch("/:id",auth,contactController.updateContact)

router.delete("/:id",auth,contactController.deleteContact)

export default router