// Brings a stretch of a video into the film: its frames, its sound, and what they are.
import { mkdir, writeFile } from "node:fs/promises";
import type { Project } from "./project";

const run = (args: string[]) => {
  const done = Bun.spawnSync(args);
  if (done.exitCode) throw new Error(done.stderr.toString().trim() || `${args[0]} failed`);
  return done.stdout.toString();
};

/** `cutout` is a video of the same stretch with everything but the person transparent. */
export async function clip(
  project: Project,
  name: string,
  video: string,
  from: number,
  lasts: number,
  cutout?: string,
) {
  const folder = project.path("footage", name);
  await mkdir(folder, { recursive: true });
  const fps = 30;
  const cut = ["-ss", String(from), "-t", String(lasts), "-i", video];
  const quiet = ["ffmpeg", "-v", "error", "-y"];
  run([...quiet, ...cut, "-vf", `fps=${fps}`, "-q:v", "2", `${folder}/b-%04d.jpg`]);
  run([
    ...quiet,
    ...cut,
    "-vn",
    "-ac",
    "2",
    "-ar",
    "48000",
    "-af",
    "loudnorm=I=-16:TP=-1.5",
    `${folder}/sound.wav`,
  ]);
  if (cutout)
    run([...quiet, "-i", cutout, "-vf", `fps=${fps}`, "-pix_fmt", "rgba", `${folder}/f-%04d.png`]);
  const [w, h] = run([
    "ffprobe",
    "-v",
    "error",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    `${folder}/b-0001.jpg`,
  ])
    .split(",")
    .map(Number);
  const count = (glob: string) => [...new Bun.Glob(glob).scanSync(folder)].length;
  const made = { w, h, fps, frames: count("b-*.jpg"), cutout: count("f-*.png") };
  await writeFile(`${folder}/clip.json`, `${JSON.stringify(made)}\n`);
  return made;
}
