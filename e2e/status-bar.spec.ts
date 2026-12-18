import { expect, test } from "@playwright/test";

// iOS 26+ 홈 화면 앱은 맨 위에 불투명한 fixed 요소가 없으면 상태바 아래까지 블러를 씌운다.
// 실제 블러는 iOS에서만 보이므로, 여기서는 WebKit이 요구하는 조건만 확인한다.
for (const colorScheme of ["light", "dark"] as const) {
  test(`상단에 iOS 블러를 막는 불투명 띠가 있다 (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/privacy");

    for (const scrollY of [0, 200]) {
      await page.evaluate((y) => window.scrollTo(0, y), scrollY);
      if (scrollY > 0) expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      const top = await page.evaluate(() => {
        // pointer-events: none 인 요소는 elementFromPoint 에 안 잡히므로 직접 찾는다
        const x = window.innerWidth / 2;
        const el = [...document.querySelectorAll<HTMLElement>("body *")].find((e) => {
          const r = e.getBoundingClientRect();
          return getComputedStyle(e).position === "fixed" && r.top <= 4 && r.bottom > 4 && r.left <= x && r.right >= x;
        });
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          widthRatio: r.width / document.documentElement.clientWidth,
          height: r.height,
          color: s.backgroundColor,
          bodyColor: getComputedStyle(document.body).backgroundColor,
          backdrop: s.backdropFilter,
        };
      });
      expect(top).not.toBeNull();
      expect(top!.widthRatio).toBeGreaterThanOrEqual(0.9);
      expect(top!.height).toBeGreaterThan(10);
      expect(top!.color).toBe(top!.bodyColor);
      expect(top!.backdrop).toBe("none");
    }
  });
}

test("본문이 상단 띠에 가려지지 않는다", async ({ page }) => {
  await page.goto("/privacy");
  const back = await page.getByRole("link", { name: "‹ 설정" }).boundingBox();
  const fill = await page.locator(".status-bar-fill").boundingBox();
  expect(back!.y).toBeGreaterThanOrEqual(fill!.y + fill!.height);
});
