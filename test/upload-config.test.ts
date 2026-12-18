import { describe, expect, it } from "vitest";

import { uploadKeyId } from "../src/core/envelope";
import {
  UPLOAD_ENV,
  UPLOAD_ENVIRONMENTS,
  UPLOAD_KEYS,
  UPLOAD_ORIGIN,
  UPLOAD_ORIGINS,
} from "../src/extension/uploadConfig";

describe("upload environments", () => {
  it("ships the production environment by default", () => {
    expect(UPLOAD_ENV).toBe("production");
    expect(UPLOAD_ORIGINS).toBe(UPLOAD_ENVIRONMENTS.production.origins);
    expect(UPLOAD_ORIGIN).toBe(UPLOAD_ENVIRONMENTS.production.origins[0]);
    expect(UPLOAD_KEYS).toBe(UPLOAD_ENVIRONMENTS.production.keys);
  });

  it("keeps the environments apart", () => {
    const { production, staging } = UPLOAD_ENVIRONMENTS;
    expect(staging.origins).not.toEqual(production.origins);
    for (const stagingKey of staging.keys) {
      expect(
        production.keys.some((key) =>
          Buffer.from(key.publicKey).equals(Buffer.from(stagingKey.publicKey)),
        ),
      ).toBe(false);
    }
  });

  for (const [name, environment] of Object.entries(UPLOAD_ENVIRONMENTS)) {
    it(`${name}: has unique https origins and keys whose ids match their public keys`, async () => {
      expect(environment.origins.length).toBeGreaterThan(0);
      expect(new Set(environment.origins).size).toBe(environment.origins.length);
      for (const origin of environment.origins) {
        expect(origin).toMatch(/^https:\/\/[^/]+$/);
      }
      expect(environment.keys.length).toBeGreaterThan(0);
      for (const key of environment.keys) {
        expect(key.publicKey.length).toBe(65);
        expect(key.publicKey[0]).toBe(0x04);
        expect(Buffer.from(key.keyId)).toEqual(Buffer.from(await uploadKeyId(key.publicKey)));
      }
    });
  }
});
