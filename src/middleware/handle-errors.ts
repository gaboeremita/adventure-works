import type { ErrorRequestHandler } from 'express';
import {
    ConflictError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
} from '../errors.ts';

/**
 * Turns the errors services and handlers throw into responses. Anything else is
 * logged and answered with 500, without its details.
 */
export const handleErrors: ErrorRequestHandler = (
    error,
    _request,
    response,
    _next,
) => {
    if (error instanceof UnauthorizedError) {
        response
            .status(401)
            .set('WWW-Authenticate', 'Bearer')
            .json({ message: error.message });
        return;
    }

    if (error instanceof NotFoundError) {
        response.status(404).json({ message: error.message });
        return;
    }

    if (error instanceof ConflictError) {
        response.status(409).json({ message: error.message });
        return;
    }

    if (error instanceof ValidationError) {
        response
            .status(422)
            .json({ message: error.message, issues: error.issues });
        return;
    }

    console.error(error);
    response.status(500).json({ message: 'Something went wrong' });
};
