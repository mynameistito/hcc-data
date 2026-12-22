import { Schema } from "effect";

import { decodeJson, readBytes } from "../../packages/ingestion/upstream.ts";
import type { FetchRequest } from "../../packages/ingestion/upstream.ts";

export interface AccessConfig {
  ACCESS_TEAM?: string;
  ACCESS_AUDIENCE?: string;
  ADMIN_SUBJECTS?: string;
  ADMIN_HOST?: string;
}

const parseHeader = Schema.decodeUnknownSync(
  Schema.Struct({
    alg: Schema.Literal("RS256"),
    kid: Schema.NonEmptyString,
    crit: Schema.optional(Schema.Never),
  })
);

const parseClaims = Schema.decodeUnknownSync(
  Schema.Struct({
    sub: Schema.NonEmptyString,
    iss: Schema.String,
    aud: Schema.Array(Schema.String),
    exp: Schema.Finite,
    nbf: Schema.optional(Schema.Finite),
  })
);

const parseKeys = Schema.decodeUnknownSync(
  Schema.Struct({
    keys: Schema.Array(Schema.JsonObject),
  })
);

const rsaKey = Schema.is(
  Schema.Struct({
    kid: Schema.String,
    alg: Schema.Literal("RS256"),
    use: Schema.Literal("sig"),
    kty: Schema.Literal("RSA"),
    n: Schema.NonEmptyString,
    e: Schema.NonEmptyString,
  })
);

const tokenBytes = (value: string) => {
  if (!/^[a-zA-Z0-9_-]+$/u.test(value)) {
    throw new Error("Invalid token encoding");
  }

  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));

  return Uint8Array.from(binary, (char) => char.codePointAt(0) ?? 0);
};

const signingKey = async (
  issuer: string,
  kid: string,
  request: FetchRequest
) => {
  const response = await request(`${issuer}/cdn-cgi/access/certs`, {
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });

  if (!response.ok) {
    return null;
  }

  const document = parseKeys(decodeJson(await readBytes(response, 32_768)));
  const key = document.keys.find((item) => item.kid === kid);

  if (!rsaKey(key)) {
    return null;
  }

  return await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: key.n, e: key.e },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
};

const accessTeam = Schema.is(
  Schema.String.check(Schema.isPattern(/^[a-z0-9-]+$/u))
);

const nonEmpty = Schema.is(Schema.NonEmptyString);

const verifyToken = async (
  token: string,
  issuer: string,
  audience: string,
  operators: string,
  fetchKeys: FetchRequest
) => {
  const [header, payload, signature, ...extra] = token.split(".");

  if (
    header === undefined ||
    payload === undefined ||
    signature === undefined ||
    extra.length !== 0
  ) {
    return null;
  }

  const { kid } = parseHeader(decodeJson(tokenBytes(header)));
  const claims = parseClaims(decodeJson(tokenBytes(payload)));

  if (
    claims.iss !== issuer ||
    !claims.aud.includes(audience) ||
    !operators.split(",").some((id) => id.trim() === claims.sub)
  ) {
    return null;
  }

  const now = Date.now() / 1000;

  if (claims.exp <= now || (claims.nbf !== undefined && claims.nbf > now)) {
    return null;
  }

  const key = await signingKey(issuer, kid, fetchKeys);

  if (key === null) {
    return null;
  }

  const trusted = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    tokenBytes(signature),
    new TextEncoder().encode(`${header}.${payload}`)
  );

  return trusted ? claims.sub : null;
};

export const authorise = async (
  request: Request,
  { ACCESS_TEAM, ACCESS_AUDIENCE, ADMIN_SUBJECTS, ADMIN_HOST }: AccessConfig,
  fetchKeys: FetchRequest = fetch
) => {
  const token = request.headers.get("cf-access-jwt-assertion");
  const url = new URL(request.url);

  if (
    url.host !== ADMIN_HOST ||
    url.protocol !== "https:" ||
    token === null ||
    token.length > 8192
  ) {
    return null;
  }

  if (!(
    accessTeam(ACCESS_TEAM) &&
    nonEmpty(ACCESS_AUDIENCE) &&
    nonEmpty(ADMIN_SUBJECTS)
  )) {
    return null;
  }

  try {
    const issuer = `https://${ACCESS_TEAM}.cloudflareaccess.com`;

    return await verifyToken(
      token,
      issuer,
      ACCESS_AUDIENCE,
      ADMIN_SUBJECTS,
      fetchKeys
    );
  } catch {
    return null;
  }
};
