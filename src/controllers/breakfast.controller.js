import Model from '../models/breakfast.model.js';
import createMenuController from './shared/menu.controller.js';

const controller = createMenuController(Model, 'Breakfast', true);
export const createBreakfast = controller.create;
export const getAllBreakfasts = controller.list;
export const updateBreakfast = controller.update;
export const deleteBreakfast = controller.remove;
export const getBreakfastById = controller.get;
export default { createBreakfast, getAllBreakfasts, updateBreakfast, deleteBreakfast, getBreakfastById };
