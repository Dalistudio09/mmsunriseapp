import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { verifyInitData } from "./telegram-auth.ts";

const TOKEN = "123456:abcdefghijklmnopqrstuvwxyz";

function signed(fields: Record<string, string>, token = TOKEN): string {
  const params = new URLSearchParams(fields);
  const pairs = [...params.entries()].map(([key, value]) => `${key}=${value}`).sort();
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(pairs.join("\n")).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

describe("verifyInitData", () => {
  it("accepts a fresh signed payload and reads the user id from it", () => {
    const now = 1_800_000_000_000;
    const initData = signed({
      auth_date: String(Math.floor(now / 1000) - 30),
      user: JSON.stringify({ id: 743736933, photo_url: "https://t.me/a.jpg" }),
      query_id: "q",
    });
    const result = verifyInitData(initData, TOKEN, now);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.user.userId, "743736933");
      assert.equal(result.user.photoUrl, "https://t.me/a.jpg");
    }
  });

  it("rejects a tampered id, a stale auth_date, and a bad token", () => {
    const now = 1_800_000_000_000;
    const initData = signed({
      auth_date: String(Math.floor(now / 1000)),
      user: JSON.stringify({ id: 42 }),
    });
    const tampered = initData.replace("42", "743736933");
    assert.equal(verifyInitData(tampered, TOKEN, now).ok, false);
    const stale = signed({
      auth_date: String(Math.floor(now / 1000) - 48 * 60 * 60),
      user: JSON.stringify({ id: 42 }),
    });
    assert.equal(verifyInitData(stale, TOKEN, now).ok, false);
    assert.equal(verifyInitData(initData, "999:wrong-token-value-here", now).ok, false);
    assert.equal(verifyInitData("", TOKEN, now).ok, false);
  });
});
