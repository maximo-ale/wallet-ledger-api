import express from 'express';

import { errorHandler } from './middlewares/errorHandler.js';
import cors from 'cors';

import userRoutes from './models/user/userRoutes.js';
import accountRoutes from './models/accounts/accountRoutes.js';
import transactionRoutes from './models/transactions/transactionRoutes.js';

const app = express();

const allowedHeaders: string[] = [
    'Authorization',
    'Content-Type',
    'Idempotency-key',
];

app.use(cors({
    origin: 'http://localhost:5173',
    allowedHeaders,
}))

app.use(express.json());

app.use('/api/user', userRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/transaction', transactionRoutes);

app.use(errorHandler);

export default app;