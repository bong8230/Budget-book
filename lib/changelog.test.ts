import { expect, it } from "vitest";
import { releases } from "./changelog";

it("최근 버전이 맨 위이고 버전이 겹치지 않는다", () => {
  const order = releases.map((r) => r.version.split(".").reduce((n, part) => n * 1000 + Number(part), 0));
  expect(order).toEqual([...new Set(order)].sort((a, b) => b - a));
  const dates = releases.map((r) => r.date);
  expect(dates).toEqual(dates.toSorted().reverse());
  expect(releases.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.changes.length > 0)).toBe(true);
});

// GitHub에서 보는 CHANGELOG.md 는 앱의 버전 화면과 같은 내용이다. 버전을 추가하면 npx vitest run lib/changelog.test.ts -u 로 다시 만든다
it("CHANGELOG.md 가 최신이다", async () => {
  const sections = releases.map((r) => `## ${r.version} (${r.date})\n\n${r.changes.map((c) => `- ${c}`).join("\n")}\n`);
  const text = `# 업데이트 내역\n\n버전마다 앱에서 바뀐 내용입니다. 1.2.0 이전과 커밋별 설명은 [커밋 기록](docs/COMMITS.md)에 있습니다.\n\n${sections.join("\n")}`;
  await expect(text).toMatchFileSnapshot("../CHANGELOG.md");
});
