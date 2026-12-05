import { connectLambda, getStore } from "@netlify/blobs";

/**
 * Tiny encrypted-sync relay.
 *
 * The client derives an AES-GCM key from the sync code and uploads only
 * ciphertext. It addresses its blob with a separate SHA-256 id, so this
 * function never sees the code or the task text. The blob ETag is used as an
 * optimistic lock so two devices cannot silently overwrite each other.
 */

const STORE_NAME = "weeklist-sync";
const MAX_BODY_BYTES = 512 * 1024;
const ID_RE = /^[a-f0-9]{64}$/;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, PUT, OPTIONS",
  "access-control-allow-headers": "content-type, x-weeklist-id",
  "access-control-max-age": "86400",
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...CORS,
    },
    body: JSON.stringify(body),
  };
}

function normalizeId(value) {
  return String(value ?? "").toLowerCase();
}

function isEncryptedData(data) {
  return (
    data !== null &&
    typeof data === "object" &&
    data.v === 1 &&
    typeof data.iv === "string" &&
    typeof data.ct === "string" &&
    data.iv.length > 0 &&
    data.iv.length <= 64
  );
}

function readVersion(entry) {
  return entry ? Number(entry.metadata?.version) || 0 : 0;
}

export function createHandler(store) {
  return async function handler(event) {
    const method = event.httpMethod ?? "GET";

    if (method === "OPTIONS") {
      return { statusCode: 204, headers: CORS, body: "" };
    }

    if (method === "GET") {
      const headers = event.headers ?? {};
      const id = normalizeId(
        headers["x-weeklist-id"] ?? headers["X-Weeklist-Id"] ?? "",
      );
      if (!ID_RE.test(id)) return json(400, { error: "invalid_id" });

      const entry = await store.getWithMetadata(id, {
        type: "json",
      });

      if (!entry) return json(200, { version: 0, data: null });

      return json(200, {
        version: readVersion(entry),
        data: entry.data,
      });
    }

    if (method === "PUT") {
      const body = event.body ?? "";
      if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
        return json(413, { error: "too_large" });
      }

      let payload;
      try {
        payload = JSON.parse(body || "{}");
      } catch {
        return json(400, { error: "invalid_json" });
      }

      const id = normalizeId(payload.id);
      if (!ID_RE.test(id)) return json(400, { error: "invalid_id" });
      if (!isEncryptedData(payload.data)) {
        return json(400, { error: "invalid_data" });
      }

      if (
        Buffer.byteLength(JSON.stringify(payload.data), "utf8") >
        MAX_BODY_BYTES
      ) {
        return json(413, { error: "too_large" });
      }

      const baseVersion = Number(payload.baseVersion) || 0;
      const key = id;
      const current = await store.getWithMetadata(key, { type: "json" });
      const currentVersion = readVersion(current);

      if (baseVersion !== currentVersion) {
        // A 200 with `conflict` keeps the browser console clean; the client
        // merges the returned document and retries.
        return json(200, {
          conflict: true,
          version: currentVersion,
          data: current?.data ?? null,
        });
      }

      const version = currentVersion + 1;
      const options = current
        ? { metadata: { version }, onlyIfMatch: current.etag }
        : { metadata: { version }, onlyIfNew: true };

      const result = await store.setJSON(key, payload.data, options);

      if (!result?.modified) {
        const latest = await store.getWithMetadata(key, { type: "json" });
        return json(200, {
          conflict: true,
          version: readVersion(latest),
          data: latest?.data ?? null,
        });
      }

      return json(200, { version });
    }

    return json(405, { error: "method_not_allowed" });
  };
}

let defaultStore;

export const handler = (event) => {
  // Classic (Lambda-compatible) functions do not receive the Blobs context
  // automatically, so it has to be read from the invocation before getStore().
  connectLambda(event);

  if (!defaultStore) defaultStore = getStore({ name: STORE_NAME });
  return createHandler(defaultStore)(event);
};
