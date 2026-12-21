import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { BadRequestError } from '../src/utils/errors.js';

const originalEnvironment = process.env.ENVIRONMENT;
const password = 'fake-password-do-not-log';

beforeEach(() => {
    process.env.ENVIRONMENT = 'production';
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    jest.restoreAllMocks();
    if (originalEnvironment === undefined) delete process.env.ENVIRONMENT;
    else process.env.ENVIRONMENT = originalEnvironment;
});

it.each([
    `{"password":"${password}",}`,
    `{"password":"${password}"`,
    `"${password}"`,
])('returns 400 and logs only safe metadata for invalid JSON %s', async body => {
    const app = express().use(express.json()).use(errorHandler);
    const response = await request(app).post('/login').type('json').send(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: 'Invalid JSON' });
    expect(console.log).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith({ type: 'entity.parse.failed', status: 400 });
    expect(console.error).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
});

it.each([
    { error: new BadRequestError(password), status: 400, type: 'application.error' },
    { error: { code: '23505', detail: password }, status: 400, type: 'database.unique_violation' },
    { error: new Error(password), status: 500, type: 'internal.error' },
])('keeps safe logging for $type', async ({ error, status, type }) => {
    const app = express().get('/', () => { throw error; }).use(errorHandler);
    const response = await request(app).get('/');

    expect(response.status).toBe(status);
    expect(console.log).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith({ type, status });
    expect(console.error).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
});
