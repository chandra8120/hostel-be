import Model from '../models/lunch.model.js';
import createMenuController from './shared/menu.controller.js';

const controller = createMenuController(Model, 'Lunch', false);
export const createLunch = controller.create;
export const getLunch = controller.list;
export const updateLunch = controller.update;
export const deleteLunch = controller.remove;
export default { createLunch, getLunch, updateLunch, deleteLunch };
