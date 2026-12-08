export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api")) {
      return Response.json({
        debug: "Worker reached",
        pathname: url.pathname,
        search: url.search,
        method: request.method,
        database: Boolean(env.DB)
      });
    }

    return env.ASSETS.fetch(request);
  }
};
