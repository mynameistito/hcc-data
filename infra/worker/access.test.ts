import { describe, expect, test, vi } from "vitest";

import type { JsonObject } from "../../packages/ingestion/upstream.ts";
import { authorise } from "./access.ts";

const issuer = "https://fixture.cloudflareaccess.com";
const host = "admin.fixture.example";

const config = {
  ACCESS_TEAM: "fixture",
  ACCESS_AUDIENCE: "fixture-app",
  ADMIN_SUBJECTS: "operator",
  ADMIN_HOST: host,
};

const base64url = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCodePoint(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const encoder = new TextEncoder();

const serialise = (value: JsonObject) =>
  base64url(encoder.encode(JSON.stringify(value)));

const request = (token: string, hostname = host) =>
  new Request(`https://${hostname}`, {
    headers: { "cf-access-jwt-assertion": token },
  });

describe("ingestion Access authorisation", () => {
  test("requires a valid signed token for the configured host, audience and subject", async () => {
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

    const keys = await crypto.subtle.generateKey(
      {
        ...algorithm,
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      true,
      ["sign", "verify"]
    );

    const signingKey = await crypto.subtle.exportKey("jwk", keys.publicKey);

    const fetchKeys = vi.fn().mockResolvedValue(
      Response.json({
        keys: [{ ...signingKey, kid: "fixture-key", use: "sig", alg: "RS256" }],
      })
    );

    const signed = async (subject: string, expiry: number) => {
      const header = serialise({ alg: "RS256", kid: "fixture-key" });

      const claims = serialise({
        iss: issuer,
        aud: ["fixture-app"],
        sub: subject,
        exp: expiry,
      });

      const message = `${header}.${claims}`;

      const signature = await crypto.subtle.sign(
        algorithm,
        keys.privateKey,
        encoder.encode(message)
      );

      return `${message}.${base64url(new Uint8Array(signature))}`;
    };

    const now = Date.now() / 1000;
    const token = await signed("operator", now + 60);
    const wrongSubject = await signed("visitor", now + 60);
    const expired = await signed("operator", now - 60);
    const [header, claims] = token.split(".");

    const outcomes = await Promise.all([
      authorise(request(token), config, fetchKeys),
      authorise(request(wrongSubject), config, fetchKeys),
      authorise(request(expired), config, fetchKeys),
      authorise(request(token, "other.fixture.example"), config, fetchKeys),
      authorise(
        request(token),
        { ...config, ACCESS_AUDIENCE: "another-app" },
        fetchKeys
      ),
      authorise(request(`${header}.${claims}.AAAA`), config, fetchKeys),
    ]);

    expect(outcomes).toStrictEqual(["operator", null, null, null, null, null]);
  });
});
