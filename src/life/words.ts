import type { Period } from "./archive";
import type { LifePack } from "./pack";

/** Said at the end when the family wrote nothing of their own. */
const CLOSING = "所有的日子，合起来是一个人。";

/** "1944 – 2025", as far as it is known. */
export function lifeSpan({ birth, death }: Pick<LifePack, "birth" | "death">) {
  if (birth === null) return "";
  return death === undefined ? `生于 ${birth}` : `${birth} – ${death}`;
}

export const closingOf = ({ closing }: Pick<LifePack, "closing">) => closing ?? CLOSING;

/** "1984 年 9 月 5 日" from "1984-09-05". */
export function dayTaken(date: string | null | undefined) {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date ?? "") ?? [];
  return year ? `${year} 年 ${+month} 月 ${+day} 日` : "";
}

/** The nearest slice before (-1) or after (1) that holds photographs, or null. */
export function neighbour(periods: Pick<Period, "photos">[], from: number, step: number): number | null {
  for (let i = from + step; i >= 0 && i < periods.length; i += step) if (periods[i].photos.length) return i;
  return null;
}
