export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = error.status || (error.name === 'MulterError' ? (error.code === 'LIMIT_FILE_SIZE' ? 413 : 400) : undefined) || (error.code === 11000 ? 409 :
    ['ValidationError', 'CastError'].includes(error.name) ? 400 : 500);
  if (status >= 500) console.error(error);
  return res.status(status).json({ message: status >= 500 ? 'Internal server error' : error.message });
}

export function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
