export type ErrorCode =
  | "INVALID_URL"
  | "REPO_NOT_FOUND"
  | "GITHUB_RATE_LIMIT"
  | "GITHUB_UNAVAILABLE"
  | "NO_OPEN_ISSUES"
  | "GEMINI_INVALID_RESPONSE"
  | "GEMINI_UNAVAILABLE"
  | "SERVER_MISCONFIGURED";

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;

  constructor(code: ErrorCode, httpStatus: number, message?: string) {
    super(message ?? code);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
