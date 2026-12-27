export const TIME_INPUT_COOKIE = "time-input";
export const timeInputs = ["digits", "tap", "wheel"] as const;
export type TimeInput = (typeof timeInputs)[number];
export const timeInputLabels: Record<TimeInput, string> = {
  digits: "숫자로 치기",
  tap: "눌러서 고르기",
  wheel: "돌려서 고르기",
};

export function parseTimeInput(value: unknown): TimeInput {
  return timeInputs.find((mode) => mode === value) ?? "digits";
}

export function clockValue(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/** 한두 자리는 시, 세네 자리는 끝 두 자리가 분이다. */
export function parseTimeDigits(digits: string, pm: boolean): number | null {
  if (!/^\d{1,4}$/.test(digits)) return null;
  const hour = Number(digits.length > 2 ? digits.slice(0, -2) : digits);
  const minute = digits.length > 2 ? Number(digits.slice(-2)) : 0;
  if (hour > 23 || minute > 59) return null;
  const hour24 = hour > 12 || digits.startsWith("0") ? hour : hour % 12 + (pm ? 12 : 0);
  return hour24 * 60 + minute;
}
