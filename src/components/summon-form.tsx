"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { BookOpen, Loader2 } from "lucide-react";

export interface SummonFormProps {
  onSummon: (repoUrl: string) => void;
  loading: boolean;
  /** Chamado quando o usuário tenta invocar com URL vazia; o erro é exibido pelo pai (slot único, Req 7.9). */
  onEmpty?: () => void;
  /** Chamado quando o usuário edita o campo (permite ao pai limpar o erro de URL vazia). */
  onEdit?: () => void;
}

export const EXAMPLE_REPOS = [
  "facebook/react",
  "vercel/next.js",
  "microsoft/vscode",
] as const;

export function SummonForm({ onSummon, loading, onEmpty, onEdit }: SummonFormProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const trimmed = value.trim();
    if (trimmed === "") {
      onEmpty?.();
      inputRef.current?.focus();
      return;
    }
    onSummon(trimmed);
  }

  function handleExample(repo: string) {
    if (loading) return;
    const url = `https://github.com/${repo}`;
    setValue(url);
    onSummon(url);
  }

  return (
    <section
      aria-label="Summoning altar"
      className="mx-auto w-full max-w-2xl rounded-lg border-2 border-purple-700 bg-[#0a0a0f] p-6 shadow-[0_0_30px_rgba(126,34,206,0.35)]"
    >
      <h2 className="mb-4 flex items-center gap-2 font-serif text-xl text-purple-300">
        <BookOpen aria-hidden="true" className="h-5 w-5 text-emerald-400" />
        The Summoning Grimoire
      </h2>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <input
          ref={inputRef}
          type="text"
          value={value}
          maxLength={200}
          disabled={loading}
          onChange={(e) => {
            setValue(e.target.value);
            onEdit?.();
          }}
          placeholder="https://github.com/owner/repo"
          aria-label="GitHub repository URL"
          className="min-w-0 flex-1 rounded border border-emerald-700 bg-black/60 px-3 py-2 text-base text-gray-100 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded border border-purple-600 bg-purple-900/60 px-4 py-2 text-base font-semibold text-purple-100 hover:bg-purple-800/70 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Summon Monsters
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2" aria-label="Example repositories">
        {EXAMPLE_REPOS.map((repo) => (
          <button
            key={repo}
            type="button"
            disabled={loading}
            onClick={() => handleExample(repo)}
            className="rounded border border-emerald-700 px-3 py-1 text-sm text-emerald-300 hover:bg-emerald-900/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {repo}
          </button>
        ))}
      </div>

      {loading && (
        <p
          role="status"
          className="mt-4 flex items-center gap-2 text-base text-purple-300"
        >
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          Raising the dead... the ritual is underway.
        </p>
      )}
    </section>
  );
}

export default SummonForm;
