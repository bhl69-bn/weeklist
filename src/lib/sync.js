import { mergeTaskSets, sameTasks } from "./tasks.js";

const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const CODE_LENGTH = 16;
const CODE_RE = /^[a-z0-9]{12,64}$/;
const KDF_SALT = "weeklist.sync.v1";
const KDF_ITERATIONS = 150000;
const REQUEST_TIMEOUT = 12000;

export const SYNC_KEY = "weeklist.sync.v1";

/* ------------------------------------------------------------------ */
/* Codes and config                                                   */
/* ------------------------------------------------------------------ */

export function generateSyncCode() {
  const bytes = new Uint8Array(CODE_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

export function normalizeCode(input) {
  return String(input ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function isValidCode(code) {
  return CODE_RE.test(normalizeCode(code));
}

/** "abcd-efgh-jkmn-pqrs" — easier to read out loud or type on a phone. */
export function formatCode(code) {
  return normalizeCode(code).replace(/(.{4})(?=.)/g, "$1-");
}

export function isNativeApp() {
  return Boolean(globalThis.Capacitor?.isNativePlatform?.());
}

/** True inside the Electron desktop build (file:// page, no Capacitor). */
export function isDesktopApp() {
  return (
    typeof navigator !== "undefined" && /\bElectron\//.test(navigator.userAgent)
  );
}

export function normalizeServer(input) {
  let value = String(input ?? "").trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (
      url.protocol === "http:" &&
      !["localhost", "127.0.0.1"].includes(url.hostname)
    ) {
      return "";
    }
    url.hash = "";
    url.search = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return "";
  }
}

/** Where the sync function lives by default for this build. */
export function defaultServer() {
  const configured = import.meta.env?.VITE_SYNC_SERVER;
  if (configured) return normalizeServer(configured);
  // Inside the Android app the page origin is https://localhost, which is not
  // a real server — the user has to point the app at their Netlify site.
  if (isNativeApp()) return "";
  if (typeof window === "undefined") return "";
  return normalizeServer(window.location.origin);
}

export function buildInviteLink(config) {
  if (!config?.server || !config?.code) return "";
  return `${config.server}/#sync=${config.code}`;
}

/**
 * Reads `#sync=CODE` from the current URL, then strips it so the secret does
 * not linger in the address bar or in shared history. The fragment is used
 * deliberately: browsers never send it to a server.
 */
export function readSyncLink() {
  if (typeof window === "undefined") return null;

  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const code = normalizeCode(hash.get("sync") ?? "");
  if (!isValidCode(code)) return null;

  const url = new URL(window.location.href);
  url.hash = "";
  window.history.replaceState(null, "", url.href);
  return code;
}

/* ------------------------------------------------------------------ */
/* Encryption                                                         */
/* ------------------------------------------------------------------ */

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const keyCache = new Map();
const idCache = new Map();

/**
 * The server stores blobs under this opaque SHA-256 id. It is derived from the
 * code but cannot be turned back into the AES key, so the relay never learns
 * the secret that protects the task text.
 */
async function syncIdFor(code) {
  const normalized = normalizeCode(code);
  if (idCache.has(normalized)) return idCache.get(normalized);

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Sync needs a secure connection (HTTPS).");
  }

  const digest = await subtle.digest("SHA-256", encoder.encode(normalized));
  const id = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  idCache.set(normalized, id);
  return id;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function keyForCode(code) {
  if (keyCache.has(code)) return keyCache.get(code);

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Sync needs a secure connection (HTTPS).");
  }

  const material = await subtle.importKey(
    "raw",
    encoder.encode(code),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: encoder.encode(KDF_SALT),
      iterations: KDF_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );

  keyCache.set(code, key);
  return key;
}

/** Encrypts the whole task document with a key derived from the sync code. */
export async function encryptDoc(tasks, code) {
  const key = await keyForCode(normalizeCode(code));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const payload = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(tasks)),
  );

  return {
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(payload)),
  };
}

export async function decryptDoc(data, code) {
  if (!data || data.v !== 1 || !data.iv || !data.ct) {
    throw new Error("This sync code belongs to an unsupported version.");
  }

  const key = await keyForCode(normalizeCode(code));
  let plain;
  try {
    plain = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(data.iv) },
      key,
      base64ToBytes(data.ct),
    );
  } catch {
    throw new Error("That sync code does not match the data on the server.");
  }

  return JSON.parse(decoder.decode(plain));
}

/* ------------------------------------------------------------------ */
/* Network                                                            */
/* ------------------------------------------------------------------ */

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        accept: "application/json",
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
    });

    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    return { response, body };
  } finally {
    clearTimeout(timer);
  }
}

function describeFailure(response, body) {
  if (response.status === 404) {
    return "Sync server not found. Check the site URL.";
  }
  if (response.status === 429) {
    return "Too many sync requests. Try again in a minute.";
  }
  if (response.status >= 500) {
    return "The sync server is having trouble. Try again shortly.";
  }
  return body?.error ? String(body.error) : `Sync failed (${response.status}).`;
}

export async function pullDoc(config) {
  const id = await syncIdFor(config.code);
  const { response, body } = await request(`${config.server}/api/sync`, {
    headers: { "x-weeklist-id": id },
  });

  if (!response.ok) throw new Error(describeFailure(response, body));

  const version = Number(body?.version) || 0;
  if (!body?.data) return { version, tasks: null };

  const tasks = await decryptDoc(body.data, config.code);
  return { version, tasks };
}

export async function pushDoc(config, baseVersion, data) {
  const id = await syncIdFor(config.code);
  const { response, body } = await request(`${config.server}/api/sync`, {
    method: "PUT",
    body: JSON.stringify({
      id,
      baseVersion,
      data,
    }),
  });

  if (body?.conflict) {
    return {
      conflict: true,
      version: Number(body?.version) || 0,
      data: body?.data ?? null,
    };
  }

  // Older deployments of the function used 409 for a stale write.
  if (response.status === 409) {
    return {
      conflict: true,
      version: Number(body?.version) || 0,
      data: body?.data ?? null,
    };
  }

  if (!response.ok) throw new Error(describeFailure(response, body));

  return { ok: true, version: Number(body?.version) || 0 };
}

/**
 * Pulls, merges, and pushes until both sides agree. The server never sees the
 * task text — only ciphertext — so all merging happens here.
 */
export async function syncTasks(config, localTasks) {
  let local = localTasks;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const remote = await pullDoc(config);
    const merged = remote.tasks
      ? mergeTaskSets(local, remote.tasks)
      : local;

    if (remote.tasks && sameTasks(merged, remote.tasks)) {
      return { tasks: merged, version: remote.version };
    }

    const data = await encryptDoc(merged, config.code);
    const result = await pushDoc(config, remote.version, data);

    if (result.ok) return { tasks: merged, version: result.version };

    if (!result.conflict) {
      throw new Error("Sync failed.");
    }

    if (result.data) {
      const conflictTasks = await decryptDoc(result.data, config.code);
      local = mergeTaskSets(merged, conflictTasks);
    } else {
      local = merged;
    }
  }

  throw new Error("Sync is busy. Try again in a moment.");
}

