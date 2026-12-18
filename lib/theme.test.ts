import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { designs, isTheme, parseDesign, parseTheme, themeBackgrounds, themes } from "./theme";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function palette(selector: string) {
  const start = css.indexOf(selector + " {");
  if (start < 0) throw new Error(`CSS 선택자 누락: ${selector}`);
  const block = css.slice(start, css.indexOf("}", start));
  const colors = Object.fromEntries(
    Array.from(block.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi), ([, name, color]) => [name, color]),
  );
  return { colors, scheme: block.match(/color-scheme:\s*(light|dark);/)?.[1] };
}

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(front: string, back: string) {
  const a = luminance(front);
  const b = luminance(back);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe("화면 디자인", () => {
  it.each(designs)("디자인 %s의 쿠키 값과 버튼 대비를 확인한다", (design) => {
    expect(parseDesign(design)).toBe(design);
    const { colors } = palette(`[data-design="${design}"]`);
    if (design !== "default") {
      expect(contrast(colors["action-fill"], colors["action-ink"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([undefined, "dark", "other", "__proto__"])("알 수 없는 값 %s에는 기본 디자인을 적용한다", (value) => {
    expect(parseDesign(value)).toBe("default");
  });
});

describe("화면 테마 쿠키", () => {
  it.each(themes)("허용한 %s 값을 유지한다", (theme) => {
    expect(isTheme(theme)).toBe(true);
    expect(parseTheme(theme)).toBe(theme);
  });

  it.each([undefined, null, "", "DARK", "unknown", "__proto__"])("잘못된 값 %s는 기기 설정을 따른다", (value) => {
    expect(isTheme(value)).toBe(false);
    expect(parseTheme(value)).toBe("system");
  });
});

it("기기 설정은 명시한 라이트·다크 팔레트와 일치한다", () => {
  expect(css).toMatch(/:root,\s*:root\[data-theme="light"\]/);
  expect(css).toMatch(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme\]\)/);
  expect(palette(":root:not([data-theme])")).toEqual(palette(':root[data-theme="dark"]'));
});

for (const [theme, background] of Object.entries(themeBackgrounds)) {
  it(`${theme} 테마의 브라우저 색상과 대비 기준을 충족한다`, () => {
    const { colors, scheme } = palette(`:root[data-theme="${theme}"]`);
    expect(colors.bg).toBe(background);
    expect(scheme).toBe(["light", "pink"].includes(theme) ? "light" : "dark");

    function check(front: string, back: string, minimum: number) {
      const ratio = contrast(colors[front], colors[back]);
      expect(ratio, `${front} / ${back}`).toBeGreaterThanOrEqual(minimum);
    }

    for (const base of ["surface", "bg"]) {
      check("line", base, 1.4);
      check("ink", base, 4.5);
      check("muted", base, 4.5);
    }
    check("accent-ink", "accent", 4.5);
    for (const type of ["income", "expense"]) {
      check(type, "surface", 4.5);
      check(`chart-${type}`, "surface", 3);
    }
  });
}
