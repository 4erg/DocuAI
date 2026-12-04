/**
 * Errores controlados de la aplicación. El mensaje (`message`) es seguro para
 * mostrarse al usuario final (en español) y nunca contiene datos sensibles.
 */
export type ErrorCode =
  | "UNAUTHORIZED"
  | "RATE_LIMITED"
  | "BUSY"
  | "DAILY_LIMIT"
  | "DUPLICATE_REQUEST"
  | "NO_FILE"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_FORMAT"
  | "INVALID_FILE"
  | "CORRUPT_FILE"
  | "ENCRYPTED_FILE"
  | "LIMIT_EXCEEDED"
  | "EMPTY_DOCUMENT"
  | "SCANNED_DOCUMENT"
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH"
  | "AI_QUOTA"
  | "AI_RATE_LIMIT"
  | "AI_TIMEOUT"
  | "AI_UNAVAILABLE"
  | "AI_MODEL"
  | "AI_BAD_RESPONSE"
  | "AI_REFUSAL"
  | "INTERNAL";

const HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHORIZED: 401,
  RATE_LIMITED: 429,
  BUSY: 503,
  DAILY_LIMIT: 429,
  DUPLICATE_REQUEST: 409,
  NO_FILE: 400,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FORMAT: 415,
  INVALID_FILE: 400,
  CORRUPT_FILE: 422,
  ENCRYPTED_FILE: 422,
  LIMIT_EXCEEDED: 422,
  EMPTY_DOCUMENT: 422,
  SCANNED_DOCUMENT: 422,
  AI_NOT_CONFIGURED: 503,
  AI_AUTH: 502,
  AI_QUOTA: 502,
  AI_RATE_LIMIT: 503,
  AI_TIMEOUT: 504,
  AI_UNAVAILABLE: 503,
  AI_MODEL: 502,
  AI_BAD_RESPONSE: 502,
  AI_REFUSAL: 422,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = HTTP_STATUS[code];
  }
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  return new AppError(
    "INTERNAL",
    "Ocurrió un error inesperado al procesar el documento. Inténtalo nuevamente.",
  );
}
