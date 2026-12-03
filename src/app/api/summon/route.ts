import { AppError } from "@/lib/errors";
import { parseRepoUrl } from "@/lib/url-parser";
import { fetchOpenIssues } from "@/lib/github-client";
import { generateMonsters } from "@/lib/gemini-client";
import { validateMonster } from "@/lib/monster-validation";
import type { Issue, Monster } from "@/lib/types";


function errorResponse(code: string, status: number): Response {
  return Response.json({ code }, { status });
}

async function generateAndValidate(issues: Issue[]): Promise<Monster[]> {
  const input = issues.map((i) => ({ title: i.title, body: i.body }));
  const drafts = await generateMonsters(input);
  return drafts.map((draft, i) => validateMonster(draft, issues[i].url));
}

export async function POST(request: Request): Promise<Response> {
  // Etapa atual, usada apenas para classificar erros inesperados.
  let pastGitHub = false;
  try {
    let repoUrl: unknown;
    try {
      const body: unknown = await request.json();
      repoUrl =
        typeof body === "object" && body !== null
          ? (body as { repoUrl?: unknown }).repoUrl
          : undefined;
    } catch {
      throw new AppError("INVALID_URL", 400);
    }

    const { owner, repo } = parseRepoUrl(repoUrl);
    const issues = await fetchOpenIssues(owner, repo);
    pastGitHub = true;

    if (issues.length === 0) {
      return Response.json({ monsters: [], code: "NO_OPEN_ISSUES" }, { status: 200 });
    }

    let monsters: Monster[];
    try {
      monsters = await generateAndValidate(issues);
    } catch (error) {
      // Uma repetição completa da geração quando a validação dos drafts falha.
      if (error instanceof AppError && error.code === "GEMINI_INVALID_RESPONSE") {
        monsters = await generateAndValidate(issues);
      } else {
        throw error;
      }
    }

    return Response.json({ monsters }, { status: 200 });
  } catch (error) {
    if (error instanceof AppError) {
      return errorResponse(error.code, error.httpStatus);
    }
    console.error("Unexpected error in /api/summon:", error);
    return pastGitHub
      ? errorResponse("GEMINI_UNAVAILABLE", 502)
      : errorResponse("SERVER_MISCONFIGURED", 500);
  }
}
