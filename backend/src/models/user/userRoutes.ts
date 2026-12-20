import express from 'express';
import { Request } from 'express';

const router = express.Router();
import { deleteUser, findAllUsers, login, logout, refresh, register } from './userController.js';
import { loginSchema, registerSchema, userIdSchema } from './userSchemas.js';
import { validate } from '../../middlewares/validateRequest.js';
import { admin, auth } from '../../middlewares/authMiddleware.js';
import { rateLimit } from '../../middlewares/rateLimit.js';

router.post('/register',
    validate(registerSchema, 'body'),
    rateLimit({
        limit: 10,
        window: 60 * 5,
        getKey: (req: Request) => {
            const ip: string = req.ip ?? 'unknown-ip';
            const email: string = req.body.email;

            return `auth:register:${ip}:${email}`;
        }
    }),
    register
);

router.post('/login',
    validate(loginSchema, 'body'),
    rateLimit({
        limit: 15,
        window: 60 * 5,
        getKey: (req: Request) => {
            const ip: string = req.ip ?? 'unknown-ip';

            return `auth:login:${ip}`;
        }
    }),
    login
);

router.post('/refresh', refresh);
router.post('/logout', logout);

router.get('/all', auth, admin, findAllUsers);
router.delete<{userId: string}>('/:userId', auth, admin, validate(userIdSchema, 'params'), deleteUser);
    
export default router;
