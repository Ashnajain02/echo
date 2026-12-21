export const corsHeaders = (methods: string) => ({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": `${methods}, OPTIONS`,
});

/** Builds a function's CORS preflight reply and its JSON replies. */
export function createResponder(methods: string) {
  const headers = corsHeaders(methods);
  return {
    preflight: () => new Response(null, { status: 204, headers }),
    json: (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...headers, "Content-Type": "application/json" },
      }),
  };
}

/** The request's JSON body, or an empty object if it isn't a JSON object. */
export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

/** Reads the caller's token from the Authorization header. */
export function getBearerToken(req: Request): string {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}
