import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { createResponder, getBearerToken } from "../_shared/http.ts";
import { isWithinLimits } from "../_shared/rateLimit.ts";
import { generateQuestions, MAX_CONTENT_LENGTH, ReflectionError } from "../_shared/reflection.ts";

const { preflight, json } = createResponder("POST");

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const token = getBearerToken(req);
    if (!token) return json({ error: "Unauthorized" }, 401);

    const admin = createAdminClient();
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return json({ error: "Unauthorized" }, 401);

    const { content, mood, track } = await req.json();
    if (!content || typeof content !== "string") {
      return json({ error: "Journal content is required" }, 400);
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      return json({ error: "Journal content is too long" }, 400);
    }

    const allowed = await isWithinLimits(admin, [
      { bucket: `reflection:user:${user.id}:hour`, max: 30, windowSeconds: HOUR },
      { bucket: `reflection:user:${user.id}:day`, max: 100, windowSeconds: DAY },
    ]);
    if (!allowed) {
      return json({ error: "You've asked for a lot of questions. Please try again later." }, 429);
    }

    return json({ reflectionQuestions: await generateQuestions({ content, mood, track }) });
  } catch (error) {
    if (error instanceof ReflectionError) return json({ error: error.message }, error.status);
    console.error("generate-reflection error:", error instanceof Error ? error.message : error);
    return json({ error: "Failed to generate reflection question" }, 500);
  }
});
