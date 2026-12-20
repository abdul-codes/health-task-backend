import { describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { generateAccessToken, generateRefreshToken } from "../src/utils/generateJwt";
import { generateOtp, generatePasswordResetToken } from "../src/utils/generateOtp";

const ACCESS_SECRET = process.env.ACCESS_TOKEN_SECRET as string;
const REFRESH_SECRET = process.env.REFRESH_TOKEN_SECRET as string;

describe("generateAccessToken", () => {
  it("signs id and role with a 30 minute expiry", () => {
    const token = generateAccessToken("user-1", "DOCTOR");
    const decoded = jwt.verify(token, ACCESS_SECRET) as jwt.JwtPayload;

    expect(decoded.id).toBe("user-1");
    expect(decoded.role).toBe("DOCTOR");
    expect(decoded.exp! - decoded.iat!).toBe(30 * 60);
  });

  it("is not valid with the refresh secret", () => {
    const token = generateAccessToken("user-1", "ADMIN");
    expect(() => jwt.verify(token, REFRESH_SECRET)).toThrow();
  });
});

describe("generateRefreshToken", () => {
  it("signs only the user id with a 30 day expiry", () => {
    const token = generateRefreshToken("user-1");
    const decoded = jwt.verify(token, REFRESH_SECRET) as jwt.JwtPayload;

    expect(decoded.id).toBe("user-1");
    expect(decoded.role).toBeUndefined();
    expect(decoded.exp! - decoded.iat!).toBe(30 * 24 * 60 * 60);
  });

  it("is not valid with the access secret", () => {
    const token = generateRefreshToken("user-1");
    expect(() => jwt.verify(token, ACCESS_SECRET)).toThrow();
  });
});

describe("generateOtp", () => {
  it("returns a 6-digit numeric string in the 100000-999998 range", () => {
    for (let i = 0; i < 100; i += 1) {
      const otp = generateOtp();
      expect(otp).toMatch(/^\d{6}$/);
      const numeric = Number(otp);
      expect(numeric).toBeGreaterThanOrEqual(100000);
      expect(numeric).toBeLessThanOrEqual(999998);
    }
  });
});

describe("generatePasswordResetToken", () => {
  it("returns a 64-character hex token", () => {
    expect(generatePasswordResetToken()).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns a different token on every call", () => {
    const tokens = new Set(Array.from({ length: 20 }, () => generatePasswordResetToken()));
    expect(tokens.size).toBe(20);
  });
});
