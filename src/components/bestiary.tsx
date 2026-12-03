"use client";

import { Skull, Swords } from "lucide-react";
import { MonsterCard } from "@/components/monster-card";
import type { Monster } from "@/lib/types";

export interface BestiaryProps {
  monsters: Monster[];
  onBanishAll?: () => void;
}

export function Bestiary({ monsters, onBanishAll }: BestiaryProps) {
  if (!monsters || monsters.length === 0) return null;

  const totalHp = monsters.reduce((sum, m) => sum + (Number.isFinite(m.hp) ? m.hp : 0), 0);

  return (
    <div className="flex w-full flex-col gap-6">
      <div
        data-testid="bestiary-stats"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-purple-500/40 bg-[#0a0a0f] px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-gray-300">
          <span className="flex items-center gap-2 font-serif">
            <Swords aria-hidden className="h-4 w-4 text-emerald-400" />
            Monsters summoned:{" "}
            <strong data-testid="monster-count" className="font-mono text-emerald-300">
              {monsters.length}
            </strong>
          </span>
          <span className="flex items-center gap-2 font-serif">
            <Skull aria-hidden className="h-4 w-4 text-purple-400" />
            Total HP:{" "}
            <strong data-testid="total-hp" className="font-mono text-purple-300">
              {totalHp.toLocaleString("en-US")}
            </strong>
          </span>
        </div>
        {onBanishAll && (
          <button
            type="button"
            onClick={onBanishAll}
            className="rounded-md border border-purple-500/60 px-4 py-2 font-serif text-sm text-purple-200 transition hover:bg-purple-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            Banish All
          </button>
        )}
      </div>

      <section
        aria-label="Bestiary"
        className="grid w-full grid-cols-1 gap-6 overflow-x-hidden md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0"
      >
        {monsters.map((monster, index) => (
          <MonsterCard key={`${monster.issueUrl}-${index}`} monster={monster} />
        ))}
      </section>
    </div>
  );
}