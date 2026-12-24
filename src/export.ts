// Pictures the stage in headless Chrome, several tabs at once, and hands the frames to ffmpeg.
import { type Size, withChrome } from "./chrome";
import { lookAt, solveWith, sounds } from "./looks";
import type { Project } from "./project";
import { serve } from "./server";
import { things } from "./styles";

/** Frames drawn and thrown away before a tab's own. */
const RUN_UP = 20;

async function draw(
  project: Project,
  times: number[],
  size: Size,
  tabs: number,
  each: (png: Buffer) => Promise<unknown>,
  /** Moments to pass through before one of them, when the ones asked for are not in a row. */
  toward: (t: number) => number[] = () => [],
) {
  const server = serve(project);
  try {
    await withChrome(size, async (newTab) => {
      const ready = await Promise.all(
        Array.from({ length: Math.min(tabs, times.length) }, async () => {
          const tab = await newTab();
          await tab.open(`http://127.0.0.1:${server.port}/stage`);
          await tab.until("typeof window.showAt === 'function'", "the stage", 20);
          return async (t: number) => {
            await tab.run(`window.showAt(${t})`);
            return tab.picture();
          };
        }),
      );
      // Each tab takes a run of frames in order, which a map or a simulation needs, and they are
      // handed over in the film's order.
      const run = Math.ceil(times.length / ready.length);
      const drawn = new Map<number, Buffer>();
      let next = 0;
      let handing = Promise.resolve();
      const hand = () => {
        handing = handing.then(async () => {
          for (let png = drawn.get(next); png; png = drawn.get(next)) {
            drawn.delete(next++);
            await each(png);
          }
        });
        return handing;
      };
      await Promise.all(
        ready.map(async (at, k) => {
          // A run-up for tabs that begin partway: a map or a piece loads what it shows by then.
          for (let i = Math.max(0, k * run - RUN_UP); i < Math.min(times.length, k * run); i++)
            await at(times[i]);
          for (let i = k * run; i < Math.min(times.length, (k + 1) * run); i++) {
            for (const t of toward(times[i])) await at(t);
            drawn.set(i, await at(times[i]));
            if (i === next) await hand();
          }
        }),
      );
      await hand();
    });
  } finally {
    server.stop(true);
  }
}

const ffmpeg = (args: string[]) =>
  Bun.spawn(["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", ...args], {
    stdin: "pipe",
    stderr: "inherit",
  });

async function feed(
  encoder: ReturnType<typeof ffmpeg>,
  work: (each: (png: Buffer) => Promise<unknown>) => Promise<void>,
) {
  await work(async (png) => {
    encoder.stdin.write(png);
    await encoder.stdin.flush();
  });
  encoder.stdin.end();
  if (await encoder.exited) throw new Error("ffmpeg could not write the file.");
}

/** Some moments side by side in one picture, for an AI (or a person) to look at. */
export async function look(project: Project, out: string, asked: string[], wide = 540) {
  const { shot } = await project.load();
  const sources = await project.material();
  const solved = solveWith(shot, sources);
  const { scenes, ends } = solved;
  // A scene is pictured as it settles to, just before the next one begins.
  const times = asked.length
    ? asked.map((when) =>
        scenes[when]
          ? scenes[when].end - 0.05
          : Number.isNaN(Number(when))
            ? solveWith({ ...shot, ends: when }, sources).ends
            : Number(when),
      )
    : Object.values(scenes).map(({ end }) => Math.min(end, ends) - 0.05);
  if (!times.length) throw new Error("Say which seconds to look at.");
  const tile = `scale=${wide}:-1,tile=${times.length}x1:padding=8:color=white`;
  // A piece on screen is run up to the moment as the export does, or it is caught half awake.
  const pieces = Object.keys(shot.objects).filter((id) => things(shot)[id].is === "remotion");
  const toward = (t: number) => {
    const looks = lookAt(shot, solved, sources, t);
    if (!pieces.some((id) => looks[id].opacity > 0)) return [];
    const before = Array.from({ length: RUN_UP }, (_, i) => t - (RUN_UP - i) / shot.fps);
    return before.filter((at) => at >= 0);
  };
  await feed(ffmpeg(["-i", "-", "-vf", tile, "-frames:v", "1", out]), (each) =>
    draw(project, times, shot.size, 4, each, toward),
  );
}

export async function film(project: Project, out: string, tabs = 4) {
  const { shot } = await project.load();
  const solved = solveWith(shot, await project.material());
  const frames = Math.round(solved.ends * shot.fps);
  const heard = sounds(shot, solved);
  const mixed = heard.map(({ from, lasts, at }, i) => {
    const ms = Math.round(at * 1000);
    return `[${i + 1}:a]atrim=${from}:${from + lasts},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st=${lasts - 0.12}:d=0.12,adelay=${ms}|${ms}[s${i}]`;
  });
  const sound = heard.length
    ? [
        "-filter_complex",
        `${mixed.join(";")};${heard.map((_, i) => `[s${i}]`).join("")}amix=inputs=${heard.length}:normalize=0,apad[a]`,
        ...[
          "-map",
          "0:v",
          "-map",
          "[a]",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-t",
          String(frames / shot.fps),
        ],
      ]
    : [];
  const encoder = ffmpeg([
    ...["-framerate", String(shot.fps), "-i", "-"],
    ...heard.flatMap(({ clip }) => ["-i", project.path("footage", clip, "sound.wav")]),
    ...sound,
    ...["-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
  ]);
  const times = Array.from({ length: frames }, (_, i) => i / shot.fps);
  await feed(encoder, (each) => draw(project, times, shot.size, tabs, each));
  return frames;
}
