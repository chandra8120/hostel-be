import Admin from "../models/admin.model.js";
import jwt from 'jsonwebtoken'
import bcrypt from "bcryptjs";
  



const signup = async (req, res, next) => {  
    try {
        const { name, phone, password } = req.body;
        if (typeof name !== 'string' || !name.trim() || typeof phone !== 'string' || !phone.trim() || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
            return res.status(400).json({ message: 'Name, phone, and a password of 8 characters or more (maximum 72 bytes) are required' });
        }

        const existingAdmin = await Admin.findOne({ phone });
        if (existingAdmin) {
            return res.status(400).json({ message: "Phone number already registered" });
        }

        const hashedPassword = await bcrypt.hash(password, 10);


        const newAdmin = new Admin({ name, phone, password: hashedPassword });
        await newAdmin.save();


        res.status(201).json({ message: "Signup successful" });
    } catch (error) {
        return next(error);
    }
};

// Login
const login = async (req, res, next) => {
    try {
        const { phone, password } = req.body;
        if (typeof phone !== 'string' || typeof password !== 'string') return res.status(400).json({ message: 'Phone and password are required' });

        // Check if admin exists
        const admin = await Admin.findOne({ phone });
        if (!admin) {
            return res.status(400).json({ message: "Invalid phone number or password" });
        }

        // Compare password
        const isMatch = await bcrypt.compare(password, admin.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Invalid phone number or password" });
        }

        // Generate token
        const token = jwt.sign(
            { id: admin._id, phone: admin.phone }, // Payload
            process.env.JWT_SECRET, // Secret key
            { expiresIn: "7d" } // Token expiration
        );

        res.status(200).json({ message: "Login successful", token });
    } catch (error) {
        return next(error);
    }
};

// Get admin by ID
const getAdminById = async (req, res, next) => {
    try {
        const admin = await Admin.findById(req.params.id).select("-password"); // Exclude password from response
        if (!admin) {
            return res.status(404).json({ message: "Admin not found" });
        }
        res.status(200).json(admin);
    } catch (error) {
        return next(error);
    }
};

// Get all admins
const getAllAdmins = async (req, res, next) => {
    try {
        const admins = await Admin.find().select("-password"); // Exclude passwords
        res.status(200).json(admins);
    } catch (error) {
        return next(error);
    }
};

// Delete admin by ID
const deleteAdminById = async (req, res, next) => {
    try {
        const deletedAdmin = await Admin.findByIdAndDelete(req.params.id);
        if (!deletedAdmin) {
            return res.status(404).json({ message: "Admin not found" });
        }
        res.status(200).json({ message: "Admin deleted successfully" });
    } catch (error) {
        return next(error);
    }
};

export default { signup, login, getAdminById, getAllAdmins, deleteAdminById };
