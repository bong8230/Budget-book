export const THEME_COOKIE = "theme";
export const DESIGN_COOKIE = "design";
export const designs = ["default", "wise", "nerdwallet", "revolut"] as const;
export type Design = (typeof designs)[number];

export const designLabels: Record<Design, string> = { default: "기본", wise: "Wise", nerdwallet: "NerdWallet", revolut: "Revolut" };

export function parseDesign(value: unknown): Design {
  return designs.find((design) => design === value) ?? "default";
}

export const themes = ["system", "light", "dark", "black", "pink", "navy"] as const;
export type Theme = (typeof themes)[number];

export const themeLabels: Record<Theme, string> = {
  system: "기기 설정",
  light: "라이트",
  dark: "다크",
  black: "완전 검정",
  pink: "핑크",
  navy: "네이비",
};

export const themeBackgrounds = {
  light: "#f6f5f1",
  dark: "#141412",
  black: "#000000",
  pink: "#fff0f5",
  navy: "#0c172c",
} satisfies Record<Exclude<Theme, "system">, string>;

export function isTheme(value: unknown): value is Theme {
  return themes.some((theme) => theme === value);
}

export function parseTheme(value: unknown): Theme {
  return isTheme(value) ? value : "system";
}
