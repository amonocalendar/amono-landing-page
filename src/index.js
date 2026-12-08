
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/api/health") {
      return Response.json({
        status: "ok",
        database: Boolean(env.DB)
      });
    }

    // Waitlist submission
    if (url.pathname === "/api/waitlist") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "Method not allowed" },
          { status: 405 }
        );
      }

      try {
        const data = await request.json();

        // Honeypot: ignore automated spam submissions
        if (data.company) {
          return Response.json({ success: true });
        }

        const email = String(data.email || "")
          .trim()
          .toLowerCase();

        const consent = data.email_updates_consent === true;

        if (!email || email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return Response.json(
            { error: "Invalid email address" },
            { status: 400 }
          );
        }

        if (!consent) {
          return Response.json(
            { error: "Consent is required" },
            { status: 400 }
          );
        }

        await env.DB.prepare(
          `INSERT OR IGNORE INTO waitlist
           (email, email_updates_consent)
           VALUES (?, ?)`
        ).bind(email, 1).run();

        return Response.json({ success: true });

      } catch (error) {
        return Response.json(
          { error: "Unable to process submission" },
          { status: 500 }
        );
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json(
        { error: "Not found" },
        { status: 404 }
      );
    }

    return env.ASSETS.fetch(request);
  }
};

