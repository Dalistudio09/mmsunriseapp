import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planDeadline, reportDeadline, sevenSundays, weekKey } from "./time.ts";

describe("Asia/Almaty week", () => {
  it("uses Monday in Karaganda time, not UTC", () => {
    const mondayEarly = new Date("2026-06-07T19:30:00.000Z");
    assert.equal(weekKey(mondayEarly), "2026-06-08");
    const sundayEveningUtc = new Date("2026-06-07T18:30:00.000Z");
    assert.equal(weekKey(sundayEveningUtc), "2026-06-01");
  });

  it("puts the plan deadline at Monday 20:00 and the report at Saturday 23:59", () => {
    assert.equal(planDeadline("2026-06-08").toISOString(), "2026-06-08T15:00:00.000Z");
    assert.equal(reportDeadline("2026-06-08").toISOString(), "2026-06-13T18:59:59.000Z");
  });

  it("builds seven Sundays", () => {
    const wed = new Date("2026-06-10T13:00:00.000Z");
    const days = sevenSundays(wed);
    assert.equal(days.length, 7);
    assert.equal(weekKey(days[0]), "2026-06-08");
    assert.equal(days[6].getTime() - days[0].getTime(), 6 * 7 * 86_400_000);
  });
});
