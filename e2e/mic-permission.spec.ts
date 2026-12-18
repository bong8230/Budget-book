import { expect, test } from "@playwright/test";

// Permissions-Policy가 마이크를 막으면 사용자가 권한을 허용해도 음성 입력이 동작하지 않는다
test("앱 화면에서 마이크를 쓸 수 있고, 카메라와 위치는 막혀 있다", async ({ page }) => {
  await page.goto("/login");
  const allowed = await page.evaluate(() => {
    const policy = (document as unknown as { featurePolicy: { allowsFeature(name: string): boolean } }).featurePolicy;
    return {
      microphone: policy.allowsFeature("microphone"),
      camera: policy.allowsFeature("camera"),
      geolocation: policy.allowsFeature("geolocation"),
    };
  });
  expect(allowed).toEqual({ microphone: true, camera: false, geolocation: false });
});
