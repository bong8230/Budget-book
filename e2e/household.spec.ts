import { devices, expect, test, type Page } from "@playwright/test";
import { admin, createTestUser, deleteTestUser, signIn, today, type TestUser } from "./helpers";

/**
 * 부부 두 명(alice, bob)과 남(carol)으로 실제 사용 흐름을 끝까지 검증한다.
 * 클라우드 Supabase 에 테스트 계정을 만들고 마지막에 모두 지운다.
 */
test.describe.configure({ mode: "serial" });

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let token = "";
const t = today();
const todayUrl = `/transactions?day=${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;
const md = `${String(t.m).padStart(2, "0")}/${String(t.d).padStart(2, "0")}`;

test.beforeAll(async () => {
  [alice, bob, carol] = await Promise.all([createTestUser("alice"), createTestUser("bob"), createTestUser("carol")]);
});

test.afterAll(async () => {
  await Promise.all([deleteTestUser(alice), deleteTestUser(bob), deleteTestUser(carol)]);
});

async function typeAmount(page: Page, digits: string) {
  for (const ch of digits) await page.getByRole("button", { name: ch, exact: true }).click();
}

async function typeTime(page: Page, time: string) {
  await page.getByRole("button", { name: /^시간 변경/ }).click();
  const sheet = page.getByRole("dialog", { name: "숫자로 치기" });
  for (const digit of time.replace(":", "")) {
    await sheet.getByRole("button", { name: digit, exact: true }).click();
  }
  await sheet.getByRole("button", { name: "확인", exact: true }).click();
  await expect(sheet).toBeHidden();
}

async function swipe(page: Page, x: number, y: number, dx: number, dy = 0) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x: x + dx * step / 8, y: y + dy * step / 8 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

async function createSwipeLedger(page: Page) {
  await page.goto("/onboarding");
  await page.getByRole("textbox").first().fill("스와이프 테스트");
  await page.getByRole("button", { name: "만들기" }).click();
  await page.waitForURL(url => url.pathname !== "/onboarding");
}

async function sendImport(page: Page, text: string) {
  const res = await page.request.post("/api/import", {
    headers: { Authorization: `Bearer ${token}` },
    data: { text, source: "sms" },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { status: string };
}

test("로그인 안 하면 로그인 화면으로 보낸다", async ({ page }) => {
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/login\?next=%2Ftransactions/);
  await expect(page.getByRole("button", { name: "로그인 링크 받기" })).toBeVisible();
});

test("가계부를 만들고 이름·예산·결제수단을 정한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("가계부 이름").fill("E2E 우리집");
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page).toHaveURL(/\/settings\?welcome=1/);

  await page.getByRole("link", { name: /^일반/ }).click();
  await page.getByRole("link", { name: /^계정/ }).click();
  await page.getByLabel("내 이름 (배우자에게 보이는 이름)").fill("앨리스");
  await page.getByRole("button", { name: "저장" }).first().click();

  await page.goto("/settings");
  await page.getByRole("link", { name: /^금액/ }).click();
  await page.getByRole("link", { name: /^월 예산/ }).click();
  await page.getByLabel("월 예산").fill("1000000");
  await page.locator("#budget-amount").press("Enter");
  await expect(page.getByText("저장했어요")).toBeVisible();

  await page.getByRole("link", { name: "뒤로" }).click();
  await expect(page.getByRole("link", { name: /월 예산/ })).toContainText("1,000,000원");
  await page.getByRole("link", { name: /결제수단/ }).click();
  await expect(page).toHaveURL(/\/settings\/payment-methods/);
  await page.getByLabel("이름").fill("신한카드");
  await page.getByLabel("알림 키워드").fill("신한, 1234");
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByText("신한카드", { exact: true })).toBeVisible();
});

test("직접 입력한 지출이 내역·홈·예산에 반영된다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/transactions/new");
  await typeAmount(page, "12300");
  await expect(page.getByText("12,300원")).toBeVisible();
  await page.getByRole("button", { name: "식비" }).click();
  await page.getByLabel("결제수단").selectOption({ label: "신한카드" });
  await page.getByLabel("지출내역").fill("점심");
  await page.getByRole("button", { name: "저장" }).click();

  await expect(page).toHaveURL(/\/transactions\?day=/);
  const row = page.getByRole("link", { name: /점심/ });
  await expect(row).toContainText("12,300원");
  await expect(row).toContainText("신한카드");

  await page.goto("/");
  await expect(page.getByText("이번 달 남은 예산")).toBeVisible();
  await expect(page.getByText("987,700원")).toBeVisible();
});

test("지출내역 칸을 누르면 예시 글자가 커서 옆에 남지 않는다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/transactions/new");
  const title = page.locator("#title");
  await title.click();
  await expect.poll(() => title.evaluate((el) => getComputedStyle(el, "::placeholder").color)).toMatch(/, 0\)$|transparent/);
});

test("입력 화면에서 저장 버튼이 스크롤 없이 보인다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  // 아이폰 17 홈 화면 앱, 주소창이 있는 브라우저, 아이폰 SE
  for (const viewport of [{ width: 402, height: 812 }, { width: 402, height: 680 }, { width: 375, height: 667 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/transactions/new");
    const save = page.getByRole("button", { name: "저장" });
    const nav = (await page.getByRole("navigation").last().boundingBox())!;
    for (const plan of ["일시불", "반복"]) {
      await page.getByRole("radio", { name: plan }).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      const box = (await save.boundingBox())!;
      expect(box.y).toBeGreaterThan(0);
      expect(box.y + box.height, `${viewport.height} ${plan}`).toBeLessThanOrEqual(nav.y);
    }
    if (viewport.height === 812) {
      await page.getByRole("radio", { name: "일시불" }).click();
      expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    }
  }
});

test("아이폰에서 끝까지 내리면 숫자판이 결제수단을 덮지 않는다", async ({ page, context, baseURL }) => {
  const user = await createTestUser("safearea");
  try {
    await signIn(context, user, baseURL!);
    await page.goto("/onboarding");
    await page.getByRole("textbox").first().fill("안전 영역");
    await page.getByRole("button", { name: "만들기" }).click();
    await page.waitForURL((url) => !url.pathname.includes("onboarding"));
    const { data: member } = await admin().from("ledger_members").select("ledger_id").eq("user_id", user.id).single();
    const ledger_id = member!.ledger_id;
    await admin().from("payment_methods").insert({ ledger_id, name: "지역화폐", kind: "cash" });
    // 카테고리가 많아 화면이 넘치는 경우
    await admin().from("categories").insert(["반려동물 용품", "경조사와 선물", "자동차 유지비", "아이 학원비"].map((name) => ({ ledger_id, name, type: "expense" })));
    const t = today();
    const { data: tx } = await admin()
      .from("transactions")
      .insert({ ledger_id, created_by: user.id, type: "expense", amount: 45200, title: "가스비", memo: "", occurred_on: `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}` })
      .select("id")
      .single();

    // 아이폰 16 프로 홈 화면 앱: 위 62px, 아래 34px 안전 영역
    await page.setViewportSize({ width: 402, height: 874 });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
    for (const path of [`/transactions/${tx!.id}`, "/transactions/new"]) {
      await page.goto(path);
      const method = page.getByLabel("결제수단");
      await expect(method).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const box = (await method.boundingBox())!;
      const pad = (await page.getByRole("button", { name: "1", exact: true }).boundingBox())!;
      expect(box.y + box.height, path).toBeLessThanOrEqual(pad.y);
    }
  } finally {
    await deleteTestUser(user);
  }
});

test("취소 알림으로 원래 지출을 지우고, 카드 결제일을 정하면 다음 카드값이 보인다", async ({ page, context, baseURL }) => {
  const user = await createTestUser("billing");
  try {
    await signIn(context, user, baseURL!);
    await page.goto("/onboarding");
    await page.getByRole("textbox").first().fill("카드값");
    await page.getByRole("button", { name: "만들기" }).click();
    await page.waitForURL((url) => !url.pathname.includes("onboarding"));
    const { data: member } = await admin().from("ledger_members").select("ledger_id").eq("user_id", user.id).single();
    const ledger_id = member!.ledger_id;

    await page.goto("/settings/payment-methods");
    await page.getByLabel("이름").fill("신한카드");
    await page.getByLabel("알림 키워드").fill("신한카드");
    await page.getByLabel("카드 결제일").selectOption({ label: "14일" });
    await expect(page.getByLabel("이용 기간 마지막 날")).toHaveValue("31");
    await page.getByRole("button", { name: "추가", exact: true }).click();
    await expect(page.getByText("14일 결제")).toBeVisible();

    const { data: card } = await admin().from("payment_methods").select("id").eq("ledger_id", ledger_id).eq("name", "신한카드").single();
    const day = todayUrl.split("day=")[1];
    const base = { ledger_id, created_by: user.id, type: "expense", occurred_on: day, payment_method_id: card!.id };
    const added = await admin().from("transactions").insert([
      { ...base, amount: 30000, title: "장보기", memo: "행복상점", merchant: "행복상점" },
      { ...base, amount: 4500, title: "커피", memo: "", merchant: null },
    ]);
    expect(added.error).toBeNull();
    await page.goto("/");
    const bills = page.locator("section", { has: page.getByRole("heading", { name: "카드 결제 예정" }) });
    await expect(bills.getByRole("listitem").filter({ hasText: "쓰는 중" })).toContainText("34,500원");
    // 누르면 그 결제일에 나갈 사용 내역이 보인다
    await bills.getByRole("listitem").filter({ hasText: "쓰는 중" }).getByRole("link").click();
    await expect(page.getByRole("heading", { name: "신한카드" })).toBeVisible();
    await expect(page.getByRole("region", { name: "카드 결제 금액" })).toContainText(/34,500원.*2건/);
    await expect(page.getByRole("link", { name: /커피/ })).toBeVisible();

    // 취소 알림 (서버가 저장한 모양 그대로)
    const item = { ledger_id, owner_id: user.id, source: "notification", occurred_on: day, payment_method_id: card!.id };
    const imported = await admin().from("imports").insert([
      { ...item, raw_text: "신한카드 승인취소 30,000원 행복상점", dedupe_hash: "c1", amount: 30000, merchant: "행복상점", type: null },
      { ...item, raw_text: "신한카드 승인 7,700원 가나상점", dedupe_hash: "c2", amount: 7700, merchant: "가나상점", type: "expense" },
      { ...item, raw_text: "신한카드 승인취소 7,700원 가나상점", dedupe_hash: "c3", amount: 7700, merchant: "가나상점", type: null },
    ]);
    expect(imported.error).toBeNull();
    await page.goto("/inbox");
    await page.getByRole("button", { name: "지출 지우기" }).click();
    await expect(page.getByText("원래 지출을 휴지통으로 옮겼어요")).toBeVisible();
    await page.getByRole("button", { name: "둘 다 무시" }).click();
    await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();

    await page.goto("/");
    await expect(bills.getByRole("listitem").filter({ hasText: "쓰는 중" })).toContainText("4,500원");
    await page.goto("/settings/trash");
    await expect(page.getByText("장보기")).toBeVisible();
  } finally {
    await deleteTestUser(user);
  }
});

test("고른 테마와 디자인이 다시 열어도 유지된다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/settings");
  await page.getByRole("link", { name: /^일반/ }).click();
  await page.getByRole("link", { name: /^화면 설정/ }).click();
  await page.getByRole("radio", { name: "네이비" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "navy");
  await page.getByRole("radio", { name: "Wise" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-design", "wise");

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "navy");
  await expect(page.locator("html")).toHaveAttribute("data-design", "wise");
});

test("달력 보기: 날짜별 합계와 그날 내역, 그날로 바로 입력", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/transactions");
  // 기본 보기가 달력이다
  const views = page.getByRole("navigation", { name: "보기 방식" });
  await expect(views.getByRole("link", { name: "달력" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText(/번째 주 지출 12300원, 이번 달 누적 12300원/)).toBeAttached();

  const iso = `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;
  const cell = page.getByRole("link", { name: new RegExp(`^${t.d}일, .*지출 12300원`) });
  await expect(cell).toHaveAttribute("aria-current", "date"); // 오늘 표시
  await expect(cell).toContainText("-1.2만");
  // 날짜를 누르면 그날 목록으로 넘어가고, 뒤로 가기(제스처·버튼)와 화살표로 달력에 돌아온다
  const calendar = page.getByRole("region", { name: "달력" });
  await expect(page.getByRole("link", { name: /점심/ })).toHaveCount(0);
  await cell.click();
  await expect(page.getByRole("link", { name: /점심/ })).toContainText("12,300원");
  await expect(calendar).toHaveCount(0);
  // 날짜 줄을 누르면 접히고, 다시 누르면 펼쳐진다
  const dayRow = page.locator(`#day-${iso} summary`);
  await dayRow.click();
  await expect(page.getByRole("link", { name: /점심/ })).toBeHidden();
  await dayRow.click();
  await expect(page.getByRole("link", { name: /점심/ })).toBeVisible();
  await page.goBack();
  await expect(calendar).toBeVisible();
  await cell.click();
  await page.getByRole("link", { name: "뒤로" }).click();
  await expect(calendar).toBeVisible();

  // 달을 넘겨도 고른 보기가 유지된다
  const prev = t.m === 1 ? `${t.y - 1}-12` : `${t.y}-${String(t.m - 1).padStart(2, "0")}`;
  await page.getByRole("link", { name: "이전 달" }).click();
  await expect(page).toHaveURL(new RegExp(`month=${prev}$`));
  await expect(page.getByRole("region", { name: "달력" })).toBeVisible();
  await views.getByRole("link", { name: "목록" }).click();
  await expect(page).toHaveURL(new RegExp(`month=${prev}&view=list`));
  await page.getByRole("link", { name: "다음 달" }).click();
  await expect(page).toHaveURL(new RegExp(`month=${iso.slice(0, 7)}&view=list`));
  // 목록은 날짜별로 접혀 있고 하루 지출 합계가 보인다
  await expect(page.locator(`#day-${iso} summary`)).toContainText("12,300원");
  await views.getByRole("link", { name: "달력" }).click();

  await cell.click();
  await page.getByRole("link", { name: "+ 이 날 추가" }).click();
  await expect(page).toHaveURL(new RegExp(`/transactions/new\\?date=${iso}`));
  await expect(page.locator("#occurredOn")).toHaveValue(iso);
});

test("달 시작일을 바꾸면 내역의 한 달이 그 날짜부터 시작한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/settings?group=money");
  await page.getByRole("link", { name: /^달 시작일/ }).click();
  await page.getByLabel("매달 시작하는 날").selectOption("25");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했어요")).toBeVisible();

  await page.goto("/transactions?month=2026-12");
  await expect(page.getByText("11월 25일 ~ 12월 24일")).toBeVisible();
  const calendar = page.getByRole("region", { name: "달력" });
  await expect(calendar.getByRole("link")).toHaveCount(30);
  await expect(calendar.getByRole("link").first()).toContainText("11/25");
  await expect(calendar.getByRole("link").last()).toContainText("24");
  // 날짜로 열면 그 날짜가 속한 달이 열린다
  await page.goto("/transactions?day=2026-12-25");
  await page.getByRole("link", { name: "뒤로" }).click();
  await expect(page.getByRole("heading", { name: "2027년 1월" })).toBeVisible();

  await page.goto("/settings/month-start");
  await page.getByLabel("매달 시작하는 날").selectOption("1");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했어요")).toBeVisible();
});

test("알림을 허용하지 않으면 이유를 보여 주고 다시 누를 수 있다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    Notification.requestPermission = async () => "default";
  });
  await page.goto("/settings/notifications");
  await expect(page.getByRole("button", { name: "알림 켜고 시험 알림 보내기" })).toBeVisible();
  const toggle = page.getByRole("switch", { name: "푸시 알림" });
  await toggle.click();
  await expect(page.getByText(/알림이 아직 허용되지 않았어요.*오류 PERM/)).toBeVisible();
  await expect(toggle).toBeEnabled();
  await expect(page.getByText(/상태: 이 기기는 등록 안 됨/)).toBeVisible();
});

test("삼성 인터넷이 알림 허용 요청에 답하지 않으면 크롬 설치를 안내한다", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    userAgent: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
  });
  await signIn(context, alice, baseURL!);
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    Notification.requestPermission = () => new Promise(() => {});
    PushManager.prototype.subscribe = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.goto("/settings/notifications");
  await page.getByRole("button", { name: "알림 켜고 시험 알림 보내기" }).click();
  await expect(page.getByText(/크롬에서 가계부를 열고.*PERM-HANG-default-SUB-NotAllowedError/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("switch", { name: "푸시 알림" })).toBeEnabled();
  await context.close();
});

test("기기 토큰을 만들고 잘못된 토큰은 거부한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/settings/import");
  await page.getByLabel("기기 이름").fill("E2E 폰");
  await page.getByRole("button", { name: "토큰 만들기" }).click();
  const bearer = await page.getByRole("button", { name: /^Bearer / }).textContent();
  token = /Bearer ([a-f0-9]{64})/.exec(bearer ?? "")?.[1] ?? "";
  expect(token).toHaveLength(64);

  const bad = await page.request.post("/api/import", {
    headers: { Authorization: `Bearer ${"0".repeat(64)}` },
    data: { text: "출금 1,000원", source: "sms" },
  });
  expect(bad.status()).toBe(401);
  expect((await sendImport(page, "광고) 이번 주 특가 안내")).status).toBe("skipped");

  // 안드로이드 Message487: 본문 형식이 정해져 있고, 시험은 저장하지 않는다
  const event = { schema_version: 1, event_id: "e2e-event-1", device_id: "d", device_code: "phone", occurred_at: new Date().toISOString(), message_type: "test", source: "life.andre.message487", source_name: "Message487", text: "Message487 connection test", channel_id: "test" };
  const test487 = await page.request.post("/api/import", { headers: { Authorization: `Bearer ${token}` }, data: event });
  expect(test487.ok()).toBe(true);
  expect(await test487.json()).toEqual({ status: "accepted", event_id: "e2e-event-1" });

  // 폰 종류별 설정 안내
  await page.getByRole("tab", { name: "안드로이드" }).click();
  await expect(page.getByText("앱 푸시 알림").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Message487" })).toBeVisible();
  await page.getByRole("tab", { name: "아이폰" }).click();
  await expect(page.getByRole("button", { name: /api\/import/ }).first()).toBeVisible();
});

test("가져온 알림: 결제수단 자동 인식 → 규칙 만들기 → 등록", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  expect((await sendImport(page, `[Web발신] 신한카드(1234) 승인 8,500원 ${md} 12:30 김밥천국`)).status).toBe("pending");
  // 같은 문자가 두 번 오면 중복으로 처리
  expect((await sendImport(page, `[Web발신] 신한카드(1234) 승인 8,500원 ${md} 12:30 김밥천국`)).status).toBe("duplicate");

  await page.goto("/inbox");
  const card = page.getByRole("listitem").filter({ hasText: "김밥천국" });
  await expect(card).toContainText("-8,500원");
  await expect(card).toContainText("신한카드");

  await card.getByRole("link", { name: /자동 분류 규칙 만들기/ }).click();
  await expect(page).toHaveURL(/\/settings\/rules\/new/);
  await expect(page.getByLabel("키워드")).toHaveValue("김밥천국");
  await page.getByLabel("카테고리").selectOption({ label: "식비" });
  await page.getByRole("button", { name: "규칙 만들기" }).click();
  await expect(page).toHaveURL(/\/inbox\?done=rule/);

  await page.getByRole("listitem").filter({ hasText: "김밥천국" }).getByRole("button", { name: "등록", exact: true }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();

  await page.goto(todayUrl);
  await expect(page.getByRole("link", { name: /김밥천국/ })).toContainText("8,500원");
  await expect(page.getByRole("link", { name: /김밥천국/ })).toContainText("12:30"); // 알림에 적힌 시간
});

test("규칙이 다음 알림에 자동 적용된다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await sendImport(page, `신한카드 승인 9,000원 ${md} 19:10 김밥천국 역삼점`);
  await page.goto("/inbox");
  const card = page.getByRole("listitem").filter({ hasText: "9,000원" });
  await expect(card).toContainText("식비");
  await expect(card).toContainText("규칙 적용");
  await card.getByRole("button", { name: "무시" }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
});

test("무시한 알림을 확인 대기로 복구해 등록한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const merchant = "E2E복구문구점";
  expect((await sendImport(page, `신한카드 승인 2,731원 ${md} 11:20 ${merchant}`)).status).toBe("pending");
  await page.goto("/inbox");
  const row = page.getByRole("listitem").filter({ hasText: merchant });
  await row.getByRole("button", { name: "무시", exact: true }).click();
  const summary = page.locator("summary").filter({ hasText: /^최근 무시한 알림 \d+개$/ });
  await expect(summary).toBeVisible();
  await expect(row).toHaveCount(0);
  await summary.click();
  await row.getByRole("button", { name: "복구", exact: true }).click();
  await expect(page.getByText("확인 대기로 되돌렸어요.", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "등록", exact: true }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();

  await page.goto(todayUrl);
  const entry = page.getByRole("link", { name: new RegExp(merchant) });
  await expect(entry).toContainText("2,731원");
  const href = await entry.getAttribute("href");
  expect(href).toMatch(/^\/transactions\/[\da-f-]{36}(?:\?|$)/);
  const id = href!.split("/")[2].split("?")[0];
  const db = admin();
  const imported = await db.from("imports").delete().eq("transaction_id", id).eq("owner_id", alice.id).select("id");
  expect(imported.data).toHaveLength(1);
  const removed = await db.from("transactions").delete().eq("id", id).eq("created_by", alice.id).select("id");
  expect(removed.data).toEqual([{ id }]);
});

test("앞으로도 무시를 고르면 같은 문장이나 같은 곳의 알림이 다시 들어오지 않는다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const bank = (n: number, what = "입금") => `행복저축은행\n홍길동님 ${what} ${n}원, 잔액 ${n}1,000원,결산이자.`;
  await sendImport(page, bank(356));
  await page.goto("/inbox");
  let card = page.getByRole("listitem").filter({ hasText: "356원" });
  await card.getByText("앞으로도 무시하기").click();
  await card.getByRole("button", { name: "숫자만 다르고 문장이 같은 알림만" }).click();
  await expect(page.getByText("앞으로 이런 알림은 확인 대기에 넣지 않아요.")).toBeVisible();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
  expect((await sendImport(page, bank(412))).status).toBe("skipped");
  expect((await sendImport(page, bank(500, "출금"))).status).toBe("pending");
  await page.goto("/inbox");
  card = page.getByRole("listitem").filter({ hasText: "500원" });
  await card.getByText("앞으로도 무시하기").click();
  await card.getByRole("button", { name: "‘행복저축은행’에서 온 알림 전부" }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
  expect((await sendImport(page, "행복저축은행\n다른 문장으로 출금 700원")).status).toBe("skipped");
  expect((await sendImport(page, "다른은행\n출금 700원")).status).toBe("pending");
  await page.goto("/settings/import");
  const blocked = page.getByRole("region", { name: "무시하기로 한 알림" }).getByRole("listitem");
  await expect(blocked).toHaveCount(2);
  await blocked.filter({ hasText: "‘행복저축은행’에서 온 알림 전부" }).getByRole("button", { name: "풀기" }).click();
  await expect(blocked).toHaveCount(1);
  expect((await sendImport(page, "행복저축은행\n다른 문장으로 출금 800원")).status).toBe("pending");
  await page.goto("/inbox");
  for (const won of ["700원", "800원"]) await page.getByRole("listitem").filter({ hasText: won }).getByRole("button", { name: "무시", exact: true }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
});

test("확인 대기에서 수정 후 등록할 때 시간을 바꿀 수 있다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await sendImport(page, `신한카드 승인 1원 ${md} 18:20 E2E시간가게`);
  await page.goto("/inbox");
  await page.goto("/");
  await page.getByRole("link", { name: "확인 대기 1건" }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  const card = page.getByRole("listitem").filter({ hasText: "E2E시간가게" });
  await expect(card).toContainText("18:20");
  await card.getByRole("link", { name: "수정 후 등록" }).click();
  await expect(page.locator("#occurredTime")).toHaveValue("18:20");
  await typeTime(page, "17:45");
  await page.getByRole("radio", { name: "이체" }).click(); // 뒤 테스트의 지출 합계를 바꾸지 않는다
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await expect(page).toHaveURL(/\/inbox(\?|$)/);
  await page.goto(todayUrl);
  await expect(page.getByRole("link", { name: /E2E시간가게/ })).toContainText("17:45");
});

test("이미 입력한 거래와 같은 알림은 합치기를 제안한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await sendImport(page, `신한카드 승인 12,300원 ${md} 12:05 한식당`);
  await page.goto("/inbox");
  const card = page.getByRole("listitem").filter({ hasText: "12,300원" });
  await expect(card.getByText("이미 입력한 내역과 같아 보여요")).toBeVisible();
  await card.getByRole("button", { name: /합치기/ }).click();
  await expect(page.getByText("기존 거래와 합쳤어요.")).toBeVisible();

  await page.goto(todayUrl);
  await expect(page.getByRole("link", { name: /12,300원/ })).toHaveCount(1);
});

test("토스 해외 결제 알림은 환율로 계산한 금액을 채워 등록한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const res = await page.request.post("/api/import", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      schema_version: 1, event_id: crypto.randomUUID(), message_type: "notification", occurred_at: new Date().toISOString(),
      source: "viva.republica.toss", source_name: "토스", title: "22 USD 결제", text: "토스뱅크 체크카드 | HAPPY* STORE SUB 잔액 0 USD",
    },
  });
  expect(res.status()).toBe(201);
  await page.goto("/inbox");
  const card = page.getByRole("listitem").filter({ hasText: "HAPPY* STORE SUB" });
  await expect(card).toContainText("22 USD");
  await expect(card).not.toContainText("날짜 미확인");
  await expect(card).toContainText("그날 환율로 약");
  await card.getByRole("link", { name: "수정 후 등록" }).click();
  await expect(page.getByText(/22 USD를 그날 환율로 바꾼 [\d,]+원/)).toBeVisible();
  await page.goto("/inbox");
  await card.getByRole("button", { name: "무시" }).click();
  await expect(card).toHaveCount(0);
});

test("카드대금은 이체로 분류돼 지출·예산에서 빠진다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await sendImport(page, `KB국민 출금 500,000원 ${md} 신한카드대금`);
  await page.goto("/inbox");
  const card = page.getByRole("listitem").filter({ hasText: "500,000원" });
  await expect(card).toContainText("이체");
  await card.getByRole("button", { name: "등록", exact: true }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();

  await page.goto("/");
  // 12,300 + 8,500 = 20,800 만 지출
  await expect(page.getByText("979,200원")).toBeVisible();
});

test("고정지출을 등록하면 홈에 '이번 달 나갈 돈'으로 보인다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/recurring");
  await page.getByLabel("이름").fill("넷플릭스");
  await page.getByLabel("금액").fill("17000");
  await page.getByLabel("시작일").fill(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-28`);
  await page.getByLabel("내역에 자동으로 등록").uncheck();
  const reloaded = page.waitForEvent("load"); // 저장하면 화면을 새로 연다
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await reloaded;
  await expect(page.getByRole("link", { name: "넷플릭스", exact: true })).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("이번 달 나갈 돈")).toBeVisible();
  await page.getByRole("link", { name: /넷플릭스/ }).click();
  await expect(page).toHaveURL(/\/transactions\/new\?recurring=/); // 아직 내역이 없으니 입력 화면이 열린다
  await page.goto("/settings/version");
  await expect(page.getByRole("heading", { level: 3 }).first()).toBeHidden(); // 이전 버전은 날짜별로 접혀 있다
  await page.locator("summary").first().click();
  await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
});

test("리포트가 차트와 표로 보인다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/reports");
  await expect(page.getByRole("img", { name: "최근 월별 수입과 지출 막대 차트" })).toBeVisible();
  await page.getByText("표로 보기").click();
  await expect(page.getByRole("table")).toContainText("20,800원");
  await expect(page.getByLabel("카테고리별 지출")).toContainText("식비");
  await page.getByRole("radio", { name: "결제수단" }).click();
  await expect(page.getByLabel("결제수단별 지출")).toContainText("신한카드");
  // 지난달로 넘겨 볼 수 있고, 다음 달로는 이번 달까지만 간다
  await expect(page.getByRole("link", { name: "다음 달" })).toHaveCount(0);
  await page.getByRole("link", { name: "이전 달" }).click();
  await expect(page).toHaveURL(/\/reports\?month=/);
  await expect(page.getByRole("link", { name: "다음 달" })).toBeVisible();
});

test("리포트와 달력에서 분류별 지출을 누르면 해당 월의 내역만 펼쳐진다", async ({ page, context, baseURL }) => {
  const user = await createTestUser("breakdown");
  try {
    await signIn(context, user, baseURL!);
    await page.goto("/onboarding");
    await page.getByRole("textbox").first().fill("지출 상세 테스트");
    await page.getByRole("button", { name: "만들기" }).click();
    await page.waitForURL(url => url.pathname !== "/onboarding");

    const db = admin();
    const { data: member } = await db.from("ledger_members").select("ledger_id").eq("user_id", user.id).single().throwOnError();
    const ledger_id = member!.ledger_id;
    const food = crypto.randomUUID(), travel = crypto.randomUUID(), card = crypto.randomUUID();
    await db.from("categories").insert([
      { id: food, ledger_id, type: "expense", name: "테스트 식사" },
      { id: travel, ledger_id, type: "expense", name: "테스트 이동" },
    ]).throwOnError();
    await db.from("payment_methods").insert({ id: card, ledger_id, name: "테스트카드", kind: "card" }).throwOnError();

    const { y, m } = today();
    const month = `${y}-${String(m).padStart(2, "0")}`;
    const lastDay = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
    const base = { ledger_id, created_by: user.id, type: "expense", occurred_on: `${month}-01`, category_id: food, payment_method_id: card };
    const entries = [
      { ...base, title: "아침 식사", amount: 1200 },
      { ...base, title: "점심 식사", amount: 3400, occurred_on: `${month}-02`, payment_method_id: null },
      { ...base, title: "버스 요금", amount: 700, category_id: travel },
      { ...base, title: "분류 전 구매", amount: 900, category_id: null, payment_method_id: null },
      { ...base, title: "이번 달 수입", amount: 6300, type: "income", category_id: null },
      { ...base, title: "지난달 식사", amount: 5200, occurred_on: lastDay },
    ].map(row => ({ ...row, id: crypto.randomUUID() }));
    await db.from("transactions").insert(entries).throwOnError();
    const { data: repeat } = await db.from("recurring_items")
      .insert({ ledger_id, name: "테스트 교통 정기권", type: "expense", amount: 700, day_of_month: 1, keyword: "버스 요금", frequency: "monthly", start_date: `${month}-01`, auto_create: false })
      .select("id").single().throwOnError();
    await db.from("recurring_items")
      .insert({ ledger_id, name: "테스트 도시락", type: "expense", amount: 3400, day_of_month: 2, keyword: "점심 식사", frequency: "monthly", start_date: `${month}-02`, max_count: 5, auto_create: false }).throwOnError();

    async function checkDetail(name: string, by: string, key: string, titles: string[], total: string, origin: "reports" | "transactions") {
      await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(page).toHaveURL(url => url.pathname === "/reports/detail" && url.searchParams.get("month") === month
        && url.searchParams.get("by") === by && url.searchParams.get("key") === key
        && url.searchParams.get("from") === (origin === "transactions" ? "transactions" : null));
      await expect(page.getByRole("heading", { name: new RegExp(name) })).toBeVisible();
      const summary = page.getByRole("region", { name: "지출 합계" });
      await expect(summary.getByText(`${titles.length}건`, { exact: true })).toBeVisible();
      await expect(summary.getByText(total, { exact: true })).toBeVisible();
      for (const entry of entries) {
        const row = page.locator(`a[href="/transactions/${entry.id}"]`);
        if (titles.includes(entry.title)) {
          await expect(row).toBeVisible();
          await expect(row).toContainText(entry.title);
        } else {
          await expect(row).toHaveCount(0);
        }
      }
      await page.getByRole("link", { name: "뒤로", exact: true }).click();
      await expect(page).toHaveURL(url => url.pathname === `/${origin}` && (url.searchParams.get("month") ?? month) === month);
    }

    await page.goto(`/reports?month=${month}`);
    await checkDetail("테스트 식사", "category", food, ["아침 식사"], "1,200원", "reports"); // 반복 결제인 점심 식사는 빠진다
    await checkDetail("미분류", "category", "", ["분류 전 구매"], "900원", "reports");
    await page.getByRole("radio", { name: "결제수단" }).click();
    await checkDetail("테스트카드", "payment", "테스트카드", ["아침 식사"], "1,200원", "reports");
    // 화살표로 돌아오면 고른 탭 그대로, 나눠 보기 자리로 온다
    const payments = page.getByRole("radio", { name: "결제수단" });
    await expect(payments).toBeChecked();
    await expect(page.getByRole("region", { name: "지출 나눠 보기" })).toBeInViewport();

    // 휴대폰의 뒤로 가기로 돌아와도 고른 탭이 그대로다
    await page.goto(`/reports?month=${month}`);
    await payments.click();
    for (const name of ["테스트카드", "결제수단 없음"]) {
      await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(page.getByRole("heading", { name })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/reports\?/);
      await expect(payments).toBeChecked();
    }

    // 반복 결제별로 나눠 보고, 달을 바꿔도 고른 탭이 유지된다
    const repeats = page.getByRole("radio", { name: "반복 결제" });
    await repeats.click();
    await expect(page.getByRole("heading", { name: "반복해서 나간 돈 4,100원" })).toBeVisible();
    // 카테고리로 묶고, 큰 카테고리가 위로 온다
    const groups = page.getByLabel("반복 결제별 지출").getByRole("button");
    await expect(groups).toHaveText([/^테스트 식사/, /./]);
    // 처음에는 접혀 있고, 누르면 항목과 회차가 보인다
    await expect(page.getByText("테스트 도시락")).toHaveCount(0);
    await groups.first().click();
    await expect(page.getByRole("list", { name: "테스트 식사 반복 결제" }).getByRole("link")).toHaveText([/테스트 도시락.*5회 중 1회차.*3,400원/]);
    await groups.nth(1).click();
    await page.getByRole("link", { name: /^테스트 도시락/ }).click();
    await expect(page.getByRole("heading", { name: "테스트 도시락" })).toBeVisible();
    await expect(page.getByText("5회 중 1회차")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("link", { name: /^테스트 도시락/ })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("report-recurring.png"), fullPage: true });
    await checkDetail("테스트 교통 정기권", "recurring", repeat!.id, ["버스 요금"], "700원", "reports");
    await expect(repeats).toBeChecked();
    await expect(page.getByRole("link", { name: /^테스트 교통 정기권/ })).toBeVisible();
    await expect(page.getByText("테스트 도시락")).toHaveCount(0);

    // 반복 결제와 그 외 지출로 양분해 보여 준다
    const split = page.getByRole("region", { name: "반복 결제와 일반 지출" });
    await expect(split.getByRole("link")).toHaveText([/반복 결제 66%4,100원/, /일반 지출 34%2,100원/]);
    await split.getByRole("link", { name: /일반 지출/ }).click();
    await expect(page.getByRole("heading", { name: "반복 결제를 뺀 지출 2,100원" })).toBeVisible();
    await page.getByRole("link", { name: "내역 모두 보기" }).click();
    await expect(page.getByRole("heading", { name: "일반 지출" })).toBeVisible();
    await expect(page.getByRole("region", { name: "지출 합계" }).getByText("2,100원", { exact: true })).toBeVisible();
    await page.goBack();
    await split.getByRole("link", { name: /반복 결제/ }).click();
    await expect(repeats).toBeChecked();
    await page.getByRole("link", { name: "이전 달" }).click();
    await expect(page).toHaveURL(url => url.searchParams.get("month") !== month && url.searchParams.get("by") === "recurring");
    await expect(page.getByText("이 달에 나간 반복 결제가 없어요")).toBeVisible();

    // 원형 그래프는 목록과 같은 비율을 보여 주고, 조각을 누르면 금액이 보인다
    await page.goto(`/reports?month=${month}`);
    await expect(page.getByRole("img", { name: /원형 그래프\. 테스트 식사 57%, 미분류 43%/ })).toBeVisible();
    await page.getByRole("img", { name: /원형 그래프/ }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("pie.png") });

    // 홈 지출은 처음에 반복 결제를 빼고 보여 주고, 포함하면 리포트와 같다. 고른 것은 다시 열어도 유지된다
    await page.goto("/");
    const home = page.getByRole("region", { name: "이번 달 요약" });
    await expect(home.getByRole("radio", { name: "반복 결제 빼고" })).toBeChecked();
    await expect(home.getByText("2,100원").first()).toBeVisible();
    await home.getByRole("radio", { name: "반복 결제 포함" }).click();
    await expect(home.getByText("6,200원").first()).toBeVisible();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "home-recurring")?.value).toBe("on");
    await page.reload();
    await expect(home.getByRole("radio", { name: "반복 결제 포함" })).toBeChecked();
    await page.screenshot({ path: test.info().outputPath("home.png") });

    // 미리 등록된 내역이 있으면 그 달까지 넘어가고, 지난달과 비교하지 않는다
    const nextDay = new Date(Date.UTC(y, m, 3)).toISOString().slice(0, 10);
    await page.goto(`/reports?month=${month}`);
    await expect(page.getByRole("link", { name: "다음 달" })).toHaveCount(0);
    await db.from("transactions").insert({ ...base, title: "버스 요금", amount: 700, category_id: travel, occurred_on: nextDay }).throwOnError();
    await page.goto(`/reports?month=${month}`);
    await page.getByRole("link", { name: "다음 달" }).click();
    const plan = page.getByRole("region", { name: "지출 요약" });
    await expect(plan.getByText(`${Number(nextDay.slice(5, 7))}월에 나갈 예정인 돈`)).toBeVisible();
    await expect(plan.getByText("700원", { exact: true }).first()).toBeVisible();
    await expect(plan.getByText(/썼어요|평균/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "다음 달" })).toHaveCount(0);
    await expect(repeats).toBeChecked(); // 반복 결제만 있는 달은 반복 결제부터 보인다
    await expect(page.getByRole("heading", { name: /반복해서 나갈 돈/ })).toBeVisible();
    await groups.first().click();
    await expect(page.getByRole("link", { name: /^테스트 교통 정기권/ })).toBeVisible();

    await page.goto(`/transactions?month=${month}`);
    await page.locator("summary").filter({ hasText: "카테고리별 지출" }).click();
    await checkDetail("테스트 식사", "category", food, ["아침 식사", "점심 식사"], "4,600원", "transactions");
  } finally {
    await deleteTestUser(user);
  }
});

test("배우자가 초대로 합류하면 거래는 보이고 남의 확인 대기함은 안 보인다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await sendImport(page, `신한카드 승인 3,300원 ${md} 편의점`); // alice 의 대기 내역
  await page.goto("/settings/members");
  await page.getByRole("button", { name: "배우자 초대 링크 만들기" }).click();
  const link = await page.locator("p", { hasText: "/join/" }).textContent();
  const path = new URL(link!.trim()).pathname;

  await context.clearCookies();
  await signIn(context, bob, baseURL!);
  await page.goto(path);
  await page.getByLabel("가계부에서 보일 내 이름").fill("밥");
  await page.getByRole("button", { name: "참여 요청" }).click();
  await expect(page).toHaveURL(/\/join\/waiting/);
  await expect(page.getByRole("heading", { name: "승인을 기다리고 있어요" })).toBeVisible();
  // 승인 전에는 가계부에 들어갈 수 없다
  await page.goto(todayUrl);
  await expect(page).toHaveURL(/\/join\/waiting/);

  // 만든 사람(앨리스)이 다른 브라우저에서 승인한다
  const owner = await context.browser()!.newContext({ ...devices["Pixel 7"], baseURL });
  const ownerPage = await owner.newPage();
  await signIn(owner, alice, baseURL!);
  await ownerPage.goto("/settings");
  const request = ownerPage.getByRole("list", { name: "참여 요청" }).getByRole("listitem").filter({ hasText: "밥" });
  await request.getByRole("button", { name: "승인" }).click();
  await expect(request).toHaveCount(0);
  await ownerPage.goto("/settings/members");
  await expect(ownerPage.getByText("밥").first()).toBeVisible();
  await owner.close();

  // 대기 화면이 스스로 가계부로 넘어간다
  await expect(page).toHaveURL(new RegExp(`${baseURL}/?$`), { timeout: 15_000 });

  await page.goto(todayUrl);
  await page.getByRole("link", { name: /점심/ }).click();
  await expect(page.getByText("앨리스 입력")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();

  // 앨리스가 부탁한 건만 밥에게 보이고, 돌려주면 다시 안 보인다
  const asker = await context.browser()!.newContext({ ...devices["Pixel 7"], baseURL });
  const askerPage = await asker.newPage();
  await signIn(asker, alice, baseURL!);
  const ask = async () => {
    await askerPage.goto("/inbox");
    await askerPage.getByRole("listitem").filter({ hasText: "3,300원" }).getByRole("button", { name: /에게 부탁$/ }).click();
    await expect(askerPage).toHaveURL(/done=shared/);
  };
  await ask();
  await page.goto("/inbox");
  const asked = page.getByRole("listitem").filter({ hasText: "3,300원" });
  await expect(asked).toContainText("부탁했어요");
  await expect(asked.getByRole("button", { name: "무시" })).toHaveCount(0);
  await asked.getByRole("button", { name: "돌려주기" }).click();
  await expect(page).toHaveURL(/done=returned/);
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
  await ask();
  await page.goto("/inbox");
  await asked.getByRole("button", { name: "등록", exact: true }).click();
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
  await askerPage.goto("/inbox");
  await expect(askerPage.getByText("3,300원")).toHaveCount(0);

  // 카드의 '알림 함께 보기'를 켜면 부탁하지 않아도 보이고, 끄면 다시 앨리스만 본다
  await askerPage.goto("/settings/payment-methods");
  const toggle = askerPage.getByRole("switch", { name: "신한카드 알림 함께 보기" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await askerPage.waitForLoadState("networkidle");
  await sendImport(askerPage, `신한카드 승인 6,600원 ${md} 행복상점`);
  await page.goto("/inbox");
  await expect(page.getByRole("listitem").filter({ hasText: "6,600원" })).toContainText("카드 알림");
  await askerPage.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await askerPage.waitForLoadState("networkidle");
  await page.goto("/inbox");
  await expect(page.getByText("확인할 내역이 없어요.")).toBeVisible();
  await askerPage.goto("/inbox");
  await askerPage.getByRole("listitem").filter({ hasText: "6,600원" }).getByRole("button", { name: "무시" }).click();
  await expect(askerPage.getByRole("listitem").filter({ hasText: "6,600원" })).toHaveCount(0);
  await asker.close();

  // 초대 링크는 한 번만 쓸 수 있다
  await context.clearCookies();
  await signIn(context, carol, baseURL!);
  await page.goto(path);
  await page.getByLabel("가계부에서 보일 내 이름").fill("캐롤");
  await page.getByRole("button", { name: "참여 요청" }).click();
  await expect(page.getByText("초대 링크가 만료됐거나 이미 사용됐어요")).toBeVisible();
});

test("메시지를 보내면 배우자에게 보이고 남에게는 안 보인다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/");
  await page.getByRole("link", { name: "메시지 보내기" }).click();
  await page.getByRole("button", { name: "가계부 확인해 주세요" }).click();
  await expect(page.getByLabel("메시지", { exact: true })).toHaveValue("가계부 확인해 주세요");
  await page.getByLabel("메시지", { exact: true }).fill("우유 사다 주세요");
  await page.getByRole("button", { name: "보내기", exact: true }).click();
  // 시험 계정은 알림을 켠 기기가 없다. 메시지는 남고 이유를 알려 준다
  await expect(page.getByRole("status")).toContainText("알림을 받을 수 있는 기기가 없어");
  await expect(page.getByLabel("메시지", { exact: true })).toHaveValue("");
  await expect(page.getByRole("listitem").filter({ hasText: "우유 사다 주세요" })).toContainText("나");

  await context.clearCookies();
  await signIn(context, bob, baseURL!);
  await page.goto("/message");
  const received = page.getByRole("listitem").filter({ hasText: "우유 사다 주세요" });
  await expect(received).toBeVisible();
  await expect(received).not.toContainText("나");
  // 종 모양에서 지난 알림을 다시 볼 수 있다
  await page.goto("/");
  await page.getByRole("link", { name: /^확인 대기/ }).click();
  await page.getByRole("link", { name: "받은 알림" }).click();
  await expect(page.getByRole("list", { name: "받은 알림" }).getByRole("link", { name: /우유 사다 주세요/ })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("notices.png") });

  await context.clearCookies();
  await signIn(context, carol, baseURL!);
  await page.goto("/message");
  await expect(page.getByText("우유 사다 주세요")).toHaveCount(0);
});

test("다른 가계부 사람은 데이터에 접근할 수 없다 (RLS)", async () => {
  const db = admin();
  const { data: ledger } = await db.from("ledger_members").select("ledger_id").eq("user_id", alice.id).single();
  const { createClient } = await import("@supabase/supabase-js");
  const asCarol = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  await asCarol.auth.signInWithPassword({ email: carol.email, password: carol.password });
  for (const table of ["transactions", "imports", "rules", "payment_methods", "recurring_items", "monthly_budgets", "device_tokens"]) {
    const { data } = await asCarol.from(table).select("*").eq("ledger_id", ledger!.ledger_id);
    expect(data ?? [], table).toHaveLength(0);
  }
  const { error } = await asCarol.from("transactions").insert({
    ledger_id: ledger!.ledger_id,
    type: "expense",
    amount: 1,
    occurred_on: "2026-11-01",
    created_by: carol.id,
  });
  expect(error).not.toBeNull();
});

test("댓글로 물어보면 배우자가 지출내역과 카테고리를 채우며 답한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const day = todayUrl.split("day=")[1];
  const { data: ledger } = await admin().from("ledger_members").select("ledger_id").eq("user_id", alice.id).single();
  const { data: tx, error } = await admin()
    .from("transactions")
    .insert({ ledger_id: ledger!.ledger_id, created_by: bob.id, type: "expense", amount: 8800, occurred_on: day, title: "E2E모름", memo: "" })
    .select("id")
    .single();
  expect(error).toBeNull();
  await page.goto(`/transactions/${tx!.id}`);
  await page.getByRole("link", { name: "댓글로 물어보기" }).click();
  await page.getByRole("button", { name: "이거 뭐 산 거예요?" }).click();
  await page.getByRole("button", { name: "댓글 남기기" }).click();
  await expect(page.getByRole("list", { name: "댓글 목록" })).toContainText("이거 뭐 산 거예요?");
  // 내가 물어본 내역에는 답하기 칸이 나오지 않는다
  await expect(page.getByLabel("무엇에 썼나요?")).toHaveCount(0);

  await context.clearCookies();
  await signIn(context, bob, baseURL!);
  await page.goto(`/transactions/${tx!.id}/comments`); // 알림을 누르면 열리는 주소
  // 답하는 동안 앨리스가 이름을 고쳐도, 밥이 한마디만 보내면 그대로 남는다
  await expect(page.getByLabel("무엇에 썼나요?")).toHaveValue("E2E모름");
  await admin().from("transactions").update({ title: "E2E고친이름" }).eq("id", tx!.id);
  await page.getByLabel("한마디").fill("잠깐만요");
  await page.getByRole("button", { name: "저장하고 답하기" }).click();
  await expect(page.getByRole("list", { name: "댓글 목록" })).toContainText("잠깐만요");
  await expect(page.getByRole("region", { name: "내역" })).toContainText("E2E고친이름");

  await context.clearCookies();
  await signIn(context, alice, baseURL!);
  await page.goto(`/transactions/${tx!.id}/comments`);
  await page.getByLabel("한마디").fill("알려 주세요");
  await page.getByRole("button", { name: "저장하고 답하기" }).click();
  await expect(page.getByRole("list", { name: "댓글 목록" })).toContainText("알려 주세요");
  await context.clearCookies();
  await signIn(context, bob, baseURL!);
  await page.goto(`/transactions/${tx!.id}/comments`);
  await page.getByLabel("무엇에 썼나요?").fill("E2E기저귀");
  await page.getByRole("button", { name: "생활", exact: true }).click();
  await page.getByRole("button", { name: "저장하고 답하기" }).click();
  await expect(page.getByRole("list", { name: "댓글 목록" })).toContainText("E2E기저귀, 생활");
  await expect(page.getByRole("region", { name: "내역" })).toContainText("E2E기저귀");
  await page.goto(todayUrl);
  const row = page.getByRole("link", { name: /E2E기저귀/ });
  await expect(row).toContainText("생활");
  await expect(row).toContainText("댓글 4");

  await context.clearCookies();
  await signIn(context, carol, baseURL!);
  await page.goto(`/transactions/${tx!.id}/comments`);
  await expect(page.getByText("E2E기저귀")).toHaveCount(0);
});

test("숫자판으로 계산하고, 빈 결제수단을 한꺼번에 채운다", async ({ page, context, baseURL }) => {
  const user = await createTestUser("fill");
  try {
    await signIn(context, user, baseURL!);
    await page.goto("/onboarding");
    await page.getByRole("textbox").first().fill("채우기");
    await page.getByRole("button", { name: "만들기" }).click();
    await page.waitForURL((url) => !url.pathname.includes("onboarding"));
    const { data: member } = await admin().from("ledger_members").select("ledger_id").eq("user_id", user.id).single();
    const { error } = await admin().from("payment_methods").insert({ ledger_id: member!.ledger_id, name: "채움카드", kind: "card" });
    expect(error).toBeNull();

    await page.goto("/transactions/new");
    // 계산 기호는 계산기를 켰을 때만 보이고, 끄면 계산한 금액이 남는다
    await expect(page.getByRole("button", { name: "더하기", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "계산기" }).click();
    for (const key of ["1", "2", "00", "더하기", "3", "00", "곱하기", "2"]) await page.getByRole("button", { name: key, exact: true }).click();
    await expect(page.getByLabel("계산식")).toContainText("1,200 + 300 × 2 =");
    await expect(page.locator("output")).toHaveText("1,800원");
    await page.getByRole("button", { name: "계산기" }).click();
    await expect(page.getByRole("button", { name: "더하기", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("계산식")).toHaveCount(0);
    await expect(page.locator("output")).toHaveText("1,800원");
    await page.getByLabel("지출내역").fill("계산한 것");
    await page.getByRole("button", { name: "저장" }).click();
    await expect(page.getByRole("link", { name: /계산한 것/ })).toContainText("1,800원");

    await page.goto("/settings/payment-methods");
    await page.getByRole("link", { name: /결제수단이 빈 지출 1건/ }).click();
    await page.getByRole("checkbox", { name: /월 전체/ }).check();
    await page.getByLabel("결제수단", { exact: true }).selectOption({ label: "채움카드" });
    await page.getByRole("button", { name: "1건 채우기" }).click();
    await expect(page.getByText("결제수단이 빈 지출이 없어요.")).toBeVisible();
    await page.goto(todayUrl);
    await expect(page.getByRole("link", { name: /계산한 것/ })).toContainText("채움카드");
  } finally {
    await deleteTestUser(user);
  }
});

test("내역에 시간을 정하면 목록에 보이고 늦은 시간이 위로 온다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  for (const [memo, time] of [["E2E아침", "07:05"], ["E2E밤", "23:58"]]) {
    await page.goto("/transactions/new");
    await expect(page.locator("#occurredTime")).toHaveValue(/^\d{2}:\d{2}$/); // 오늘이면 지금 시간이 들어 있다
    await page.getByRole("button", { name: "5", exact: true }).click();
    await page.getByLabel("지출내역").fill(memo);
    await typeTime(page, time);
    await page.getByRole("button", { name: "저장" }).click();
    await expect(page.getByRole("link", { name: new RegExp(memo) })).toContainText(time);
  }
  const names = await page.getByRole("link", { name: /E2E(아침|밤)/ }).allTextContents();
  expect(names.map((n) => n.slice(0, 5))).toEqual(["23:58", "07:05"]);

  // 시간을 바꾸거나 비울 수 있다. 다른 날짜를 고르면 지금 시간을 넣지 않는다
  await page.getByRole("link", { name: /E2E밤/ }).click();
  await expect(page.locator("#occurredTime")).toHaveValue("23:58");
  await page.getByRole("button", { name: "모름" }).click();
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("link", { name: /E2E밤/ })).not.toContainText(":");
  await page.goto("/transactions/new");
  await page.getByRole("button", { name: "어제" }).click();
  await expect(page.locator("#occurredTime")).toHaveValue("");
});

test("화면 설정에서 고른 시간 입력 방식을 쓰고 뒤로 가면 초안을 버린다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  for (const mode of ["눌러서 고르기", "돌려서 고르기"]) {
    await page.goto("/settings/display");
    const group = page.getByRole("radiogroup", { name: "시간 입력 방식" });
    await group.getByRole("radio", { name: mode }).check();
    await expect(group).toHaveAttribute("aria-busy", "false");
    await page.reload();
    await expect(group.getByRole("radio", { name: mode })).toBeChecked();
    await page.goto("/transactions/new");
    await expect(page.locator("#occurredTime")).toHaveValue(/^\d{2}:\d{2}$/);
    const before = await page.locator("#occurredTime").inputValue();
    await page.getByRole("button", { name: /^시간 변경/ }).click();
    const sheet = page.getByRole("dialog", { name: mode });
    if (mode === "눌러서 고르기") {
      await sheet.getByRole("button", { name: "1분 뒤로" }).click();
    } else {
      await sheet.getByRole("spinbutton", { name: "분" }).press("Home");
    }
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/transactions\/new$/);
    await expect(page.locator("#occurredTime")).toHaveValue(before);
  }
});

test("반복 결제 추천에서 아닌 항목을 빼고 다시 넣을 수 있다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const db = admin();
  const { data: member } = await db.from("ledger_members").select("ledger_id").eq("user_id", alice.id).single();
  const iso = `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;
  const last = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
  const rows = [iso, last].map((occurred_on) => ({ ledger_id: member!.ledger_id, created_by: alice.id, type: "expense", amount: 2, occurred_on, merchant: "E2E추천", memo: "E2E추천" }));
  const { data: added, error } = await db.from("transactions").insert(rows).select("id");
  expect(error).toBeNull();
  await page.goto("/recurring");
  const box = page.getByRole("region", { name: "반복 결제 추천" });
  await box.getByRole("button", { name: "E2E추천 반복 결제 아니에요" }).click();
  await expect(box.getByRole("button", { name: "E2E추천 반복 결제 아니에요" })).toHaveCount(0);
  await page.reload();
  await expect(box.getByRole("button", { name: "E2E추천 반복 결제 아니에요" })).toHaveCount(0);
  await box.getByText("추천에서 뺀 항목 1개").click();
  await box.getByRole("button", { name: /다시 추천/ }).click();
  await expect(box.getByRole("button", { name: "E2E추천 반복 결제 아니에요" })).toBeVisible();
  await db.from("transactions").delete().in("id", added!.map((row) => row.id));
});

test("낸 횟수나 남은 금액을 적으면 반복이 끝나는 날을 계산한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const db = admin();
  const find = async () => (await db.from("recurring_items").select("id,end_date,total_count").eq("name", "E2E상환").single().throwOnError()).data!;
  // 이번 달 1일까지 냈을 때 n번 뒤의 결제일
  const after = (n: number) => new Date(Date.UTC(t.y, t.m - 1 + n, 1)).toISOString().slice(0, 10);
  await page.goto("/recurring");
  await page.getByLabel("이름").fill("E2E상환");
  await page.getByLabel("금액", { exact: true }).fill("300000");
  await page.getByLabel("시작일").fill(after(0));
  await page.getByLabel("내역에 자동으로 등록").uncheck();
  await page.getByLabel("끝", { exact: true }).selectOption("paid");
  await page.getByLabel("총 횟수").fill("84");
  await page.getByLabel("낸 횟수").fill("17");
  await expect(page.getByRole("status")).toContainText(`67회, ${after(67).slice(0, 4)}년 ${Number(after(67).slice(5, 7))}월 1일에 끝나요`);
  await page.getByLabel("마지막으로 낸 결제일").selectOption(after(-1));
  await expect(page.getByRole("status")).toContainText(`${after(66).slice(0, 4)}년 ${Number(after(66).slice(5, 7))}월 1일`);
  await page.getByRole("status").scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("remaining.png") });
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await reloaded;
  // 지난달까지 17회를 냈으니 이번 달 1일이 18회차다
  await expect(page.getByRole("region", { name: "등록된 반복" }).getByText(/84회 중 18회차 · .*까지 66회 남음/)).toBeVisible();
  const saved = await find();
  expect(saved).toMatchObject({ end_date: after(66), total_count: 84 });

  // 그대로 다시 저장해도 끝나는 날이 바뀌지 않고, 남은 금액으로도 바꿀 수 있다
  await page.goto(`/recurring?edit=${saved.id}`);
  await expect(page.getByRole("heading", { name: "‘E2E상환’ 수정" })).toBeVisible();
  await expect(page.getByLabel("낸 횟수")).toHaveValue("18");
  await expect(page.locator("input[name=endDate]")).toHaveValue(after(66));
  await page.getByLabel("끝", { exact: true }).selectOption("balance");
  await page.getByLabel("남은 금액").fill("1000000");
  await expect(page.getByRole("status")).toContainText("앞으로 4회");
  await expect(page.getByRole("status")).toContainText("마지막 회차는 100,000원");
  await page.getByRole("button", { name: "수정 저장" }).click();
  await expect.poll(find).toMatchObject({ end_date: after(4), total_count: null });
  await db.from("recurring_items").delete().eq("id", saved.id);
});

test("반복에서 ‘쉬는 날이면 다음 평일로’를 켜면 토요일 결제가 평일로 옮겨진다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const now = Date.now() + 9 * 3600_000;
  const saturday = new Date(now + ((6 - new Date(now).getUTCDay() + 7) % 7 || 7) * 86400_000).toISOString().slice(0, 10);
  const paidOn = async () => {
    const { data } = await admin().from("transactions").select("occurred_on").eq("created_by", alice.id).eq("merchant", "E2E토요보험").order("occurred_on");
    return data!.map((row) => row.occurred_on as string);
  };
  await page.goto("/recurring");
  await page.getByLabel("이름").fill("E2E토요보험");
  await page.getByLabel("금액").fill("3");
  await page.getByLabel("시작일").fill(saturday);
  await page.getByLabel("미리 등록").selectOption("1");
  let saved = page.waitForEvent("load"); // 저장하면 화면을 새로 연다
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await saved;
  expect((await paidOn())[0]).toBe(saturday);
  await page.getByRole("link", { name: "E2E토요보험 수정" }).click();
  await expect(page.getByRole("heading", { name: "‘E2E토요보험’ 수정" })).toBeVisible(); // 목록 화면에도 같은 폼이 있다
  await page.getByLabel("쉬는 날이면 다음 평일로").check();
  saved = page.waitForEvent("load");
  await page.getByRole("button", { name: "수정 저장" }).click();
  await saved;
  await expect.poll(async () => (await paidOn())[0] > saturday).toBe(true);
  const moved = await paidOn();
  for (const day of moved) expect([0, 6]).not.toContain(new Date(`${day}T00:00:00Z`).getUTCDay());
  await expect(page.getByRole("region", { name: "등록된 반복" }).getByRole("listitem").filter({ hasText: "E2E토요보험" })).toContainText("쉬는 날이면 다음 평일");
  await admin().from("recurring_items").delete().eq("name", "E2E토요보험");
  expect(await paidOn()).toEqual([]);
});

test("CSV 내보내기는 엑셀 호환 형식이다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const res = await page.request.get("/api/export?format=csv");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const body = await res.body();
  expect(body.subarray(0, 3).toString("hex")).toBe("efbbbf"); // UTF-8 BOM
  expect(body.toString("utf8")).toContain("김밥천국");
});

test("내역을 수정하고 삭제할 수 있다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto(todayUrl);
  await page.getByRole("link", { name: /점심/ }).click();
  await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]+/);
  await page.getByLabel("지출내역").fill("점심 회식");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("link", { name: /점심 회식/ })).toBeVisible();

  await page.getByRole("link", { name: /점심 회식/ }).click();
  await page.getByRole("button", { name: "삭제" }).click();
  await expect(page.getByRole("link", { name: /점심 회식/ })).toHaveCount(0);
});

test("같은 결제가 문자와 앱 알림으로 오면 하나로 합친다", async ({ page }) => {
  const sms = await sendImport(page, "[Web발신] 삼성카드 승인 7,777원 일시불 E2E중복가게");
  expect(sms.status).toBe("pending");
  const res = await page.request.post("/api/import", {
    headers: { Authorization: `Bearer ${token}` },
    data: { text: "삼성카드\n7,777원 승인 일시불 E2E중복가게", source: "notification", app: "kr.co.samsungcard.mpocket" },
  });
  expect(res.status(), await res.text()).toBe(201);
  expect(((await res.json()) as { status: string }).status).toBe("duplicate");
});

test("할부는 매달 나눠 들어가고, 반복은 지난 회차와 앞으로 3개월 치가 등록된다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  // 30만 원 3개월 할부
  await page.goto("/transactions/new");
  await typeAmount(page, "300000");
  await page.getByRole("radiogroup", { name: "결제 방식" }).getByRole("radio", { name: "할부" }).click();
  await page.getByLabel("할부 개월").selectOption("3");
  await expect(page.getByText("매달 100,000원")).toBeVisible();
  await page.getByLabel("지출내역").fill("E2E냉장고");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/\/recurring/);
  const plan = page.getByRole("region", { name: "할부" }).getByRole("listitem").filter({ hasText: "E2E냉장고" });
  await expect(plan).toContainText("1/3회");
  await expect(plan).toContainText("200,000원");

  await page.goto(todayUrl);
  await expect(page.getByRole("link", { name: /E2E냉장고 \(1\/3\)/ })).toContainText("100,000원");

  // 목록에 없는 개월은 직접 적는다
  await page.goto("/transactions/new");
  await typeAmount(page, "700000");
  await page.getByRole("radio", { name: "할부" }).click();
  await page.getByLabel("할부 개월").selectOption("custom");
  await page.getByLabel("개월 수 직접 입력").fill("48");
  await expect(page.getByText("매달 14,583원 (첫 달 14,599원)")).toBeVisible();
  await page.getByLabel("지출내역").fill("E2E자동차");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/\/recurring/);
  const car = page.getByRole("region", { name: "할부" }).getByRole("listitem").filter({ hasText: "E2E자동차" });
  await expect(car).toContainText("1/48회");

  // 반복도 입력 화면에서 낸 횟수로 끝나는 날을 정한다
  await page.goto("/transactions/new");
  await typeAmount(page, "50000");
  await page.getByRole("radio", { name: "반복" }).click();
  await page.getByLabel("끝", { exact: true }).selectOption("paid");
  await page.getByLabel("총 횟수").fill("84");
  await page.getByLabel("낸 횟수").fill("17");
  await expect(page.getByText(/앞으로 67회/)).toBeVisible();
  await page.getByLabel("미리 등록").selectOption("0");
  await page.getByLabel("쉬는 날이면 다음 평일로").check();
  await page.getByLabel("지출내역").fill("E2E상환금");
  await page.screenshot({ path: test.info().outputPath("repeat-form.png"), fullPage: true });
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/\/recurring/);
  const { data: loan } = await admin().from("recurring_items").select("id,total_count,ahead_months,shift_holidays,end_date").eq("name", "E2E상환금").single().throwOnError();
  expect(loan).toMatchObject({ total_count: 84, ahead_months: 0, shift_holidays: true });
  expect(loan!.end_date).toBeTruthy();
  await admin().from("transactions").delete().eq("recurring_item_id", loan!.id).throwOnError();
  await admin().from("recurring_items").delete().eq("id", loan!.id).throwOnError();
  page.once("dialog", (d) => d.accept());
  await car.getByRole("button").click();
  await expect(car).toHaveCount(0);

  // 2주 전부터 매주 반복 → 지난 회차 3번(2주 전, 1주 전, 오늘)이 바로 등록된다
  const start = new Date(Date.now() + 9 * 3600_000 - 14 * 86400_000).toISOString().slice(0, 10);
  await page.goto("/transactions/new");
  await typeAmount(page, "4500");
  await page.getByRole("radiogroup", { name: "결제 방식" }).getByRole("radio", { name: "반복" }).click();
  await page.getByLabel("반복").selectOption("weekly");
  await page.getByLabel("시작일").fill(start);
  await page.getByLabel("지출내역").fill("E2E주간커피");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/\/recurring/);
  await expect(page.getByRole("link", { name: "E2E주간커피" }).first()).toBeVisible();
  const now = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const coffee = async () => {
    const csv = await (await page.request.get("/api/export?format=csv")).text();
    const dates = csv.split("\n").filter((line) => line.includes("E2E주간커피")).map((line) => line.match(/\d{4}-\d{2}-\d{2}/)![0]);
    return { past: dates.filter((day) => day <= now).length, future: dates.filter((day) => day > now).length };
  };
  const made = await coffee();
  expect(made.past).toBe(3);
  expect(made.future).toBeGreaterThanOrEqual(12); // 앞으로 3개월 치
  const nextWeek = new Date(Date.now() + 9 * 3600_000 + 7 * 86400_000).toISOString().slice(0, 10);
  await page.goto(`/transactions?day=${nextWeek}`);
  // 나갈 돈 안내가 있어도 좁은 화면에서 제목이 두 줄로 꺾이지 않는다
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: viewport.height });
  await expect(page.getByText(/아직 나가지 않은/)).toBeVisible();
  const heading = page.getByRole("heading", { level: 1 });
  expect((await heading.boundingBox())!.height).toBeLessThan(36);
  await page.screenshot({ path: test.info().outputPath("day-header.png") });
  await page.setViewportSize(viewport);
  await expect(page.getByRole("link", { name: /예정.*E2E주간커피/ }).first()).toBeVisible();

  // 시작일을 더 앞으로 고쳐도 지난 내역은 새로 생기지 않는다
  const earlier = new Date(Date.now() + 9 * 3600_000 - 24 * 86400_000).toISOString().slice(0, 10);
  await page.goto("/recurring");
  await page.getByRole("link", { name: "E2E주간커피 수정" }).click();
  await page.getByLabel("시작일").fill(earlier);
  const edited = page.waitForEvent("load"); // 저장하면 화면을 새로 연다
  await page.getByRole("button", { name: "수정 저장" }).click();
  await edited;
  expect((await coffee()).past).toBe(3);

  // 등록된 반복을 누르면 수정 화면이 열리고, 목록에서 바로 지울 수 있다
  await page.goto("/recurring");
  const repeat = page.getByRole("region", { name: "등록된 반복" }).getByRole("listitem").filter({ hasText: "E2E주간커피" });
  await repeat.getByRole("link", { name: "E2E주간커피 수정" }).click();
  await expect(page.getByRole("heading", { name: "‘E2E주간커피’ 수정" })).toBeVisible();
  await page.getByRole("link", { name: "뒤로" }).click();
  page.once("dialog", (d) => d.accept());
  await repeat.getByRole("button", { name: "삭제" }).click();
  await expect(repeat).toHaveCount(0);
  expect(await coffee()).toEqual({ past: 3, future: 0 }); // 앞으로 나갈 내역만 함께 지워진다

  // 이미 저장한 지출을 골라 반복으로 등록한다. 같은 내역이 또 생기지 않게 다음 결제일부터 시작한다
  await page.getByRole("link", { name: "지출 내역에서 고르기" }).click();
  await page.getByRole("searchbox", { name: "내역 검색" }).fill("김밥");
  await page.getByRole("button", { name: "검색" }).click();
  await page.getByRole("list", { name: "최근 3개월 지출" }).getByRole("link", { name: /김밥천국/ }).first().click();
  await expect(page.getByLabel("이름")).toHaveValue(/김밥천국/);
  await expect(page.getByLabel("금액")).toHaveValue(/^[\d,]+$/);
  expect(await page.getByLabel("시작일").inputValue() > start).toBe(true);
  await page.getByRole("button", { name: "추가", exact: true }).click();
  const lunch = page.getByRole("region", { name: "등록된 반복" }).getByRole("listitem").filter({ hasText: "김밥천국" });
  await expect(lunch).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await lunch.getByRole("button", { name: "삭제" }).click();
  await expect(lunch).toHaveCount(0);

  // 남은 할부 지우기
  await page.goto("/recurring");
  page.once("dialog", (d) => d.accept());
  await plan.getByRole("button", { name: "삭제" }).click();
  await expect(plan).toHaveCount(0);
});

test("달력·목록·리포트에서 본문을 가로로 밀어 달을 바꾼다", async ({ page, context, baseURL }) => {
  const user = await createTestUser("swipemonth");
  try {
    await signIn(context, user, baseURL!);
    await createSwipeLedger(page);
    const { y, m } = today();
    const month = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 7);
    const previous = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
    const width = page.viewportSize()!.width;
    for (const [path, list] of [["/transactions", false], ["/transactions", true], ["/reports", false]] as const) {
      const urlFor = (value: string) => `${path}?month=${value}${list ? "&view=list" : ""}`;
      const isMonth = (value: string) => (url: URL) => url.pathname === path && url.searchParams.get("month") === value
        && (url.searchParams.get("view") === "list") === list;
      await page.goto(urlFor(month));
      const summary = path === "/reports" ? page.getByRole("region", { name: "지출 요약" })
        : page.locator("main section").filter({ hasText: "수입" }).first();
      const swipeSummary = async (x: number, dx: number, dy = 0) => {
        await summary.scrollIntoViewIfNeeded();
        const box = (await summary.boundingBox())!;
        await swipe(page, x, box.y + Math.min(30, box.height / 2), dx, dy);
      };
      const unchanged = async () => {
        await expect(page.waitForURL(url => !isMonth(month)(url), { timeout: 600 })).rejects.toThrow(/Timeout/);
      };
      // 먼저 정상 이동을 확인한 뒤 같은 화면에서 무시해야 하는 제스처를 검사한다.
      await swipeSummary(width / 2, 110);
      await expect(page).toHaveURL(isMonth(previous));
      await swipeSummary(width / 2, -110);
      await expect(page).toHaveURL(isMonth(month));
      if (path === "/reports") {
        await swipeSummary(width / 2, -110);
        await unchanged();
      } else if (!list) {
        await swipeSummary(22, 100);
        await unchanged();
        await swipeSummary(width - 22, -100);
        await unchanged();
        await swipeSummary(width / 2, 59);
        await unchanged();
        await swipeSummary(width / 2, 75, 140);
        await unchanged();
        const box = (await summary.boundingBox())!;
        await page.mouse.move(width / 2, box.y + 25);
        await page.mouse.down();
        await page.mouse.move(width / 2 + 110, box.y + 25, { steps: 8 });
        await page.mouse.up();
        await unchanged();
      }
    }
  } finally {
    await deleteTestUser(user);
  }
});

test("내역 줄을 밀어 삭제를 열고 닫거나 휴지통으로 보낸다", async ({ page, context, baseURL }) => {
  const user = await createTestUser("swiperow");
  try {
    await signIn(context, user, baseURL!);
    await createSwipeLedger(page);
    const db = admin();
    const { data: member } = await db.from("ledger_members").select("ledger_id").eq("user_id", user.id).single().throwOnError();
    const { y, m, d } = today();
    const day = new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
    const base = { ledger_id: member!.ledger_id, created_by: user.id, type: "expense", occurred_on: day };
    await db.from("transactions").insert([
      { ...base, title: "행복 달빛상점", amount: 3500 }, { ...base, title: "가상 별빛상점", amount: 2100 },
    ]).throwOnError();
    const listUrl = `/transactions?month=${day.slice(0, 7)}&view=list`;
    await page.goto(listUrl);
    const link = page.getByRole("link", { name: /행복 달빛상점/ });
    const row = page.getByRole("listitem").filter({ has: link });
    const remove = row.getByRole("button", { name: "삭제", exact: true });
    const slide = async (dx: number) => {
      const wrapper = row.locator("[data-swipe-row]");
      await wrapper.scrollIntoViewIfNeeded();
      const box = (await wrapper.boundingBox())!;
      await swipe(page, box.x + box.width / 2, box.y + box.height / 2, dx);
      await expect(page).toHaveURL(listUrl);
    };
    await expect(link).toBeVisible();
    await expect(remove).toBeHidden();
    await slide(-110);
    await expect(remove).toBeVisible();
    await expect(page.getByRole("button", { name: "삭제", exact: true })).toHaveCount(1);
    await slide(110);
    await expect(remove).toBeHidden();
    await slide(-110);
    await expect(remove).toBeVisible();
    await link.tap();
    await expect(remove).toBeHidden();
    await expect(page).toHaveURL(listUrl);
    await slide(-110);
    await expect(remove).toBeVisible();
    await page.locator("main section").getByText("수입", { exact: true }).tap();
    await expect(remove).toBeHidden();
    await slide(-110);
    await remove.tap();
    await expect(link).toHaveCount(0);
    await expect(page.getByRole("link", { name: /가상 별빛상점/ })).toBeVisible();
    await expect(page).toHaveURL(listUrl);
    await page.goto("/settings/trash");
    const trashed = page.getByRole("listitem").filter({ hasText: "행복 달빛상점" });
    await expect(trashed.getByRole("button", { name: "복구" })).toBeVisible();
    await expect(page.getByText("가상 별빛상점")).toHaveCount(0);
  } finally {
    await deleteTestUser(user);
  }
});

test("삭제한 내역은 휴지통에서 복구하거나 완전히 지울 수 있다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/transactions/new");
  await typeAmount(page, "7700");
  await page.getByLabel("지출내역").fill("E2E휴지통");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/\/transactions\?day=/);
  const row = page.getByRole("link", { name: /E2E휴지통/ });
  const trashed = page.getByRole("listitem").filter({ hasText: "E2E휴지통" });
  const remove = async () => {
    await row.click();
    await page.getByRole("button", { name: "삭제" }).click();
    await expect(page).toHaveURL(/\/transactions\?day=/);
    await expect(row).toHaveCount(0);
  };

  // 다른 기기에서 열어 둔 화면에서도 새로고침 없이 사라진다
  const other = await context.newPage();
  await other.goto(todayUrl);
  await expect(other.getByRole("link", { name: /E2E휴지통/ })).toBeVisible();
  await other.waitForTimeout(6000); // 실시간 구독이 붙을 시간
  await remove();
  await expect(other.getByRole("link", { name: /E2E휴지통/ })).toHaveCount(0, { timeout: 15_000 });
  await other.close();

  await page.goto("/settings?group=ledger");
  await page.getByRole("link", { name: /^휴지통/ }).click();
  await expect(trashed).toContainText("30일 남음");
  await trashed.getByRole("button", { name: "복구" }).click();
  await expect(page.getByText("내역을 복구했어요.")).toBeVisible();
  await expect(trashed).toHaveCount(0);

  await page.goto(todayUrl);
  await expect(row).toContainText("7,700원");
  await remove();
  await page.goto("/settings/trash");
  page.once("dialog", (d) => d.accept());
  await trashed.getByRole("button", { name: "완전 삭제" }).click();
  await expect(page.getByText("내역을 완전히 삭제했어요.")).toBeVisible();
  await expect(trashed).toHaveCount(0);
});

test("지출내역을 쓰면 카테고리를 추천하고, 고르지 않으면 추천대로 저장한다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/transactions/new");
  await typeAmount(page, "3300");
  await page.getByLabel("지출내역").fill("E2E 꽃");
  await expect(page.getByRole("button", { name: "추천 경조사 선택" })).toBeVisible();
  await page.getByLabel("지출내역").fill("E2E 물티슈");
  const suggestion = page.getByRole("button", { name: "추천 생활 선택" });
  await expect(suggestion).toBeVisible();

  // 누르면 확정되고, 다시 끄면 추천도 사라진다
  const chip = page.getByRole("button", { name: "생활", exact: true });
  await suggestion.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(suggestion).toHaveCount(0);
  await chip.click();
  await expect(suggestion).toHaveCount(0);

  await page.getByLabel("지출내역").fill("E2E 물티슈 2팩");
  await expect(suggestion).toBeVisible();
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("link", { name: /E2E 물티슈 2팩/ })).toContainText("생활");
});

test("카테고리를 추가하고 이름을 바꾸고 지울 수 있다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/settings/categories");
  await page.getByLabel("이름").fill("E2E반려동물");
  await page.getByRole("button", { name: "추가" }).click();
  await expect(page.getByText("E2E반려동물")).toBeVisible();

  await page.getByLabel("이름").fill(" E2E반려동물 ");
  await page.getByRole("button", { name: "추가" }).click();
  await expect(page.getByText("같은 이름의 카테고리가 이미 있어요")).toBeVisible();

  await page.getByRole("link", { name: "E2E반려동물 수정" }).click();
  await expect(page).toHaveURL(/edit=/);
  await page.getByLabel("이름").fill("E2E반려견");
  await page.getByRole("button", { name: "수정 저장" }).click();
  await expect(page).not.toHaveURL(/edit=/);
  await expect(page.getByText("E2E반려견")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("listitem").filter({ hasText: "E2E반려견" }).getByRole("button", { name: "삭제" }).click();
  await expect(page.getByText("E2E반려견")).toHaveCount(0);

  await page.getByRole("link", { name: "수입" }).click();
  await expect(page).toHaveURL(/type=income/);
  await expect(page.getByRole("heading", { name: "수입 카테고리 추가" })).toBeVisible();
});

test("말이나 글로 쓴 문장이 바로 내역에 추가된다 (AI 없이)", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/");
  const box = page.getByRole("region", { name: "말로 추가" });
  await box.getByLabel("말로 내역 추가").fill("지금 E2E마트에서 3천원 결제했어. 추가해줘");
  await box.getByRole("button", { name: "추가", exact: true }).click();
  await expect(box.getByRole("status")).toContainText("3,000원");
  await expect(box.getByRole("status")).toContainText("추가했어요");
  await page.goto(todayUrl);
  await expect(page.getByText("E2E마트").first()).toBeVisible();

  await box.page().goto("/");
  await box.getByLabel("말로 내역 추가").fill("마트 다녀왔어");
  await box.getByRole("button", { name: "추가", exact: true }).click();
  await expect(box.getByRole("status")).toContainText("금액을 알아듣지 못했어요");

  // 시리 단축어가 부르는 주소
  const ok = await page.request.post("/api/voice", { headers: { Authorization: `Bearer ${token}` }, data: { text: "어제 E2E편의점에서 4500원 썼어" } });
  expect(ok.ok(), await ok.text()).toBe(true);
  expect(((await ok.json()) as { message: string }).message).toContain("4,500원");
  const bad = await page.request.post("/api/voice", { headers: { Authorization: `Bearer ${token}` }, data: { text: "편의점" } });
  expect(bad.status()).toBe(422);
  const anon = await page.request.post("/api/voice", { headers: { Authorization: "Bearer wrong" }, data: { text: "마트 3천원" } });
  expect(anon.status()).toBe(401);
});

test("카테고리를 고치면 규칙을 제안하고, 다음부터 그 가게는 자동 분류된다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  await page.goto("/");
  const box = page.getByRole("region", { name: "말로 추가" });
  await box.getByLabel("말로 내역 추가").fill("E2E동네상점에서 7천원 결제했어");
  await box.getByRole("button", { name: "추가", exact: true }).click();
  await expect(box.getByRole("status")).toContainText("미분류");

  await box.getByRole("status").getByRole("link", { name: "수정" }).click();
  await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]+/);
  await page.getByRole("button", { name: "생활", exact: true }).click();
  await page.getByRole("button", { name: "저장" }).click();
  const card = page.getByRole("region", { name: "분류 규칙 제안" });
  await expect(card).toContainText("E2E동네상점");
  await expect(card).toBeInViewport({ ratio: 1 }); // 목록이 그날로 스크롤돼도 가려지지 않는다
  await card.getByRole("button", { name: "규칙 만들기" }).click();
  await expect(card).toHaveCount(0);
  await expect(page).not.toHaveURL(/suggest=/);

  await page.goto("/");
  await box.getByLabel("말로 내역 추가").fill("E2E동네상점에서 8천원 결제했어");
  await box.getByRole("button", { name: "추가", exact: true }).click();
  await expect(box.getByRole("status")).toContainText("생활");
});

test("지출내역과 메모를 나눠 적고, 다음에 자동으로 채우고, 어느 쪽으로도 찾는다", async ({ page, context, baseURL }) => {
  await signIn(context, alice, baseURL!);
  const save = async (amount: string) => {
    await typeAmount(page, amount);
    await page.getByRole("button", { name: "저장" }).click();
    await expect(page).toHaveURL(/\/transactions\?/);
  };
  await page.goto("/transactions/new");
  await page.getByLabel("지출내역").fill("E2E가스비");
  await page.getByLabel("메모").fill("E2E코원");
  await save("31000");
  await expect(page.getByRole("link", { name: /E2E가스비/ })).toContainText("E2E코원");

  // 같은 지출내역을 쓰면 늘 적던 메모가 채워지고, 지우면 다시 비워진다
  await page.goto("/transactions/new");
  await page.getByLabel("지출내역").fill("E2E가스비");
  await expect(page.getByLabel("메모")).toHaveValue("E2E코원");
  await page.getByLabel("지출내역").fill("E2E가스");
  await expect(page.getByLabel("메모")).toHaveValue("");

  // 가져온 내역: 처음 보는 가게는 상호명, 이름을 정하면 다음부터 그 이름
  await sendImport(page, `신한카드 승인 32,000원 ${md} 09:10 E2E도시가스`);
  await page.goto("/inbox");
  await page.getByRole("listitem").filter({ hasText: "32,000원" }).getByRole("link", { name: "수정 후 등록" }).click();
  await expect(page.getByLabel("지출내역")).toHaveValue("E2E도시가스");
  await page.getByLabel("지출내역").fill("E2E난방비");
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await expect(page).toHaveURL(/\/inbox(\?|$)/);
  await sendImport(page, `신한카드 승인 33,000원 ${md} 09:20 E2E도시가스`);
  await page.goto("/inbox");
  await page.getByRole("listitem").filter({ hasText: "33,000원" }).getByRole("button", { name: "등록", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "33,000원" })).toHaveCount(0);

  const search = async (text: string) => {
    await page.goto("/transactions");
    await expect(page.getByRole("searchbox", { name: "내역 검색" })).toHaveCount(0); // 돋보기를 눌러야 열린다
    await page.getByRole("button", { name: "검색 열기" }).click();
    await expect(page.getByRole("searchbox", { name: "내역 검색" })).toBeFocused();
    await page.getByRole("searchbox", { name: "내역 검색" }).fill(text);
    await page.getByRole("searchbox", { name: "내역 검색" }).press("Enter");
    await expect(page).toHaveURL(/q=/);
  };
  await search("e2e 코원");
  await expect(page.getByRole("link", { name: /E2E가스비/ })).toHaveCount(1);
  await search("도시가스");
  await expect(page.getByRole("link", { name: /E2E난방비.*E2E도시가스/ })).toHaveCount(2);
  await expect(page.getByText(/2건/)).toBeVisible();
  await search("E2E없는내역%");
  await expect(page.getByRole("link", { name: /E2E가스비/ })).toHaveCount(0);

  // 여러 조건으로 좁혀 찾는다
  await page.goto("/transactions");
  await page.getByRole("button", { name: "검색 열기" }).click();
  await page.getByRole("link", { name: "상세", exact: true }).click();
  await page.getByRole("button", { name: "이번 달" }).click();
  await page.getByLabel("최소 금액").fill("32,500");
  await page.getByLabel("최대 금액").fill("33,000");
  await page.getByLabel("종류").selectOption("expense");
  await page.screenshot({ path: test.info().outputPath("search.png"), fullPage: true });
  await page.getByRole("button", { name: "이 조건으로 찾기" }).click();
  await expect(page.getByText("3개 적용 중")).toBeVisible();
  await expect(page.getByRole("link", { name: /E2E난방비/ })).toHaveCount(1);
  await expect(page.getByRole("link", { name: /E2E가스비/ })).toHaveCount(0);
  await page.getByText("상세 조건").click();
  await page.getByLabel("반복 결제").selectOption("only");
  await page.getByRole("button", { name: "이 조건으로 찾기" }).click();
  await expect(page.getByText("검색 결과가 없어요")).toBeVisible();

  const { data: member } = await admin().from("ledger_members").select("ledger_id").eq("user_id", alice.id).single();
  await admin().from("transactions").delete().eq("ledger_id", member!.ledger_id).in("title", ["E2E가스비", "E2E난방비"]);
});

test("탈퇴하면 로그인 화면으로 가고 계정이 지워진다", async ({ page, context, baseURL }) => {
  await signIn(context, carol, baseURL!);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/onboarding/); // carol 은 가계부가 없음
  await page.getByRole("button", { name: "만들기" }).click();
  await page.getByRole("link", { name: /^일반/ }).click();
  await page.getByRole("link", { name: /^계정/ }).click();
  await page.getByRole("button", { name: "회원 탈퇴" }).click();
  await page.getByLabel(/탈퇴/).fill("탈퇴");
  await page.getByRole("button", { name: "탈퇴하기" }).click();
  await expect(page).toHaveURL(/\/login\?deleted=1/);
  const { data } = await admin().auth.admin.getUserById(carol.id);
  expect(data.user).toBeNull();
  carol = undefined as unknown as TestUser;
});
