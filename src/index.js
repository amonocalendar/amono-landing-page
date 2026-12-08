const FOUNDING_CAP = 450;

const ALLOWED_ORIGINS = new Set([
  "https://amono.netlify.app"
]);

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400"
  });

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }

  return headers;
}

function json(request, data, status = 200) {
  const headers = corsHeaders(request);
  headers.set("Cache-Control", "no-store");

  return new Response(JSON.stringify(data), {
    status,
    headers: new Headers([
      ...headers.entries(),
      ["Content-Type", "application/json; charset=utf-8"]
    ])
  });
}

async function getAvailability(db) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS count FROM waitlist WHERE email_updates_consent = 1"
  ).first();

  const count = Math.min(FOUNDING_CAP, Number(row?.count || 0));

  return {
    count,
    capacity: FOUNDING_CAP,
    spotsRemaining: Math.max(0, FOUNDING_CAP - count)
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request)
      });
    }

    if (url.pathname === "/api/health") {
      return json(request, {
        status: "ok",
        database: Boolean(env.DB)
      });
    }

    if (url.pathname === "/api/stats") {
      if (request.method !== "GET") {
        return json(request, { error: "Method not allowed" }, 405);
      }

      try {
        const availability = await getAvailability(env.DB);
        return json(request, availability);
      } catch (error) {
        return json(request, {
          error: "Unable to retrieve founding availability"
        }, 500);
      }
    }

    if (url.pathname === "/api/waitlist") {
      if (request.method !== "POST") {
        return json(request, { error: "Method not allowed" }, 405);
      }

      try {
        const data = await request.json();

        if (data.company) {
          return json(request, { success: true, spam: true });
        }

        const email = String(data.email || "").trim().toLowerCase();
        const consent = data.email_updates_consent === true;

        if (
          !email ||
          email.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
          return json(request, {
            error: "Please enter a valid email address."
          }, 400);
        }

        if (!consent) {
          return json(request, {
            error: "Consent is required."
          }, 400);
        }

        const existing = await env.DB.prepare(
          "SELECT email FROM waitlist WHERE email = ? LIMIT 1"
        ).bind(email).first();

        if (existing) {
          const availability = await getAvailability(env.DB);

          return json(request, {
            success: true,
            alreadyRegistered: true,
            ...availability
          });
        }

        const insertResult = await env.DB.prepare(
          `INSERT INTO waitlist (email, email_updates_consent)
           SELECT ?, 1
           WHERE (
             SELECT COUNT(*)
             FROM waitlist
             WHERE email_updates_consent = 1
           ) < ?
           ON CONFLICT(email) DO NOTHING`
        ).bind(email, FOUNDING_CAP).run();

        const changes = Number(insertResult?.meta?.changes || 0);
        const availability = await getAvailability(env.DB);

        if (changes > 0) {
          return json(request, {
            success: true,
            alreadyRegistered: false,
            ...availability
          });
        }

        const nowExisting = await env.DB.prepare(
          "SELECT email FROM waitlist WHERE email = ? LIMIT 1"
        ).bind(email).first();

        if (nowExisting) {
          return json(request, {
            success: true,
            alreadyRegistered: true,
            ...availability
          });
        }

        return json(request, {
          success: false,
          full: true,
          error: "The 450 founding places have now been claimed.",
          ...availability
        }, 409);

      } catch (error) {
        return json(request, {
          error: "Unable to process your registration. Please try again."
        }, 500);
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return json(request, { error: "Not found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
