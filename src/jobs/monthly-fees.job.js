import cron from 'node-cron';
import { generateMonthlyFees } from '../services/fee.service.js';

export async function runMonthlyFeeCheck() {
  try {
    const created = await generateMonthlyFees();
    console.log(`Monthly fees: created ${created} record(s)`);
  } catch (error) {
    console.error('Monthly fee generation failed:', error);
  }
}

export function scheduleMonthlyFees(timezone) {
  return cron.schedule('5 0 * * *', runMonthlyFeeCheck, {
    timezone,
    noOverlap: true,
  });
}
