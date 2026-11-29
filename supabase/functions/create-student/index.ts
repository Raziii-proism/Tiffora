import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey, apikey",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed" },
      405
    );
  }

  try {
    const authHeader = req.headers.get("Authorization");

    const token = authHeader
      ?.replace(/^Bearer\s+/i, "")
      ?.trim();

    if (!token) {
      return jsonResponse(
        {
          error: "Authentication required. Please sign in again.",
        },
        401
      );
    }

    const {
      email,
      password,
      fullName,
      hostelId,
      phone = "",
      isAlumni = false,
      attendanceDates = [],
    } = await req.json();

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof fullName !== "string" ||
      typeof hostelId !== "string" ||
      typeof phone !== "string" ||
      typeof isAlumni !== "boolean" ||
      !email.trim() ||
      !password ||
      !fullName.trim()
    ) {
      return jsonResponse(
        { error: "Missing or invalid required fields" },
        400
      );
    }

    if (password.length < 6) {
      return jsonResponse(
        {
          error: "Password must be at least 6 characters",
        },
        400
      );
    }

    if (
      !Array.isArray(attendanceDates) ||
      attendanceDates.length > 366 ||
      attendanceDates.some((date: unknown) => {
        if (
          typeof date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date)
        ) {
          return true;
        }

        const parsed = new Date(
          `${date}T00:00:00.000Z`
        );

        return (
          !Number.isFinite(parsed.getTime()) ||
          parsed.toISOString().slice(0, 10) !== date ||
          date.startsWith("0000-")
        );
      }) ||
      (!isAlumni && attendanceDates.length > 0)
    ) {
      return jsonResponse(
        { error: "Invalid alumni attendance dates" },
        400
      );
    }

    const dates = [
      ...new Set<string>(attendanceDates),
    ];

    const supabaseUrl = Deno.env.get(
      "SUPABASE_URL"
    );

    const serviceRoleKey = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY"
    );

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { error: "Server configuration is incomplete" },
        500
      );
    }

    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await adminClient.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse(
        {
          error: "Invalid or expired session. Please sign in again.",
        },
        401
      );
    }

    // Verify warden permissions

    const {
      data: warden,
      error: wardenError,
    } = await adminClient
      .from("wardens")
      .select("id, hostel_id")
      .eq("id", user.id)
      .eq("hostel_id", hostelId)
      .maybeSingle();

    if (wardenError) {
      console.error(
        "[create-student] Warden lookup failed:",
        wardenError.message
      );

      return jsonResponse(
        { error: "Could not verify warden permissions" },
        500
      );
    }

    if (!warden) {
      return jsonResponse(
        {
          error: "Not authorized to add students to this hostel",
        },
        403
      );
    }

    // Create authentication account

    const {
      data: authData,
      error: createError,
    } = await adminClient.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true,
    });

    if (createError || !authData.user) {
      return jsonResponse(
        {
          error:
            createError?.message ||
            "Could not create student account",
        },
        400
      );
    }

    const studentUserId = authData.user.id;

    let registrationError: {
      message: string;
    } | null = null;

    // Register Alumni account

    if (isAlumni) {
      const { error } = await adminClient.rpc(
        "register_alumni_with_attendance",
        {
          p_student_id: studentUserId,
          p_hostel_id: hostelId,
          p_warden_id: user.id,
          p_full_name: fullName.trim(),
          p_dates: dates,
        }
      );

      registrationError = error;

      // Save optional phone number

      if (!registrationError && phone.trim()) {
        const { error: phoneError } =
          await adminClient
            .from("students")
            .update({
              phone: phone.trim(),
            })
            .eq("id", studentUserId)
            .eq("hostel_id", hostelId);

        registrationError = phoneError;
      }
    } else {
      // Register permanent student

      const { error } = await adminClient
        .from("students")
        .insert({
          id: studentUserId,
          hostel_id: hostelId,
          full_name: fullName.trim(),
          ...(phone.trim()
            ? { phone: phone.trim() }
            : {}),
        });

      registrationError = error;
    }

    // Roll back failed registration

    if (registrationError) {
      const { error: rollbackError } =
        await adminClient.auth.admin.deleteUser(
          studentUserId
        );

      if (rollbackError) {
        console.error(
          "[create-student] Rollback failed:",
          rollbackError.message
        );

        return jsonResponse(
          {
            error:
              "Registration failed and cleanup was incomplete. Ask the administrator to check the account before retrying.",
          },
          500
        );
      }

      return jsonResponse(
        {
          error: registrationError.message,
        },
        400
      );
    }

    // Successful registration

    return jsonResponse({
      success: true,
      message: isAlumni
        ? "Alumni created successfully"
        : "Student created successfully",
      studentId: studentUserId,
      isAlumni,
    });
  } catch (err) {
    console.error(
      "[create-student] Unexpected error:",
      err instanceof Error
        ? err.message
        : "Unknown error"
    );

    return jsonResponse(
      {
        error: "An unexpected server error occurred",
      },
      500
    );
  }
});