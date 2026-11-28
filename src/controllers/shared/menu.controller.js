import { asyncHandler } from '../../middleware/errors.js';
import { days } from '../../models/shared/menu-schema.js';
import pick from '../../utils/pick.js';

// Keep legacy response formats while sharing persistence and validation.
export default function createMenuController(Model, label, breakfast = false) {
  const respond = (data) => breakfast ? data : { success: true, data };
  const notFound = breakfast ? 'Breakfast entry not found' : `${label} menu not found`;
  return {
    create: asyncHandler(async (req, res) => {
      const body = pick(req.body, days);
      if (days.some((day) => !body[day])) return res.status(400).json({ message: 'All days are required' });
      const data = await Model.create(body);
      res.status(201).json({ ...(!breakfast && { success: true }), message: `${label} menu added successfully`, data });
    }),
    list: asyncHandler(async (req, res) => res.json(respond(await Model.find()))),
    get: asyncHandler(async (req, res) => {
      const data = await Model.findById(req.params.id);
      if (!data) return res.status(404).json({ message: notFound });
      res.json(respond(data));
    }),
    update: asyncHandler(async (req, res) => {
      const data = await Model.findByIdAndUpdate(req.params.id, { $set: pick(req.body, days) }, { new: true, runValidators: true });
      if (!data) return res.status(404).json({ message: notFound });
      res.json({ ...(!breakfast && { success: true }), message: breakfast ? 'Breakfast updated successfully' : `${label} menu updated`, data });
    }),
    remove: asyncHandler(async (req, res) => {
      const data = await Model.findByIdAndDelete(req.params.id);
      if (!data) return res.status(404).json({ message: notFound });
      res.json({ ...(!breakfast && { success: true }), message: breakfast ? 'Breakfast deleted successfully' : `${label} menu deleted` });
    }),
  };
}
