import { auth } from "./firebase";

const API = import.meta.env.VITE_API_URL || "http://localhost:4000/api";

export async function api(path, options = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");
  let token = await user.getIdToken();
  const makeRequest = (t) =>
    fetch(`${API}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${t}`,
        ...(options.headers || {})
      }
    });

  let response = await makeRequest(token);
  if (response.status === 401) {
    token = await user.getIdToken(true);
    response = await makeRequest(token);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}
