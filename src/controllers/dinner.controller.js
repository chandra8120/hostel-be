import Model from '../models/dinner.model.js';
import createMenuController from './shared/menu.controller.js';

const controller = createMenuController(Model, 'Dinner', false);
export const createDinner = controller.create;
export const getDinner = controller.list;
export const updateDinner = controller.update;
export const deleteDinner = controller.remove;
export default { createDinner, getDinner, updateDinner, deleteDinner };
