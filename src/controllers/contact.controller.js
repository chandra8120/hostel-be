import Contact from '../models/contact.model.js'

//  Create a Contact Inquiry
const createContact = async (req, res, next) => {
    try {
        const { name, email, phone, message } = req.body;

        // Basic validation
        if (!name || !email || !phone || !message) {
            return res.status(400).json({ success: false, message: "All fields are required" });
        }

        const existingUser = await Contact.findOne({ email });

        if (existingUser) {
            return res.status(400).json({ success: false, message: "A contact with this email already exists" });
        }

        const contact = new Contact({ name, email, phone, message });
        await contact.save();

        res.status(201).json({ success: true, message: "contact submitted successfully", data: contact });
    } catch (error) {
        return next(error);
    }
};

//  Get All Inquiries
 const getAllContact = async (req, res, next) => {
    try {
        const inquiries = await Contact.find();
        res.status(200).json({ success: true, data: inquiries });
    } catch (error) {
        return next(error);
    }
};

//  Get Inquiry by ID
 const getContactById = async (req, res, next) => {
    try {
        const inquiry = await Contact.findById(req.params.id);
        if (!inquiry) {
            return res.status(404).json({ success: false, message: "Inquiry not found" });
        }
        res.status(200).json({ success: true, data: inquiry });
    } catch (error) {
        return next(error);
    }
};

//  Update Inquiry Status
 const updateContact = async (req, res, next) => {
    try {
        const updatedInquiry = await Contact.findByIdAndUpdate(
            req.params.id,
            { status: req.body.status },
            { new: true, runValidators: true }
        );
        if (!updatedInquiry) {
            return res.status(404).json({ success: false, message: "Inquiry not found" });
        }
        res.status(200).json({ success: true, message: "Inquiry status updated", data: updatedInquiry });
    } catch (error) {
        return next(error);
    }
};

//  Delete an Inquiry
 const deleteContact = async (req, res, next) => {
    try {
        const deletedInquiry = await Contact.findByIdAndDelete(req.params.id);
        if (!deletedInquiry) {
            return res.status(404).json({ success: false, message: "Inquiry not found" });
        }
        res.status(200).json({ success: true, message: "Inquiry deleted successfully" });
    } catch (error) {
        return next(error);
    }
};

export default {createContact,getAllContact,getContactById,deleteContact,updateContact}