import express from 'express';
import cors from 'cors';
import router from './routes/index.js';
import { errorHandler } from './middleware/errors.js';
import notFound from './middleware/not-found.js';

const allowedOrigins = [
  'http://localhost:5173',
  'https://hostel-fe-seven.vercel.app',
  // Add deployed frontend origins here, without a trailing slash.
  ...(process.env.CORS_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean),
];
export const isAllowedOrigin = origin => !origin || allowedOrigins.includes(origin);

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
  next();
});
app.use(cors({
  origin(origin, callback) {
    callback(null, isAllowedOrigin(origin));
  },
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Branch-Id'],
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use('/', router);
app.use(notFound);
app.use(errorHandler);

export default app;
                       
   
