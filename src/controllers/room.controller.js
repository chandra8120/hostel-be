import pick from '../utils/pick.js';
import Student from '../models/students.model.js';
import { syncRoomStatus } from '../services/room.service.js';
import Room from '../models/room.model.js'

// Create a new Room
const createRoom = async (req, res, next) => {
    try {
      const { roomNo, floor, beds, sharing, amount, status, facilities } = req.body;
  
      const existingRoom = await Room.findOne({ roomNo });
      if (existingRoom) {
        return res.status(400).json({ message: 'Room number already exists' });
      }
  
      const newRoom = new Room({
        adminId: req.user._id, 
        roomNo,
        floor,
        beds,
        sharing,
        amount,
        status,
        facilities,
      });
  
      await newRoom.save();
      res.status(201).json({ message: 'Room added successfully', data: newRoom });
    } catch (error) {
      return next(error);
    }
  };
  
//  Get all Rooms
 const getAllRooms = async (req, res, next) => {
    try {
        const rooms = await Room.find();
        if(!rooms.length){
          return res.status(404).json({message:"No data found !!"})
        }
        res.status(200).json(rooms);
    } catch (error) {
        return next(error);
    }
};

//  Get a Room by ID
 const getRoomById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const room = await Room.findById(id);

        if (!room) {
            return res.status(404).json({ message: "Room not found" });
        }

        res.status(200).json(room);
    } catch (error) {
        return next(error);
    }
};

//  Update a Room
 const updateRoom = async (req, res, next) => {
    try {
        const { id } = req.params;
        const body = pick(req.body, ['roomNo', 'floor', 'beds', 'sharing', 'amount', 'status', 'facilities']);
        if (body.beds !== undefined) {
            const activeCount = await Student.countDocuments({ roomId: id, vacateDate: null });
            if (Number(body.beds) < activeCount) return res.status(409).json({ message: 'Beds cannot be fewer than active students' });
        }
        let updatedRoom = await Room.findByIdAndUpdate(id, { $set: body }, { new: true, runValidators: true });

        if (!updatedRoom) {
            return res.status(404).json({ message: "Room not found" });
        }

        if (body.beds !== undefined) {
            await syncRoomStatus(id);
            updatedRoom = await Room.findById(id);
        }
        res.status(200).json({ message: "Room updated successfully", data: updatedRoom });
    } catch (error) {
        return next(error);
    }
};

//  Delete a Room
 const deleteRoom = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (await Student.exists({ roomId: id })) return res.status(409).json({ message: 'Room still has student records' });
        const deletedRoom = await Room.findByIdAndDelete(id);

        if (!deletedRoom) {
            return res.status(404).json({ message: "Room not found" });
        }

        res.status(200).json({ message: "Room deleted successfully" });
    } catch (error) {
        return next(error);
    }
};

const getRoomsByStatus = async (req, res, next) => {
    try {
      const { status } = req.params;
  
      if (!["available", "occupied"].includes(status)) {
        return res.status(400).json({ message: "Invalid status value" });
      }
  
      const rooms = await Room.find({ status });
      res.status(200).json(rooms);
    } catch (error) {
      console.error("Error fetching rooms by status:", error);
      return next(error);
    }
  };

export default {
    createRoom,
    getAllRooms,
    getRoomById,
    deleteRoom,
    updateRoom,
    getRoomsByStatus
}
