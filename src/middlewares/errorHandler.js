/**
 * Global Express error handler middleware.
 * 
 * CRITICAL: This must be registered LAST, after all routes and other middleware.
 * It ensures that ALL errors — including unhandled exceptions in async route handlers —
 * always return a proper JSON response, never an HTML error page.
 * 
 * This eliminates the "Unexpected token '<'" errors in the frontend.
 */
export function errorHandler(err, req, res, next) {
    // Log the full error in development, a summary in production
    if (process.env.NODE_ENV !== 'production') {
        console.error('[ERROR]', err);
    } else {
        console.error('[ERROR]', err.message || 'Unknown error');
    }

    // Determine the status code
    const statusCode = err.statusCode || err.status || 500;

    // Build the response payload — never expose stack traces in production
    const response = {
        success: false,
        error: err.message || 'An unexpected server error occurred.',
        ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
    };

    res.status(statusCode).json(response);
}

/**
 * Catch-all handler for routes that don't match any defined route.
 * Returns a JSON 404 instead of Express's default HTML page.
 */
export function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        error: `Route not found: ${req.method} ${req.originalUrl}`,
    });
}
