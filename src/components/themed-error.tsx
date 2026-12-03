import type { ErrorCode } from "@/lib/errors";

export type ThemedErrorCode = ErrorCode | "NETWORK_ERROR" | "EMPTY_URL" | "SPEECH_ERROR";

export interface ThemedErrorProps {
  code: ThemedErrorCode | null;
  onRetry?: () => void;
}

const GENERIC_MESSAGE =
  "The ritual has failed. Dark forces disrupted the summoning. Gather your courage and try again.";

// Mensagens estáticas: nunca derivadas de erros internos (Requirement 7.8).
export const ERROR_MESSAGES: Record<ThemedErrorCode, string> = {
  EMPTY_URL:
    "The circle is empty. Inscribe a GitHub repository URL before summoning.",
  SPEECH_ERROR:
    "The spirits fell silent mid-incantation. The narration failed. You may try again.",
  REPO_NOT_FOUND:
    "The crypt cannot be found. This repository does not exist, or it is sealed in private darkness.",
  GITHUB_RATE_LIMIT:
    "The GitHub spirits have grown weary. The API limit was reached. Return later and try again.",
  NO_OPEN_ISSUES:
    "Silence fills these halls. This repository has no open issues, and no monsters dwell here.",
  INVALID_URL:
    "The runes are malformed. Use the format https://github.com/owner/repo",
  GITHUB_UNAVAILABLE: GENERIC_MESSAGE,
  GEMINI_UNAVAILABLE: GENERIC_MESSAGE,
  GEMINI_INVALID_RESPONSE: GENERIC_MESSAGE,
  SERVER_MISCONFIGURED: GENERIC_MESSAGE,
  NETWORK_ERROR:
    "The connection to the underworld was severed. Check your network and try again.",
};

const NO_RETRY_CODES: ReadonlySet<string> = new Set([
  "EMPTY_URL",
  "SPEECH_ERROR",
  "REPO_NOT_FOUND",
  "GITHUB_RATE_LIMIT",
  "NO_OPEN_ISSUES",
  "INVALID_URL",
]);

export function getThemedMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)
    ? ERROR_MESSAGES[code as ThemedErrorCode]
    : GENERIC_MESSAGE;
}

export function shouldOfferRetry(code: string): boolean {
  return !NO_RETRY_CODES.has(code);
}

export function ThemedError({ code, onRetry }: ThemedErrorProps) {
  if (code === null) return null;

  return (
    <div
      role="alert"
      data-testid="themed-error"
      className="rounded-md border border-red-900 bg-black/60 p-4 text-red-300"
    >
      <p>{getThemedMessage(code)}</p>
      {shouldOfferRetry(code) && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded border border-red-700 px-3 py-1 text-red-200 hover:bg-red-900/40"
        >
          Try Again
        </button>
      )}
    </div>
  );
}

export default ThemedError;
