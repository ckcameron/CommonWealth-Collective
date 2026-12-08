import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? secretKeys.default;
const credflareClientId = Deno.env.get("CREDFLARE_CLIENT_ID")!;
const credflareClientSecret = Deno.env.get("CREDFLARE_CLIENT_SECRET")!;
const credflareProfileId = Number(Deno.env.get("CREDFLARE_PROFILE_ID"));
const allowedOrigins = (Deno.env.get("APP_ORIGIN") ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const jsonHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };

function response(body: unknown, status = 200, origin = "") {
  const headers = new Headers(jsonHeaders);
  if (origin && allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  return new Response(JSON.stringify(body), { status, headers });
}

function normalizeStatus(value: unknown): "pending" | "in_progress" | "completed" | "rejected" | "expired" | "unknown" {
  if (value === "pending" || value === "in_progress" || value === "completed" || value === "rejected" || value === "expired") {
    return value;
  }
  return "unknown";
}

async function credflareRequest(path: string, init: RequestInit = {}) {
  const result = await fetch(`https://api.credflare.net/api/v1${path}`, {
    ...init,
    headers: {
      "X-Client-ID": credflareClientId,
      "X-Client-Secret": credflareClientSecret,
      "Accept": "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const payload = await result.json().catch(() => ({}));
  if (!result.ok || payload?.success === false) {
    // Do not forward provider response bodies: they may contain applicant data.
    throw new Error(`Credflare request failed with HTTP ${result.status}`);
  }
  return payload?.data ?? {};
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.includes(origin)) return new Response(null, { status: 403 });
    const headers = new Headers({
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Max-Age": "86400",
    });
    if (origin) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Vary", "Origin");
    }
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405, origin);
  if (origin && !allowedOrigins.includes(origin)) return response({ error: "Origin not allowed" }, 403);
  if (!supabaseUrl || !serviceRoleKey || !credflareClientId || !credflareClientSecret ||
      !Number.isSafeInteger(credflareProfileId) || credflareProfileId <= 0 || allowedOrigins.length === 0) {
    return response({ error: "Verification service is not configured" }, 503, origin);
  }

  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return response({ error: "Authentication required" }, 401, origin);

  const { data: userResult, error: userError } = await admin.auth.getUser(token);
  const user = userResult?.user;
  if (userError || !user) return response({ error: "Invalid or expired session" }, 401, origin);
  if (!user.email || !user.email_confirmed_at) {
    return response({ error: "Confirm your Supabase account email before starting identity verification" }, 400, origin);
  }

  let body: { action?: string; verification_id?: string };
  try {
    body = await req.json();
  } catch {
    return response({ error: "Expected a JSON request body" }, 400, origin);
  }

  try {
    if (body.action === "start") {
      const { data: activeCase, error: activeCaseError } = await admin
        .from("identity_verifications")
        .select("id, status")
        .eq("user_id", user.id)
        .in("status", ["pending", "in_progress"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (activeCaseError) return response({ error: "Could not check existing verification cases" }, 500, origin);
      if (activeCase) {
        return response({
          error: "An identity verification case is already open. Refresh its status or complete the existing Credflare request before starting another.",
          verification_id: activeCase.id,
          status: activeCase.status,
        }, 409, origin);
      }

      const created = await credflareRequest("/client/verifications", {
        method: "POST",
        body: JSON.stringify({
          target: { type: "email", value: user.email },
          profile_id: credflareProfileId,
          request_type: "both",
        }),
      });
      if (!created.id || !created.verification_url) {
        return response({ error: "Credflare returned an incomplete verification response" }, 502, origin);
      }
      const status = normalizeStatus(created.status);
      const { data: record, error: insertError } = await admin
        .from("identity_verifications")
        .insert({
          user_id: user.id,
          provider: "credflare",
          provider_case_id: String(created.id),
          status,
        })
        .select("id, status, created_at")
        .single();
      if (insertError || !record) {
        // The provider case exists, but its private URL is deliberately not logged.
        return response({ error: "Could not save the verification record; contact support before retrying" }, 500, origin);
      }
      return response({
        verification_id: record.id,
        status: record.status,
        verification_url: created.verification_url,
      }, 201, origin);
    }

    if (body.action === "status" && body.verification_id) {
      const { data: record, error: lookupError } = await admin
        .from("identity_verifications")
        .select("id, provider_case_id, status, created_at, last_checked_at, completed_at")
        .eq("id", body.verification_id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (lookupError || !record) return response({ error: "Verification record not found" }, 404, origin);

      const current = await credflareRequest(
        `/client/verifications/${encodeURIComponent(record.provider_case_id)}`,
      );
      const status = normalizeStatus(current.status);
      const checkedAt = new Date().toISOString();
      const completedAt = status === "completed" ? checkedAt : null;
      const { error: updateError } = await admin
        .from("identity_verifications")
        .update({ status, last_checked_at: checkedAt, completed_at: completedAt })
        .eq("id", record.id)
        .eq("user_id", user.id);
      if (updateError) return response({ error: "Could not update verification status" }, 500, origin);

      return response({ verification_id: record.id, status, last_checked_at: checkedAt }, 200, origin);
    }

    return response({ error: "Unsupported action" }, 400, origin);
  } catch (_error) {
    return response({ error: "Identity verification provider is temporarily unavailable" }, 502, origin);
  }
});
