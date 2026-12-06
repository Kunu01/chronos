export const sendSuccess = (res, data, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
    },
  });
};

export const sendError = (
  res,
  statusCode = 400,
  code = 'BAD_REQUEST',
  message = 'An error occurred',
  details = null
) => {
  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      details,
    },
  });
};

export const errorHandler = (err, _req, res, _next) => {
  console.error('[CHRONOS ERROR]', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return sendError(
      res,
      413,
      'FILE_TOO_LARGE',
      'File is too large. Maximum allowed size is 50MB.',
      null
    );
  }
  const statusCode = err.statusCode || 500;
  return sendError(
    res,
    statusCode,
    err.code || 'INTERNAL_SERVER_ERROR',
    err.message || 'Unexpected server error',
    null
  );
};

