import { describe, expect, it } from "vitest";
import { validationResult } from "express-validator";
import { loginValidation, registervalidation } from "../src/validation/authValidation";

const runChains = async (chains: any[], body: Record<string, unknown>) => {
  const req: any = { body };
  for (const chain of chains) {
    if (typeof chain?.run === "function") {
      await chain.run(req);
    }
  }
  return validationResult(req).array();
};

const validRegistration = {
  email: "nurse@hospital.test",
  password: "StrongPass1!",
  firstName: "Ada",
  lastName: "Okafor",
};

describe("register validation", () => {
  it("accepts a valid registration payload", async () => {
    const errors = await runChains(registervalidation, validRegistration);
    expect(errors).toEqual([]);
  });

  it("rejects an invalid email", async () => {
    const errors = await runChains(registervalidation, {
      ...validRegistration,
      email: "not-an-email",
    });
    expect(errors.some((e: any) => e.path === "email")).toBe(true);
  });

  it.each([
    ["too short", "Ab1!"],
    ["no uppercase", "weakpass1!"],
    ["no lowercase", "WEAKPASS1!"],
    ["no digit", "WeakPassword!"],
    ["no special character", "WeakPassword1"],
  ])("rejects a password that is %s", async (_label, password) => {
    const errors = await runChains(registervalidation, {
      ...validRegistration,
      password,
    });
    expect(errors.some((e: any) => e.path === "password")).toBe(true);
  });

  it("requires firstName and lastName", async () => {
    const errors = await runChains(registervalidation, {
      email: "nurse@hospital.test",
      password: "StrongPass1!",
    });
    const paths = errors.map((e: any) => e.path);
    expect(paths).toContain("firstName");
    expect(paths).toContain("lastName");
  });
});

describe("login validation", () => {
  it("accepts a valid email and password", async () => {
    const errors = await runChains(loginValidation, {
      email: "nurse@hospital.test",
      password: "password123",
    });
    expect(errors).toEqual([]);
  });

  it("rejects a malformed email and a short password", async () => {
    const errors = await runChains(loginValidation, {
      email: "nope",
      password: "short",
    });
    const paths = errors.map((e: any) => e.path);
    expect(paths).toContain("email");
    expect(paths).toContain("password");
  });
});
