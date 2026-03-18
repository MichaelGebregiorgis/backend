import { z } from "zod";

/**
 * Middleware factory for validating request parameters against a Zod schema
 * @param {z.ZodSchema} schema - The Zod schema to validate against
 * @param {'body' | 'query' | 'params'} source - The request property to validate
 */
export const validate = (schema, source = 'body') => {
    return (req, res, next) => {
        try {
            const parsedData = schema.parse(req[source]);

            // Replace the request data with the sanitized and parsed Zod data
            req[source] = parsedData;

            next();
        } catch (error) {
            if (error instanceof z.ZodError) {
                // Format Zod errors into a readable structure
                const formattedErrors = error.errors.map(err => ({
                    field: err.path.join('.'),
                    message: err.message
                }));

                return res.status(400).json({
                    success: false,
                    error: "Validation failed",
                    details: formattedErrors
                });
            }

            // Fallback for unexpected errors during validation
            next(error);
        }
    };
};

// Common schemas for reuse
export const schemas = {
    auth: {
        login: z.object({
            username: z.string().min(3).max(50).trim(),
            password: z.string().min(6).max(100),
        }),
        register: z.object({
            username: z.string().min(3).max(50).trim(),
            password: z.string().min(6).max(100),
        }),
        changePassword: z.object({
            currentPassword: z.string().min(6),
            newPassword: z.string().min(6).max(100),
            confirmPassword: z.string().min(6).max(100),
        }).refine((data) => data.newPassword === data.confirmPassword, {
            message: "Passwords don't match",
            path: ["confirmPassword"], // path of error
        }),
    }
};
