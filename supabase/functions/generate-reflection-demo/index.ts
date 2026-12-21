import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { createResponder, readJsonBody } from "../_shared/http.ts";
import { getCallerId, isWithinLimits } from "../_shared/rateLimit.ts";
import { generateQuestions, ReflectionError } from "../_shared/reflection.ts";

/**
 * Reflection questions for the sample entry on the landing page. Anyone can
 * call this, and every call costs money, so it's limited per visitor and in
 * total.
 */
const { preflight, json } = createResponder("POST");

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { content, mood, track } = await readJsonBody(req);
    if (!content || typeof content !== "string") {
      return json({ error: "Journal content is required" }, 400);
    }

    const allowed = await isWithinLimits(createAdminClient(), [
      { bucket: `reflection-demo:caller:${await getCallerId(req)}`, max: 10, windowSeconds: HOUR },
      { bucket: "reflection-demo:everyone", max: 500, windowSeconds: DAY },
    ], { refuseIfBroken: true });
    if (!allowed) {
      return json({ error: "The demo is busy. Sign up to keep reflecting, or try again later." }, 429);
    }

    return json({ reflectionQuestions: await generateQuestions({ content, mood, track }) });
  } catch (error) {
    if (error instanceof ReflectionError) return json({ error: error.message }, error.status);
    console.error("generate-reflection-demo error:", error instanceof Error ? error.message : error);
    return json({ error: "Failed to generate reflection question" }, 500);
  }
});
