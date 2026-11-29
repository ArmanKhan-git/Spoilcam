// Backend base URL. Set VITE_API_URL in Vercel (e.g. https://spoilcheck-api.onrender.com).
// If the page is served by the backend itself (Frontend/dist), same-origin "" works.
const envUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
export const API_URL = envUrl || (import.meta.env.DEV ? "http://127.0.0.1:8000" : "");

async function parse(r) {
  let data = null;
  try {
    data = await r.json();
  } catch {
    /* not JSON */
  }
  if (!r.ok) {
    const detail = data && data.detail;
    const msg = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((d) => d.msg).join(", ") : null;
    throw new Error(msg || `Server error (${r.status})`);
  }
  return data;
}

export async function getHealth(signal) {
  const r = await fetch(`${API_URL}/api/health`, { signal, cache: "no-store" });
  return parse(r);
}

export async function getSample(label) {
  const r = await fetch(`${API_URL}/api/sample${label ? `?label=${encodeURIComponent(label)}` : ""}`);
  return parse(r);
}

export async function fetchFile(url, name) {
  const r = await fetch(`${API_URL}${url}`);
  if (!r.ok) throw new Error(`Could not load ${name}`);
  return new File([await r.blob()], name, { type: "image/jpeg" });
}

export async function predict(formData) {
  let r;
  try {
    r = await fetch(`${API_URL}/api/predict`, { method: "POST", body: formData });
  } catch {
    throw new Error("Cannot reach the server. It may be waking up, try again in a few seconds.");
  }
  return parse(r);
}
