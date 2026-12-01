import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Session",
};

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function base64UrlDecode(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function verifyAdminSession(token: string, secret: string) {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return false;

    const [payload, signature] = parts;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const validSignature = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(signature),
      new TextEncoder().encode(payload)
    );

    if (!validSignature) return false;

    const session = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(payload))
    );

    return (
      typeof session.email === "string" &&
      typeof session.exp === "number" &&
      session.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed." }, 405);
  }

  try {
    const sessionSecret = Deno.env.get("ADMIN_SESSION_SECRET");
    const token = req.headers.get("X-Admin-Session");

    if (
      !sessionSecret ||
      !token ||
      !(await verifyAdminSession(token, sessionSecret))
    ) {
      return response(
        { error: "Admin session expired. Please log in again." },
        403
      );
    }

    const body = await req.json();
    const { action, wardenId } = body;

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return response({ error: "Server configuration is incomplete." }, 500);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    if (action === "list") {
      const [
        { data: wardens, error: wardenError },
        { data: hostels, error: hostelError },
      ] = await Promise.all([
        adminClient
          .from("wardens")
          .select("id, hostel_id, created_at")
          .order("created_at", { ascending: false }),
        adminClient.from("hostels").select("id, name"),
      ]);

      if (wardenError || hostelError) {
        return response(
          { error: wardenError?.message || hostelError?.message },
          500
        );
      }

      const usersById = new Map<string, string>();
      let page = 1;

      while (true) {
        const { data, error } = await adminClient.auth.admin.listUsers({
          page,
          perPage: 1000,
        });

        if (error) {
          return response({ error: error.message }, 500);
        }

        for (const user of data.users) {
          if (user.email) usersById.set(user.id, user.email);
        }

        if (data.users.length < 1000) break;
        page++;
      }

      const hostelNames = new Map(
        (hostels || []).map((hostel) => [hostel.id, hostel.name])
      );

      const result = (wardens || []).map((warden) => ({
        id: warden.id,
        email: usersById.get(warden.id) || "",
        hostel_id: warden.hostel_id,
        hostel_name: hostelNames.get(warden.hostel_id) || "Unknown Hostel",
        created_at: warden.created_at,
      }));

      return response({ success: true, wardens: result });
    }

    if (action === "delete") {
      if (typeof wardenId !== "string" || !wardenId) {
        return response({ error: "Usthad ID is required." }, 400);
      }

      const adminUserId = Deno.env.get("ADMIN_USER_ID");
      if (adminUserId && wardenId === adminUserId) {
        return response({ error: "Cannot delete the admin account." }, 409);
      }

      const { data: warden, error: wardenError } = await adminClient
        .from("wardens")
        .select("id, hostel_id")
        .eq("id", wardenId)
        .maybeSingle();

      if (wardenError) {
        return response({ error: wardenError.message }, 500);
      }

      if (!warden) {
        return response({ error: "Usthad not found." }, 404);
      }

      const { data: studentRow, error: studentCheckError } = await adminClient
        .from("students")
        .select("id")
        .eq("id", wardenId)
        .maybeSingle();

      if (studentCheckError) {
        return response({ error: studentCheckError.message }, 500);
      }

      if (studentRow) {
        const { error: removeWardenError } = await adminClient
          .from("wardens")
          .delete()
          .eq("id", wardenId);

        if (removeWardenError) {
          return response({ error: removeWardenError.message }, 400);
        }

        return response({ success: true, wardenId });
      }

      const { error: deleteUserError } =
        await adminClient.auth.admin.deleteUser(wardenId);

      if (deleteUserError) {
        const isNotFound = deleteUserError.message
          .toLowerCase()
          .includes("not found");

        if (!isNotFound) {
          return response({ error: deleteUserError.message }, 400);
        }

        const { error: removeWardenError } = await adminClient
          .from("wardens")
          .delete()
          .eq("id", wardenId);

        if (removeWardenError) {
          return response({ error: removeWardenError.message }, 400);
        }
      }

      return response({ success: true, wardenId });
    }

    return response({ error: "Invalid action." }, 400);
  } catch (error) {
    console.error("Admin warden management error:", error);
    return response({ error: "An unexpected server error occurred." }, 500);
  }
});
