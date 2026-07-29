import { Request, Response, NextFunction } from "express";
import { HttpError } from "../utils/httpError";
import { logger } from "../utils/logger";

function getErrorCode(status: number): string {
  switch (status) {
    case 400: return "BAD_REQUEST";
    case 401: return "UNAUTHORIZED";
    case 403: return "FORBIDDEN";
    case 404: return "NOT_FOUND";
    case 409: return "CONFLICT";
    case 429: return "TOO_MANY_REQUESTS";
    default: return "INTERNAL_ERROR";
  }
}

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) {
  let statusCode = 500;
  let errorMsg = "Internal Server Error";
  let code = "INTERNAL_ERROR";

  if (err instanceof HttpError) {
    statusCode = err.status;
    errorMsg = err.message;
    code = getErrorCode(statusCode);
  } else if (err instanceof Error) {
    // We log generic unexpected errors
    logger.error("INTERNAL_ERROR", { message: err.message, stack: err.stack });
    
    if (err.name === "UnauthorizedError" || err.message.includes("jwt")) {
      statusCode = 401;
      errorMsg = "Invalid or expired token";
      code = "UNAUTHORIZED";
    } 
  }

  res.status(statusCode).json({
    success: false,
    error: errorMsg,
    code
  });
}
