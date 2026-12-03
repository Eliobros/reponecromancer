import { AppError } from "./errors";

const MAX_URL_LENGTH = 2048;
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const ALLOWED_HOSTS = new Set(["github.com", "www.github.com"]);

function invalidUrl(): AppError {
  return new AppError("INVALID_URL", 400);
}

export function parseRepoUrl(repoUrl: unknown): { owner: string; repo: string } {
  if (typeof repoUrl !== "string" || repoUrl.length === 0 || repoUrl.length > MAX_URL_LENGTH) {
    throw invalidUrl();
  }

  let url: URL;
  try {
    url = new URL(repoUrl);
  } catch {
    throw invalidUrl();
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw invalidUrl();
  }
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    throw invalidUrl();
  }

  const segments = url.pathname.split("/").filter((s) => s.length > 0);
  if (segments.length < 2) {
    throw invalidUrl();
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/, "");

  if (!NAME_PATTERN.test(owner) || !NAME_PATTERN.test(repo) || repo === "." || repo === "..") {
    throw invalidUrl();
  }

  return { owner, repo };
}
