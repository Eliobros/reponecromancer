import { AppError } from "./errors";
import type { Issue, RawIssue } from "./types";

const MAX_ISSUES = 5;
const MAX_PAGES = 3;
const PER_PAGE = 30;
const MAX_BODY_LENGTH = 2000;
const TIMEOUT_MS = 10_000;

function hasNextPage(linkHeader: string | null): boolean {
  if (!linkHeader) return false;
  return /<[^>]*>\s*;\s*rel\s*=\s*"?next"?/i.test(linkHeader);
}

function buildUrl(owner: string, repo: string, page: number): string {
  const params = new URLSearchParams({
    state: "open",
    sort: "created",
    direction: "desc",
    per_page: String(PER_PAGE),
  });
  if (page > 1) params.set("page", String(page));
  return `https://api.github.com/repos/${owner}/${repo}/issues?${params.toString()}`;
}

/**
 * Busca até 5 issues abertas (excluindo pull requests) de um repositório público.
 */
export async function fetchOpenIssues(
  owner: string,
  repo: string,
  deps: { fetchImpl?: typeof fetch } = {}
): Promise<Issue[]> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const issues: Issue[] = [];

  for (let page = 1; page <= MAX_PAGES && issues.length < MAX_ISSUES; page++) {
    let response: Response;
    try {
      response = await fetchImpl(buildUrl(owner, repo, page), {
        headers: { Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new AppError("GITHUB_UNAVAILABLE", 502);
    }

    if (response.status === 404) {
      throw new AppError("REPO_NOT_FOUND", 404);
    }
    if (
      (response.status === 403 || response.status === 429) &&
      response.headers.get("x-ratelimit-remaining") === "0"
    ) {
      throw new AppError("GITHUB_RATE_LIMIT", 429);
    }
    if (!response.ok) {
      throw new AppError("GITHUB_UNAVAILABLE", 502);
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new AppError("GITHUB_UNAVAILABLE", 502);
    }
    if (!Array.isArray(data)) {
      throw new AppError("GITHUB_UNAVAILABLE", 502);
    }

    for (const item of data as RawIssue[]) {
      if (issues.length >= MAX_ISSUES) break;
      if (!item || typeof item !== "object" || "pull_request" in item) continue;
      issues.push({
        title: item.title,
        body: (item.body ?? "").slice(0, MAX_BODY_LENGTH),
        url: item.html_url,
      });
    }

    if (!hasNextPage(response.headers.get("link"))) break;
  }

  return issues;
}
