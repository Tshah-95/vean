// Serves one film: the editor, the bare stage the exporter pictures, and the film's own files.
import { existsSync } from "node:fs";
import { normalize } from "node:path";
import page from "./editor/index.html";
import type { Project } from "./project";

// What Remotion's own renderer sets on the page before a bundle runs.
const BEFORE = `<script>
window.process ??= {}; window.process.env ??= {}; window.process.env.NODE_ENV = "production";
Object.assign(window, { remotion_puppeteerTimeout: 120000, remotion_isMainTab: true, remotion_inputProps: "{}",
  remotion_envVariables: "{}", remotion_initialFrame: 0, remotion_attempt: 1, remotion_proxyPort: 0,
  remotion_audioEnabled: false, remotion_videoEnabled: true, remotion_logLevel: "error" });
window.remotion_broadcastChannel = new BroadcastChannel("remotion-video-frame-extraction");
</script>`;

export function serve(project: Project, { port = 0, hostname = "127.0.0.1" } = {}) {
  const file = async (request: Request) => {
    const asked = decodeURIComponent(new URL(request.url).pathname);
    const path = project.path(normalize(asked));
    if (!path.startsWith(project.path("/")) || !existsSync(path))
      return new Response("Not here", { status: 404 });
    if (asked === "/remotion/index.html") {
      const html = await Bun.file(path).text();
      return new Response(html.replace("<head>", `<head>${BEFORE}`), {
        headers: { "content-type": "text/html" },
      });
    }
    return new Response(Bun.file(path), { headers: { "cache-control": "no-cache" } });
  };
  const answer = async (work: () => Promise<unknown>) => {
    try {
      return Response.json(await work());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return Response.json({ error: message }, { status: 409 });
    }
  };
  return Bun.serve({
    port,
    hostname,
    idleTimeout: 60,
    development: { hmr: false },
    routes: {
      "/": page,
      "/stage": page,
      "/api/material": () => answer(() => project.material()),
      "/api/shot": {
        GET: () => answer(() => project.load()),
        POST: (request: Request) =>
          answer(async () => {
            const { shot, version, undo } = await request.json();
            return undo ? project.undo() : project.save(shot, "you", version);
          }),
      },
      "/style.css": () =>
        existsSync(project.path("style.css"))
          ? new Response(Bun.file(project.path("style.css")))
          : new Response("", { headers: { "content-type": "text/css" } }),
      "/captures/*": file,
      "/footage/*": file,
      "/remotion/*": file,
      "/files/*": file,
    },
  });
}
