import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: new Map<string, { sent_at: string; delivered_at: string | null }>(), expense: 5000 }));
const notifyUsers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/push/notify", () => ({ notifyUsers }));
vi.mock("@/lib/db/queries", () => ({
  listTransactionsRange: async () => ({ data: state.expense ? [{ type: "expense", amount: state.expense, occurred_on: "2026-12-10", category_id: "c" }] : [], error: null }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: () =>
        table === "push_subscriptions"
          ? Promise.resolve({ data: [{ ledger_id: "l" }, { ledger_id: "l" }], error: null })
          : {
              in: async () => ({ data: [{ id: "l", month_start_day: 1, ledger_members: [{ user_id: "a" }, { user_id: "b" }] }], error: null }),
              eq: async () => ({ data: [{ id: "c", name: "식비" }], error: null }),
            },
      insert: async (row: { month: string; sent_at: string }) => (state.rows.has(row.month) ? { error: { code: "23505" } } : (state.rows.set(row.month, { sent_at: row.sent_at, delivered_at: null }), { error: null })),
      delete: () => ({ match: async (key: { month: string }) => state.rows.delete(key.month) }),
      update: (values: object) => ({
        match: (key: { month: string }) => {
          const row = state.rows.get(key.month)!;
          return {
            lt: (_: string, cutoff: string) => ({ select: async () => {
              if (row.sent_at >= cutoff) return { data: [], error: null };
              Object.assign(row, values);
              return { data: [key], error: null };
            } }),
            is: () => ({ lt: (_: string, cutoff: string) => ({ select: async () => {
              if (row.delivered_at || row.sent_at >= cutoff) return { data: [], error: null };
              Object.assign(row, values);
              return { data: [key], error: null };
            } }) }),
            then: (done: (r: { error: null }) => void) => { Object.assign(row, values); done({ error: null }); },
          };
        },
      }),
    }),
  }),
}));

import { GET } from "./route";

const call = (secret = "s") => GET(new Request("http://x/api/cron/summary", { headers: { authorization: `Bearer ${secret}` } }));

beforeEach(() => {
  state.rows.clear();
  state.expense = 5000;
  notifyUsers.mockReset().mockResolvedValue({ attempted: 2, failed: 0, expired: 0 });
  vi.stubEnv("CRON_SECRET", "s");
  vi.useFakeTimers({ now: new Date("2027-01-01T00:10:00Z") });
});
afterEach(() => vi.useRealTimers());

it("새 달 첫날 지난달 결산을 모두에게 한 번만 보낸다", async () => {
  expect(await (await call()).json()).toEqual({ sent: 1, failed: 0 });
  expect(notifyUsers).toHaveBeenCalledWith("l", ["a", "b"], { title: "12월 결산: 5,000원 썼어요", body: "가장 많이 쓴 곳은 식비 5,000원이에요.", url: "/reports?month=2026-12", tag: "summary-2026-12" });
  expect(await (await call()).json()).toEqual({ sent: 0, failed: 0 });
  expect(notifyUsers).toHaveBeenCalledTimes(1);
});
it("한 대에도 못 보내면 다음 날 다시 보낸다", async () => {
  notifyUsers.mockResolvedValueOnce({ attempted: 1, failed: 1, expired: 0 });
  expect((await call()).status).toBe(503);
  vi.setSystemTime(new Date("2027-01-02T00:10:00Z"));
  expect(await (await call()).json()).toEqual({ sent: 1, failed: 0 });
});
it("보내는 중에 서버가 멈췄으면 다음 날 다시 보내고, 지금 보내는 중이면 기다린다", async () => {
  state.rows.set("2026-12-01", { sent_at: "2027-01-01T00:09:00.000Z", delivered_at: null });
  expect(await (await call()).json()).toEqual({ sent: 0, failed: 0 });
  vi.setSystemTime(new Date("2027-01-02T00:10:00Z"));
  expect(await (await call()).json()).toEqual({ sent: 1, failed: 0 });
  vi.setSystemTime(new Date("2027-01-03T00:10:00Z"));
  expect(await (await call()).json()).toEqual({ sent: 0, failed: 0 });
  expect(notifyUsers).toHaveBeenCalledTimes(1);
});
it("달 시작일을 바꿔 같은 달이 다시 끝나면 그 결산도 한 번 보낸다", async () => {
  state.rows.set("2026-12-01", { sent_at: "2026-12-25T00:35:48.000Z", delivered_at: "2026-12-25T00:35:48.900Z" });
  expect(await (await call()).json()).toEqual({ sent: 1, failed: 0 });
  vi.setSystemTime(new Date("2027-01-02T00:10:00Z"));
  expect(await (await call()).json()).toEqual({ sent: 0, failed: 0 });
  expect(notifyUsers).toHaveBeenCalledTimes(1);
});
it("달 중간이거나 지출이 없거나 비밀값이 틀리면 보내지 않는다", async () => {
  expect((await call("x")).status).toBe(401);
  state.expense = 0;
  await call();
  state.expense = 5000;
  vi.setSystemTime(new Date("2027-01-04T00:10:00Z"));
  await call();
  expect(notifyUsers).not.toHaveBeenCalled();
});
