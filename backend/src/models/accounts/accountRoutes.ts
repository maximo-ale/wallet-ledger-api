import express from 'express';
import { admin, auth } from '../../middlewares/authMiddleware.js';
import * as accountController from './accountController.js';
import { validate } from '../../middlewares/validateRequest.js';
import { accountIdSchema, userIdSchema } from './accountSchema.js';

const router = express.Router();

router.get('/me',
    auth,
    accountController.getMyAccount
);

router.get<{userId: string}>('/user/:userId',
    auth, admin,
    validate(userIdSchema, 'params'),
    accountController.getUserAccount
);

router.get<{accountId: string}>('/account/:accountId',
    auth, admin,
    validate(accountIdSchema, 'params'),
    accountController.getAccountById
);

export default router;