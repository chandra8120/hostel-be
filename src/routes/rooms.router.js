import validateId from '../middleware/validate-id.js';
import express from "express";
import roomsController from "../controllers/room.controller.js";
import auth from '../middleware/auth.js'

const router = express.Router();
router.param('id', validateId);
router.param('studentId', validateId);

router.post("/", auth,roomsController.createRoom);

router.get("/", roomsController.getAllRooms);

router.get("/:id", roomsController.getRoomById);

router.patch("/:id", auth, roomsController.updateRoom);

router.delete("/:id", auth, roomsController.deleteRoom);

router.get("/status/:status",roomsController.getRoomsByStatus)

export default router;
