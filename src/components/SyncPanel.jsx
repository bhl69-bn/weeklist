import { useEffect, useRef, useState } from "react";
import {
  Check,
  CopySimple,
  LinkSimple,
  LockSimple,
  X,
} from "@phosphor-icons/react";
import {
  buildInviteLink,
  defaultServer,
  formatCode,
  generateSyncCode,
  isNativeApp,
  isValidCode,
  normalizeCode,
  normalizeServer,
} from "../lib/sync";

function relativeTime(timestamp, now) {
  if (!timestamp) return "Not synced yet";

  const diff = Math.max(0, now - timestamp);
  if (diff < 45000) return "Synced just now";

  const minutes = Math.round(diff / 60000);
  if (minutes < 60) return `Synced ${minutes} min ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Synced ${hours} ${hours === 1 ? "hour" : "hours"} ago`;

  return `Synced ${new Date(timestamp).toLocaleDateString()}`;
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

function StatusLine({ status, lastSyncedAt, error, now }) {
  const label = {
    idle: "Waiting to sync",
    syncing: "Syncing…",
    synced: relativeTime(lastSyncedAt, now),
    offline: "Offline — will retry when you reconnect",
    error: error || "Sync failed",
  }[status];

  return (
    <p className={`sync-status-line is-${status}`}>
      <span className="sync-dot" aria-hidden="true" />
      {label}
    </p>
  );
}

export default function SyncPanel({
  open,
  config,
  status,
  lastSyncedAt,
  error,
  onClose,
  onConnect,
  onDisable,
  onSyncNow,
}) {
  const [server, setServer] = useState("");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(null);
  const [localError, setLocalError] = useState("");
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const native = isNativeApp();

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    setServer(config?.server ?? defaultServer());
    setCode(config ? formatCode(config.code) : "");
    setLocalError("");
    setCopied(null);
    setConfirmingOff(false);
    setNow(Date.now());

    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      dialogRef.current
        ?.querySelector("input, button:not(.sync-close)")
        ?.focus();
    }, 40);

    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    const ticker = window.setInterval(() => setNow(Date.now()), 30000);

    return () => {
      window.clearTimeout(focusTimer);
      window.clearInterval(ticker);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, config]);

  if (!open) return null;

  async function handleCopy(value, key) {
    const ok = await copyText(value);
    if (ok) {
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1800);
    } else {
      setLocalError("Could not copy. Select the text and copy it manually.");
    }
  }

  function resolvedServer() {
    return normalizeServer(server || defaultServer());
  }

  function createCode() {
    const target = resolvedServer();
    if (!target) {
      setLocalError(
        native
          ? "Add your Netlify site URL first, for example https://your-site.netlify.app."
          : "This page needs a public URL. Open Weeklist from your deployed site.",
      );
      return;
    }

    const nextCode = generateSyncCode();
    setCode(formatCode(nextCode));
    setLocalError("");
    onConnect({ server: target, code: nextCode });
  }

  function connect() {
    const target = resolvedServer();
    const clean = normalizeCode(code);

    if (!target) {
      setLocalError(
        "Add the URL of your deployed Weeklist site, for example https://your-site.netlify.app.",
      );
      return;
    }
    if (!isValidCode(clean)) {
      setLocalError("That code looks incomplete. It has 16 characters.");
      return;
    }

    setLocalError("");
    onConnect({ server: target, code: clean });
  }

  function saveServer() {
    if (!config) return;
    const target = resolvedServer();
    if (!target) {
      setLocalError("That does not look like a valid URL.");
      return;
    }
    setLocalError("");
    onConnect({ server: target, code: config.code });
  }

  const connected = Boolean(config);
  const inviteLink = connected ? buildInviteLink(config) : "";

  return (
    <div
      className="sync-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="sync-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-title"
      >
        <header className="sync-head">
          <h2 id="sync-title">Sync across devices</h2>
          <button
            type="button"
            className="icon-btn sync-close"
            onClick={onClose}
            aria-label="Close sync settings"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </header>

        {connected ? (
          <>
            <p className="sync-lede">
              Your phone and laptop share one list. Tasks are encrypted on this
              device before they are uploaded.
            </p>

            <StatusLine
              status={status}
              lastSyncedAt={lastSyncedAt}
              error={error}
              now={now}
            />

            <div className="field">
              <span className="field-label">Sync code</span>
              <div className="sync-code-row">
                <code className="sync-code">{formatCode(config.code)}</code>
                <button
                  type="button"
                  className="icon-btn sync-copy"
                  onClick={() =>
                    handleCopy(formatCode(config.code), "code")
                  }
                  aria-label="Copy sync code"
                  title="Copy sync code"
                >
                  {copied === "code" ? (
                    <Check size={17} weight="bold" aria-hidden="true" />
                  ) : (
                    <CopySimple size={17} aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="sync-hint">
                Enter this code on your other device, or send yourself the
                invite link below.
              </p>
            </div>

            <div className="sync-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleCopy(inviteLink, "link")}
              >
                {copied === "link" ? (
                  <Check size={16} weight="bold" aria-hidden="true" />
                ) : (
                  <LinkSimple size={16} weight="bold" aria-hidden="true" />
                )}
                {copied === "link" ? "Link copied" : "Copy invite link"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onSyncNow()}
                disabled={status === "syncing"}
              >
                {status === "syncing" ? "Syncing…" : "Sync now"}
              </button>
            </div>

            {localError && <p className="sync-error">{localError}</p>}

            <details className="sync-advanced">
              <summary>Server and options</summary>
              <div className="field">
                <label className="field-label" htmlFor="sync-server">
                  Sync server
                </label>
                <input
                  id="sync-server"
                  className="field-input"
                  value={server}
                  onChange={(event) => setServer(event.target.value)}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  inputMode="url"
                  placeholder="https://your-site.netlify.app"
                />
              </div>
              <button type="button" className="btn btn-ghost" onClick={saveServer}>
                Save server
              </button>

              <div className="sync-danger">
                {confirmingOff ? (
                  <>
                    <p className="sync-hint">
                      Turn off sync on this device? Your tasks stay saved here.
                    </p>
                    <div className="sync-actions">
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => {
                          setConfirmingOff(false);
                          onDisable();
                        }}
                      >
                        Turn off sync
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setConfirmingOff(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => setConfirmingOff(true)}
                  >
                    Turn off sync on this device
                  </button>
                )}
              </div>
            </details>
          </>
        ) : (
          <>
            <p className="sync-lede">
              Keep the same list on your phone and laptop. Tasks are encrypted
              on this device before they leave it.
            </p>

            {native && (
              <div className="field">
                <label className="field-label" htmlFor="sync-server-setup">
                  Your site URL
                </label>
                <input
                  id="sync-server-setup"
                  className="field-input"
                  value={server}
                  onChange={(event) => setServer(event.target.value)}
                  placeholder="https://your-site.netlify.app"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  inputMode="url"
                />
                <p className="sync-hint">
                  The Android app needs to know where your Weeklist site is
                  hosted. Enter the Netlify address once.
                </p>
              </div>
            )}

            <button type="button" className="btn btn-primary btn-block" onClick={createCode}>
              Create a sync code
            </button>

            <div className="sync-divider">
              <span>or</span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="sync-code-input">
                Paste a sync code
              </label>
              <div className="sync-code-row">
                <input
                  id="sync-code-input"
                  className="field-input sync-code-input"
                  value={code}
                  onChange={(event) => setCode(formatCode(event.target.value))}
                  placeholder="abcd-efgh-jkmn-pqrs"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={connect}
                  disabled={!normalizeCode(code)}
                >
                  Connect
                </button>
              </div>
            </div>

            {!native && (
              <details className="sync-advanced">
                <summary>Use a different server</summary>
                <div className="field">
                  <label className="field-label" htmlFor="sync-server-setup">
                    Sync server
                  </label>
                  <input
                    id="sync-server-setup"
                    className="field-input"
                    value={server}
                    onChange={(event) => setServer(event.target.value)}
                    placeholder="https://your-site.netlify.app"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    inputMode="url"
                  />
                </div>
              </details>
            )}

            {localError && <p className="sync-error">{localError}</p>}
          </>
        )}

        <p className="sync-note">
          <LockSimple size={13} weight="bold" aria-hidden="true" />
          End-to-end encrypted. The server only stores scrambled data, and
          without the code it cannot be opened.
        </p>
      </div>
    </div>
  );
}
