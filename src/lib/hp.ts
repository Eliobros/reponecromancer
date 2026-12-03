/** Largura percentual da HP_Bar: hp / 1000 * 100 limitado a [0, 100] (Req 5.6). */
export function hpToPercent(hp: number): number {
  if (typeof hp !== "number" || Number.isNaN(hp)) return 0;
  return Math.max(0, Math.min(100, (hp / 1000) * 100));
}
