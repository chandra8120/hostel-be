import validateId from '../middleware/validate-id.js';
import express from 'express'
import studentsController from '../controllers/students.controller.js'
import auth from '../middleware/auth.js'

const router=express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/",auth,studentsController.createStudent)

router.get("/",auth,studentsController.getAllStudents)

router.get("/:id",auth,studentsController.getStudentById)

router.patch("/:id",auth,studentsController.updateStudent)

router.delete("/:id",auth,studentsController.deleteStudent)

export default router