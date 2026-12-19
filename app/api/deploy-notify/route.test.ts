import { beforeEach, describe, expect, it, vi } from "vitest";

const notifyUsers = vi.hoisted(() => vi.fn());
const members = vi.hoisted(() => ({ data: [{ user_id: "me", role: "owner" }, { user_id: "spouse", role: "member" }] as unknown, error: null as unknown }));
const eq = vi.hoisted(() => vi.fn());
vi.mock("@/lib/push/notify", () => ({ notifyUsers }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ select: () => ({ eq: eq.mockImplementation(async () => members) }) }) }),
}));

import { releases } from "@/lib/changelog";
import { POST } from "./route";

function call(body: unknown, secret = "s3cret") {
  return POST(new Request("http://x/api/deploy-notify", { method: "POST", headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify(body) }));
}

describe("POST /api/deploy-notify", () => {
  beforeEach(() => {
    notifyUsers.mockReset().mockResolvedValue({ attempted: 1, failed: 0 });
    eq.mockClear();
    vi.stubEnv("DEPLOY_NOTIFY_SECRET", "s3cret");
    vi.stubEnv("DEPLOY_NOTIFY_LEDGER_ID", "ledger-1");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://db");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
  });

  it("성공은 지정한 가계부의 모두에게 보낸다", async () => {
    expect((await call({ status: "success" })).status).toBe(200);
    expect(eq).toHaveBeenCalledWith("ledger_id", "ledger-1");
    expect(notifyUsers).toHaveBeenCalledWith("ledger-1", ["me", "spouse"], expect.objectContaining({ url: "/" }));
  });

  it("최신 버전에 알림 문구가 있으면 그것을, 없으면 기본 문구를 보낸다", async () => {
    const before = releases[0].notice;
    try {
      releases[0].notice = { title: "새 기능", body: "테스트해 주세요" };
      await call({ status: "success" });
      expect(notifyUsers).toHaveBeenLastCalledWith("ledger-1", ["me", "spouse"], { title: "새 기능", body: "테스트해 주세요", url: "/" });
      releases[0].notice = undefined;
      await call({ status: "success" });
      expect(notifyUsers).toHaveBeenLastCalledWith("ledger-1", ["me", "spouse"], expect.objectContaining({ title: "새 버전이 배포됐어요" }));
    } finally {
      releases[0].notice = before;
    }
  });

  it("실패는 만든 사람에게만 보낸다", async () => {
    await call({ status: "failure" });
    expect(notifyUsers).toHaveBeenCalledWith("ledger-1", ["me"], expect.objectContaining({ title: "배포 실패" }));
  });

  it("비밀값이 틀리거나 상태가 이상하면 보내지 않는다", async () => {
    expect((await call({ status: "success" }, "nope")).status).toBe(401);
    expect((await call({ status: "other" })).status).toBe(400);
    expect((await call(null)).status).toBe(400);
    expect(notifyUsers).not.toHaveBeenCalled();
  });

  it("설정이 없으면 503", async () => {
    vi.stubEnv("DEPLOY_NOTIFY_SECRET", "");
    expect((await call({ status: "success" })).status).toBe(503);
  });

  it("발송에 실패하면 502", async () => {
    notifyUsers.mockResolvedValue({ attempted: 1, failed: 1 });
    expect((await call({ status: "success" })).status).toBe(502);
  });
});
