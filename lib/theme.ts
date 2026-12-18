export const THEME_COOKIE = "theme";
export const DESIGN_COOKIE = "design";
export const designs = ["default", "wise", "nerdwallet", "revolut"] as const;
export type Design = (typeof designs)[number];

export function parseDesign(value: unknown): Design {
  return designs.find((design) => design === value) ?? "default";
}

export const themes = ["system", "light", "dark", "black", "pink", "navy"] as const;
export type Theme = (typeof themes)[number];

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
