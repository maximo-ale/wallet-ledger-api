import express from 'express';

import { errorHandler } from './middlewares/errorHandler.js';
import cors from 'cors';

import userRoutes from './models/user/userRoutes.js';
import accountRoutes from './models/accounts/accountRoutes.js';
import transactionRoutes from './models/transactions/transactionRoutes.js';

const app = express();
const trustedOrigin = 'http://localhost:5173';

const allowedHeaders: string[] = [
    'Authorization',
    'Content-Type',
    'Idempotency-key',
];

// CORS alone does not prevent requests from changing cookie-authenticated state.
app.use((req, res, next) => {
    const origin = req.get('Origin');
    if ((origin !== undefined && origin !== trustedOrigin) ||
        (origin === undefined && req.get('Sec-Fetch-Site') === 'cross-site')) {
        return res.status(403).json({ message: 'Untrusted origin' });
    }
    next();
});

app.use(cors({
    origin: (origin, callback) => callback(null, origin === trustedOrigin),
    credentials: true,
    allowedHeaders,
}))

app.use(express.json());

app.use('/api/user', userRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/transaction', transactionRoutes);

app.use(errorHandler);

export default app;
