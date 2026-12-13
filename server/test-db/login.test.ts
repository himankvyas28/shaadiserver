import assert from "node:assert/strict";
import { test } from "node:test";
import { OtpChallenge } from "../src/models/auth.ts";
import { useTestServer } from "./helpers.ts";

const { call, sentOtp } = useTestServer("login");

async function json(method: string, url: string, body?: unknown, token?: string) {
  return call(method, url, undefined, body, token ? { authorization: `Bearer ${token}` } : {});
}

test("मोबाइल OTP से लॉगिन", async () => {
  const mobile = "98111 22334";

  // ग़लत नंबर
  assert.equal((await json("POST", "/auth/otp/send", { mobile: "12345" })).data.error, "invalid");

  // OTP गया; test server में code जवाब में नहीं आता (असली SMS जैसा)
  const sent = await json("POST", "/auth/otp/send", { mobile });
  assert.equal(sent.status, 200);
  assert.equal(sent.data.devCode, undefined);
  const code = sentOtp("+919811122334");
  assert.match(code, /^\d{6}$/);
  // database में code सीधा नहीं
  const stored = await OtpChallenge.findOne({ mobile: "+919811122334" }).lean();
  assert.notEqual(stored?.codeHash, code);

  // 30 सेकंड से पहले दोबारा नहीं
  assert.equal((await json("POST", "/auth/otp/send", { mobile })).data.error, "otp_too_soon");

  // ग़लत OTP
  const wrong = code === "000000" ? "111111" : "000000";
  const bad = await json("POST", "/auth/otp/verify", { mobile, code: wrong });
  assert.equal(bad.data.error, "otp_wrong");

  // नया नंबर: सही OTP पर नाम माँगता है, OTP ख़र्च नहीं होता
  const needName = await json("POST", "/auth/otp/verify", { mobile, code });
  assert.equal(needName.data.error, "name_required");
  const ok = await json("POST", "/auth/otp/verify", { mobile, code, name: "Test Pita" });
  assert.equal(ok.status, 200);
  const token = ok.data.token as string;
  assert.ok(token.length >= 40);
  assert.equal(ok.data.account.name, "Test Pita");
  assert.equal(ok.data.account.role, "member");

  // वही OTP दोबारा नहीं चलता
  assert.equal((await json("POST", "/auth/otp/verify", { mobile, code })).data.error, "otp_expired");

  // token से अंदर
  const me = await json("GET", "/me", undefined, token);
  assert.equal(me.status, 200);
  assert.equal(me.data.account.mobile, "+919811122334");
  assert.equal((await json("GET", "/me", undefined, "x".repeat(43))).status, 401);
  assert.equal((await json("GET", "/me")).status, 401);

  // बाहर निकलने के बाद token बेकार
  assert.equal((await json("POST", "/auth/logout", undefined, token)).status, 204);
  assert.equal((await json("GET", "/me", undefined, token)).status, 401);
});

test("5 बार ग़लत OTP पर OTP बंद; पुराना खाता नाम नहीं माँगता", async () => {
  const mobile = "+919811100001";
  // पहले से बना खाता (जैसे एडमिन ने परिवार की ओर से बनाया)
  const created = await call("POST", "/auth/dev-session", undefined, { name: "Purana Khata", mobile });
  assert.equal(created.status, 200);

  await json("POST", "/auth/otp/send", { mobile });
  const code = sentOtp(mobile);
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) {
    assert.equal((await json("POST", "/auth/otp/verify", { mobile, code: wrong })).data.error, "otp_wrong");
  }
  // अब सही OTP भी नहीं चलेगा
  assert.equal((await json("POST", "/auth/otp/verify", { mobile, code })).data.error, "otp_expired");

  // नया OTP (30 सेकंड की रोक test में हटाकर)
  await OtpChallenge.updateMany({ mobile }, { $set: { createdAt: new Date(Date.now() - 60_000) } });
  await json("POST", "/auth/otp/send", { mobile });
  const fresh = await json("POST", "/auth/otp/verify", { mobile, code: sentOtp(mobile) });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.data.account.name, "Purana Khata");
  assert.equal(fresh.data.account.accountId, created.data.accountId);

  // घंटे में 5 से ज़्यादा OTP नहीं
  await OtpChallenge.updateMany({ mobile }, { $set: { createdAt: new Date(Date.now() - 60_000) } });
  for (let i = 0; i < 3; i++) {
    assert.equal((await json("POST", "/auth/otp/send", { mobile })).status, 200);
    await OtpChallenge.updateMany({ mobile }, { $set: { createdAt: new Date(Date.now() - 60_000) } });
  }
  assert.equal((await json("POST", "/auth/otp/send", { mobile })).data.error, "otp_limit");
});

test("block हुआ खाता लॉगिन नहीं कर सकता", async () => {
  const mobile = "+919811100002";
  const created = await call("POST", "/auth/dev-session", undefined, { name: "Band Khata", mobile });
  await json("POST", "/auth/otp/send", { mobile });
  const login = await json("POST", "/auth/otp/verify", { mobile, code: sentOtp(mobile) });
  const token = login.data.token as string;

  const { Account } = await import("../src/models/index.ts");
  await Account.updateOne({ _id: created.data.accountId }, { $set: { status: "blocked" } });
  assert.equal((await json("GET", "/me", undefined, token)).status, 403);

  await OtpChallenge.updateMany({ mobile }, { $set: { createdAt: new Date(Date.now() - 60_000) } });
  await json("POST", "/auth/otp/send", { mobile });
  assert.equal((await json("POST", "/auth/otp/verify", { mobile, code: sentOtp(mobile) })).status, 403);
});
