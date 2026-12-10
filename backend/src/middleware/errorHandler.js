export class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFound(req, res, next) {
  next(new AppError('The requested page or action could not be found.', 404));
}

const GENERIC_SERVER_MESSAGE = 'Something went wrong on our end. Please try again in a moment.';

// Translate known non-operational errors (Postgres, body parser, etc.)
// into messages a non-technical user can act on.
function toFriendlyError(err) {
  // Malformed JSON request body or oversized payload (express.json / body-parser)
  if (err.type === 'entity.parse.failed') {
    return { statusCode: 400, message: 'The submitted data could not be read. Please refresh the page and try again.' };
  }
  if (err.type === 'entity.too.large') {
    return { statusCode: 413, message: 'The submitted data is too large. Please reduce it and try again.' };
  }

  // PostgreSQL error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
  switch (err.code) {
    case '23505':
      return { statusCode: 409, message: 'This record already exists. Please use a different value.' };
    case '23503':
      return {
        statusCode: 409,
        message: 'This action cannot be completed because the record is linked to other data, or a selected item no longer exists.',
      };
    case '23502':
      return { statusCode: 400, message: 'Some required information is missing. Please fill in all required fields.' };
    case '23514':
      return { statusCode: 400, message: 'One or more values are not allowed (for example, stock cannot go below zero). Please check your entries.' };
    case '22P02':
    case '22007':
    case '22008':
      return { statusCode: 400, message: 'One or more values are in the wrong format. Please check your entries and try again.' };
    case '22003':
      return { statusCode: 400, message: 'A number you entered is too large. Please check your entries.' };
    case '22001':
      return { statusCode: 400, message: 'One of the text fields is too long. Please shorten it and try again.' };
    case '40001':
    case '40P01':
      return { statusCode: 409, message: 'Another update happened at the same time. Please try again.' };
    case '57014':
      return { statusCode: 503, message: 'The request took too long to process. Please try again.' };
    case '53300':
    case '08000':
    case '08003':
    case '08006':
    case 'ECONNREFUSED':
    case 'ECONNRESET':
    case 'ETIMEDOUT':
    case 'ENOTFOUND':
      return { statusCode: 503, message: 'The database is temporarily unavailable. Please try again in a moment.' };
    default:
      break;
  }

  return { statusCode: err.statusCode || err.status || 500, message: GENERIC_SERVER_MESSAGE };
}

export function errorHandler(err, req, res, _next) {
  let statusCode;
  let message;

  if (err.isOperational) {
    statusCode = err.statusCode || 500;
    message = err.message;
  } else {
    ({ statusCode, message } = toFriendlyError(err));
  }

  if (process.env.NODE_ENV !== 'production' || statusCode >= 500) {
    console.error(err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV !== 'production' && !err.isOperational ? { stack: err.stack } : {}),
  });
}
