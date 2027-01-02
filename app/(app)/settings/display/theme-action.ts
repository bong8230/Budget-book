"use server";

import { cookies } from "next/headers";
import { DESIGN_COOKIE, isTheme, parseDesign, THEME_COOKIE, type Design, type Theme } from "@/lib/theme";
import { HOME_RECURRING_COOKIE } from "@/lib/home-view";
import { parseTimeInput, TIME_INPUT_COOKIE, type TimeInput } from "@/lib/time-input";

export async function saveTimeInput(value: TimeInput) {
  if (parseTimeInput(value) !== value) throw new Error("지원하지 않는 시간 입력 방식입니다.");
  await savePreference(TIME_INPUT_COOKIE, value);
}

export async function saveHomeRecurring(on: boolean) {
  await savePreference(HOME_RECURRING_COOKIE, on ? "on" : "off");
}

export async function saveTheme(theme: Theme) {
  if (!isTheme(theme)) throw new Error("지원하지 않는 화면 테마입니다.");

  await savePreference(THEME_COOKIE, theme);
}

export async function saveDesign(design: Design) {
  if (parseDesign(design) !== design) throw new Error("지원하지 않는 디자인입니다.");
  await savePreference(DESIGN_COOKIE, design);
}

async function savePreference(name: string, value: string) {
  const cookieStore = await cookies();
  cookieStore.set(name, value, {
    maxAge: 365 * 24 * 60 * 60,
    sameSite: "lax",
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
