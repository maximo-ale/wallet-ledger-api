export class DefaultError extends Error {
    public errorNumber: number;
    public message: string;

    constructor(errorNumber: number, message: string){
        super();
        this.errorNumber = errorNumber;
        this.message = message;
    }
}

export class BadRequestError extends DefaultError {
    constructor(message: string | 'Bad request error'){
        super(400, message);
    }
}

export class NotFoundError extends DefaultError {
    constructor(message: string | 'Not found error'){
        super(404, message);
    }
}

export class NoTokenError extends DefaultError {
    constructor(message: string | 'No token'){
        super(401, message);
    }
}

export class NotAuthorizedError extends DefaultError {
    constructor(message: string | 'Not Authorized'){
        super(403, message);
    }
}

export class ConflictError extends DefaultError {
    constructor(message: string | 'Conflict error'){
        super(409, message);
    }
}

export class TooManyRequestsError extends DefaultError {
    constructor(message: string | 'Too many requests'){
        super(429, message);
    }
}