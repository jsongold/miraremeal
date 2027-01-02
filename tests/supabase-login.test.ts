import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { completeLink, sendLink } from "@/lib/supabase-login";

const request = vi.fn<typeof fetch>();
const sentBody = () => JSON.parse(String(request.mock.calls[0]![1]!.body));

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://project.example.com");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "key");
  vi.stubGlobal("fetch", request);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  request.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("sends the return address and a challenge made from the verifier", async () => {
  request.mockResolvedValue(Response.json({}));
  const result = await sendLink("a@example.com", "https://app.example.com/auth/callback");
  if (!("verifier" in result)) throw new Error("It was not sent");
  expect(request.mock.calls[0]![0]).toBe(
    "https://project.example.com/auth/v1/otp?redirect_to=https%3A%2F%2Fapp.example.com%2Fauth%2Fcallback",
  );
  expect(sentBody()).toMatchObject({
    email: "a@example.com",
    code_challenge: createHash("sha256").update(result.verifier).digest("base64url"),
    code_challenge_method: "s256",
  });
});

it.each([
  [429, "over_email_send_rate_limit", "rateLimited"],
  [400, "email_address_not_authorized", "notAllowed"],
  [500, "unexpected_failure", "sendFailed"],
])("tells why sending failed (%i %s)", async (status, code, error) => {
  request.mockResolvedValue(Response.json({ error_code: code }, { status }));
  expect(await sendLink("a@example.com", "https://app.example.com")).toEqual({ error });
});

it("returns only a verified email address", async () => {
  request.mockResolvedValueOnce(Response.json({ user: { email: "a@example.com" } }));
  expect(await completeLink("code", "verifier")).toBe("a@example.com");
  expect(sentBody()).toEqual({ auth_code: "code", code_verifier: "verifier" });
  request.mockResolvedValueOnce(Response.json({ error_code: "bad_code_verifier" }, { status: 400 }));
  expect(await completeLink("code", "wrong")).toBeNull();
});
