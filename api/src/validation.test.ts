import { describe, expect, it } from "vitest";
import { staffRegisterSchema } from "./validation.js";

describe("staffRegisterSchema", () => {
  const validRegistration = {
    name: "Campus Staff",
    email: "staff@example.edu",
    password: "a-secure-demo-password",
    inviteCode: "a".repeat(32),
  };

  it("accepts a staff registration with a long invite code", () => {
    expect(staffRegisterSchema.safeParse(validRegistration).success).toBe(true);
  });

  it("rejects missing or short invite codes", () => {
    expect(
      staffRegisterSchema.safeParse({ ...validRegistration, inviteCode: "" }).success,
    ).toBe(false);
    expect(
      staffRegisterSchema.safeParse({ ...validRegistration, inviteCode: "short" }).success,
    ).toBe(false);
  });
});
