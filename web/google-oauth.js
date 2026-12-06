import { decodeBase64Url, encodeBase64Url } from "hono/utils/encode";

/** @typedef {{ GOOGLE_CLIENT_ID?: string, GOOGLE_CLIENT_SECRET?: string }} GoogleBindings */
/** @typedef {{ subject: string, verifiedEmail: string | null }} GoogleIdentity */

const authorizeEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const keysEndpoint = "https://www.googleapis.com/oauth2/v3/certs";

/** @param {GoogleBindings} env */
export function googleClient(env) {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = env;
  return id && secret ? { id, secret } : null;
}

export function randomToken() {
  return encodeBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(32)).buffer).replace(/=+$/, "");
}

/** @param {string} value */
export async function sha256(value) {
  const hash = await globalThis.crypto.subtle.digest("SHA-256", new globalThis.TextEncoder().encode(value));
  return encodeBase64Url(hash).replace(/=+$/, "");
}

/** @param {string} clientId @param {string} callback */
export async function startGoogleAuthorization(clientId, callback) {
  const state = randomToken();
  const verifier = randomToken();
  const nonce = randomToken();
  const url = new globalThis.URL(authorizeEndpoint);
  url.search = new globalThis.URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
    nonce,
  }).toString();
  return { url, state, verifier, nonce };
}

/** @param {string} segment */
function decodeJson(segment) {
  return JSON.parse(new globalThis.TextDecoder().decode(decodeBase64Url(segment)));
}

/** @param {string} idToken @param {string} clientId @param {string} nonce */
async function verifyGoogleIdentity(idToken, clientId, nonce) {
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts.every((part) => /^[\w-]+$/.test(part))) return null;
  const [headerPart, claimsPart, signature] = parts;
  const header = decodeJson(headerPart);
  if (header?.alg !== "RS256" || typeof header.kid !== "string") return null;

  const response = await globalThis.fetch(keysEndpoint, {
    redirect: "manual", signal: globalThis.AbortSignal.timeout(10_000),
  });
  if (!response.ok) return null;
  /** @type {{ keys?: (JsonWebKey & { kid?: string })[] }} */
  const { keys } = await response.json();
  const jwk = keys?.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) return null;

  const algorithm = "RSASSA-PKCS1-v1_5";
  const publicKey = await globalThis.crypto.subtle.importKey("jwk", jwk, { name: algorithm, hash: "SHA-256" }, false, ["verify"]);
  const signed = new globalThis.TextEncoder().encode(`${headerPart}.${claimsPart}`);
  if (!await globalThis.crypto.subtle.verify(algorithm, publicKey, decodeBase64Url(signature), signed)) return null;

  const claims = decodeJson(claimsPart);
  if (!claims || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) ||
      claims.aud !== clientId || (claims.azp !== undefined && claims.azp !== clientId) ||
      !Number.isSafeInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000) ||
      claims.nonce !== nonce || typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255) {
    return null;
  }
  const verifiedEmail = claims.email_verified === true && typeof claims.email === "string"
    ? claims.email.trim().toLowerCase() || null : null;
  return { subject: claims.sub, verifiedEmail };
}

/**
 * @param {{ id: string, secret: string }} client
 * @param {string} callback
 * @param {string} code
 * @param {{ verifier: string, nonce: string }} attempt
 * @returns {Promise<GoogleIdentity | null>}
 */
export async function exchangeGoogleCode(client, callback, code, { verifier, nonce }) {
  try {
    const response = await globalThis.fetch(tokenEndpoint, {
      method: "POST",
      redirect: "manual",
      signal: globalThis.AbortSignal.timeout(10_000),
      body: new globalThis.URLSearchParams({
        client_id: client.id,
        client_secret: client.secret,
        redirect_uri: callback,
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
      }),
    });
    if (!response.ok) return null;
    const { id_token: idToken } = await response.json();
    return typeof idToken === "string" ? await verifyGoogleIdentity(idToken, client.id, nonce) : null;
  } catch {
    return null;
  }
}
