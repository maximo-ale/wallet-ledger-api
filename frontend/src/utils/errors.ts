export class DefaultError {
    message: string;
    code: number;

    constructor(message: string, code: number){
        this.message = message;
        this.code = code;
    }
}

export class ApiValidationError extends DefaultError {
    constructor(message: string | 'Validation error'){
        super(message, 400);
    }
}