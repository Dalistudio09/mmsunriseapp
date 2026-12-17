import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickDrawWinner, pointsAfterReset } from "./rating.ts";

describe("rating", () => {
  it("ignores points from before a confirmed exclusion", () => {
    const points = pointsAfterReset(
      [
        { points: 40, at: "2026-06-01T00:00:00.000Z", voided: false },
        { points: -25, at: "2026-06-02T00:00:00.000Z", voided: false },
        { points: 20, at: "2026-06-10T00:00:00.000Z", voided: false },
        { points: 30, at: "2026-06-11T00:00:00.000Z", voided: true },
      ],
      "2026-06-05T00:00:00.000Z",
    );
    assert.equal(points, 20);
  });

  it("draws only among the three best", () => {
    const ranked = [
      { userId: "a", points: 50 },
      { userId: "b", points: 40 },
      { userId: "c", points: 30 },
      { userId: "d", points: 10 },
    ];
    const seen = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      const picked = pickDrawWinner(ranked);
      assert.ok(picked);
      assert.deepEqual(picked?.candidates, ["a", "b", "c"]);
      seen.add(picked!.userId);
    }
    assert.equal(seen.has("d"), false);
  });
});
