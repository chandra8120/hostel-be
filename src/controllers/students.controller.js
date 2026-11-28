import Student from '../models/students.model.js';
import { asyncHandler } from '../middleware/errors.js';
import { assertRoomCapacity, syncRoomStatus } from '../services/room.service.js';
import pick from '../utils/pick.js';

const fields = ['name', 'address', 'adharCard', 'photo', 'phone', 'paidAmount', 'dueAmount', 'payType', 'totalAmount', 'dateOfJoining', 'vacateDate', 'roomId'];
const createStudent = asyncHandler(async (req, res) => {
  const body = pick(req.body, fields);
  if (!body.vacateDate) await assertRoomCapacity(body.roomId);
  const student = await Student.create({ ...body, adminId: req.user._id });
  await syncRoomStatus(student.roomId);
  res.status(201).json({ message: 'Student added successfully', data: student });
});
const getAllStudents = asyncHandler(async (req, res) => {
  res.json(await Student.find().populate('roomId', 'roomNo floor sharing'));
});
const getStudentById = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id).populate('roomId', 'roomNo floor sharing');
  if (!student) return res.status(404).json({ message: 'Student not found' });
  res.json(student);
});
const updateStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) return res.status(404).json({ message: 'Student not found' });
  const oldRoomId = student.roomId;
  student.set(pick(req.body, fields));
  await student.validate();
  if (!student.vacateDate) await assertRoomCapacity(student.roomId, student._id);
  await student.save();
  await syncRoomStatus(oldRoomId);
  if (String(oldRoomId) !== String(student.roomId)) await syncRoomStatus(student.roomId);
  res.json({ message: 'Student updated successfully', data: student });
});
const deleteStudent = asyncHandler(async (req, res) => {
  const student = await Student.findByIdAndDelete(req.params.id);
  if (!student) return res.status(404).json({ message: 'Student not found' });
  await syncRoomStatus(student.roomId);
  res.json({ message: 'Student deleted successfully' });
});
export default { createStudent, getAllStudents, getStudentById, updateStudent, deleteStudent };
