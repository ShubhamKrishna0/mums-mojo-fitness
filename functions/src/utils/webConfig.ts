export const appOrigin = process.env.APP_ORIGIN?.trim().replace(/\/+$/, '') || 'http://localhost:5175';

export const allowedCorsOrigins = [
  appOrigin,
  'http://localhost:5173',
  'http://localhost:5175',
  'http://localhost:3000',
  'http://localhost:4173',
];
