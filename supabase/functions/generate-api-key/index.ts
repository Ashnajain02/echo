import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { sha256Hex } from "../_shared/hash.ts";
import { createResponder, getBearerToken } from "../_shared/http.ts";

const { preflight, json } = createResponder("POST, DELETE");

function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST" && req.method !== "DELETE") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const token = getBearerToken(req);
    if (!token) return json({ error: "Unauthorized" }, 401);

    const admin = createAdminClient();
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return json({ error: "Unauthorized" }, 401);

    if (req.method === "DELETE") {
      const { error } = await admin.from("api_keys").delete().eq("user_id", user.id);
      if (error) throw error;
      return json({ success: true });
    }

    // One statement, so the old key keeps working if saving the new one fails.
    const rawKey = generateToken();
    const now = new Date().toISOString();
    const { error } = await admin.from("api_keys").upsert(
      {
        user_id: user.id,
        key_hash: await sha256Hex(rawKey),
        created_at: now,
        last_used_at: null,
        rate_limit_count: 0,
        rate_limit_reset_at: now,
      },
      { onConflict: "user_id" },
    );
    if (error) throw error;

    // The only time the key itself is visible.
    return json({ key: `echo_${rawKey}` });
  } catch (error) {
    console.error("generate-api-key error:", error);
    const action = req.method === "DELETE" ? "revoke" : "generate";
    return json({ error: `Failed to ${action} API key` }, 500);
  }
});
