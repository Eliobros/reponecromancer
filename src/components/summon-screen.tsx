"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bestiary } from "@/components/bestiary";
import { SummonForm } from "@/components/summon-form";
import { ThemedError } from "@/components/themed-error";
import type { ThemedErrorCode } from "@/components/themed-error";
import { cancelAllNarration } from "@/hooks/use-narrator";
import type { Monster } from "@/lib/types";

type Status = "idle" | "loading" | "success" | "error";

const CLIENT_TIMEOUT_MS = 90_000;

export function SummonScreen() {
  const [status, setStatus] = useState<Status>("idle");
  const [monsters, setMonsters] = useState<Monster[]>([]);
  // Único slot de erro: garante no máximo 1 Themed_Error (Req 7.9).
  const [errorCode, setErrorCode] = useState<ThemedErrorCode | null>(null);
  const [lastRepoUrl, setLastRepoUrl] = useState("");
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);

  // Aborta requisição pendente ao desmontar.
  useEffect(() => {
    return () => {
      requestId.current += 1;
      controller.current?.abort();
    };
  }, []);

  const handleSummon = useCallback(async (rawUrl: string) => {
    const repoUrl = rawUrl.trim();
    if (repoUrl === "") return;

    // Remove o erro anterior antes de qualquer novo estado (Req 7.10) e cancela narração (Req 6.9).
    setErrorCode(null);
    cancelAllNarration();
    setLastRepoUrl(repoUrl);
    setStatus("loading");

    const id = ++requestId.current;
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    const timer = setTimeout(() => ac.abort(), CLIENT_TIMEOUT_MS);

    try {
      const res = await fetch("/api/summon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl }),
        signal: ac.signal,
      });
      let data: { monsters?: unknown; code?: unknown } | null = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (id !== requestId.current) return;

      const list = Array.isArray(data?.monsters) ? (data!.monsters as Monster[]) : null;

      if (res.ok && list && list.length > 0) {
        setMonsters(list); // substitui os cards (Req 5.8)
        setStatus("success");
        return;
      }

      // Falha ou NO_OPEN_ISSUES: limpa os monstros anteriores para não misturar resultados (Req 5.9).
      setMonsters([]);
      const code =
        res.ok && list && list.length === 0
          ? "NO_OPEN_ISSUES"
          : typeof data?.code === "string"
            ? data.code
            : "UNKNOWN_ERROR";
      setErrorCode(code as ThemedErrorCode);
      setStatus("error");
    } catch {
      if (id !== requestId.current) return;
      setMonsters([]);
      setErrorCode("NETWORK_ERROR");
      setStatus("error");
    } finally {
      clearTimeout(timer);
    }
  }, []);

  const handleRetry = useCallback(() => {
    void handleSummon(lastRepoUrl);
  }, [handleSummon, lastRepoUrl]);

  const handleBanishAll = useCallback(() => {
    requestId.current += 1;
    controller.current?.abort();
    cancelAllNarration();
    setMonsters([]);
    setErrorCode(null);
    setStatus("idle");
  }, []);

  const handleEmpty = useCallback(() => {
    cancelAllNarration();
    setMonsters([]);
    setErrorCode("EMPTY_URL");
  }, []);

  const handleEdit = useCallback(() => {
    setErrorCode((prev) => (prev === "EMPTY_URL" ? null : prev));
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="text-center">
        <h1 className="font-serif text-4xl font-bold tracking-wide text-purple-300 sm:text-5xl">
          RepoNecromancer
        </h1>
        <p className="mt-2 font-serif text-base text-gray-400">
          Raise the open issues of a repository as monsters from the crypt.
        </p>
      </header>

      <SummonForm
        onSummon={(url) => void handleSummon(url)}
        loading={status === "loading"}
        onEmpty={handleEmpty}
        onEdit={handleEdit}
      />

      {errorCode !== null && (
        <div className="mx-auto w-full max-w-2xl">
          <ThemedError code={errorCode} onRetry={handleRetry} />
        </div>
      )}

      <Bestiary monsters={monsters} onBanishAll={handleBanishAll} />
    </div>
  );
}

export default SummonScreen;
