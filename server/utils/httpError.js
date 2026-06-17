class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function notFound(message = "Resource not found.") {
  return new HttpError(404, message);
}

function badRequest(message = "Invalid request.", details) {
  return new HttpError(400, message, details);
}

function unauthorized(message = "Unauthorized.") {
  return new HttpError(401, message);
}

function forbidden(message = "Forbidden.") {
  return new HttpError(403, message);
}

module.exports = { HttpError, notFound, badRequest, unauthorized, forbidden };
