// Local persistence with a session-only fallback. Every access is wrapped:
// storage can be blocked, full or missing (private windows, previews).

const KEY = "app01-demo:v1";
// Earlier key, from before the rename. Read once so saved batches carry over.
const LEGACY_KEY = "rozana-demo:v1";
let mode = "local"; // "local" | "session" | "memory"
let memory = null;

function tryGet(storage) {
  try {
    const raw = storage.getItem(KEY) ?? storage.getItem(LEGACY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return undefined; }
}
function trySet(storage, value) {
  try { storage.setItem(KEY, JSON.stringify(value)); return true; } catch { return false; }
}
const local = () => { try { return window.localStorage; } catch { return null; } };
const session = () => { try { return window.sessionStorage; } catch { return null; } };

export function load() {
  const l = local();
  if (l) { const v = tryGet(l); if (v !== undefined) { mode = "local"; return v; } }
  const s = session();
  if (s) { const v = tryGet(s); if (v !== undefined) { mode = "session"; return v; } }
  mode = "memory";
  return memory;
}

/** @returns {"local" | "session" | "memory"} where the state actually landed */
export function save(state) {
  if (mode === "local" && local() && trySet(local(), state)) return "local";
  if (mode !== "memory" && session() && trySet(session(), state)) { mode = "session"; return "session"; }
  mode = "memory";
  memory = JSON.parse(JSON.stringify(state));
  return "memory";
}

export const storageMode = () => mode;
