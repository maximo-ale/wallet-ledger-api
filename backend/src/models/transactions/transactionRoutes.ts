import express from 'express';
import * as transactionController from './transactionController.js';
import { admin, auth } from '../../middlewares/authMiddleware.js';
import { validate } from '../../middlewares/validateRequest.js';
import { accountIdSchema, transactionSchema } from './transactionSchema.js';
import { Request } from 'express';
import { rateLimit } from '../../middlewares/rateLimit.js';

const router = express.Router();

router.post('/deposit',
    auth,
    validate(transactionSchema, 'body'),
    rateLimit({
        limit: 10,
        window: 60,
        getKey: (req: Request) => {
            const ip: string = req.ip ?? 'unknown-ip';

            return `transaction:deposit:${ip}`;
        }
    }),
    transactionController.deposit
);

router.post('/transfer/:accountId',
    auth,
    validate(transactionSchema, 'body'), validate(accountIdSchema, 'params'),
    validate(transactionSchema, 'body'),
    rateLimit({
        limit: 10,
        window: 60 * 5,
        getKey: (req: Request) => {
            const ip: string = req.ip ?? 'unknown-ip';

            return `transaction:transfer:${ip}`;
        }
    }),
    transactionController.transfer
);

router.get('/myOutgoing',
    auth,
    transactionController.myOutgoingTransfers
);

router.get('/myIncoming',
    auth,
    transactionController.myIncomingTransfers
);

router.get<{accountId: string}>('/outgoing/:accountId',
    auth,
    admin, validate(accountIdSchema, 'params'),
    transactionController.getAccountOutgoingTransfers
);

router.get<{accountId: string}>('/incoming/:accountId',
    auth,
    admin,
    validate(accountIdSchema, 'params'),
    transactionController.getAccountIncomingTransfers
);



export default router;