#!/usr/bin/env bun
import { resolve } from "node:path";
import { capture } from "./capture";
import { check } from "./check";
import { clip } from "./clip";
import { film, look } from "./export";
import { lookAt, solveWith } from "./looks";
import { Project } from "./project";
import { present } from "./scenes";
import { serve } from "./server";
import type { Shot } from "./shot";
import { likes, things } from "./styles";
import { sayWhen, seconds } from "./time";

const HELP = `vean <command> <film folder> ...

  open <film> [--port 4400] [--host 0.0.0.0]   the editor, in your browser
  show <film>                    every style, object and move: when it runs and what it waits on
  at <film> <seconds> [object]   where things are at a moment
  set <film> <path> <value>      change one value: fold.lasts 1.2, button.at.x 600, title.style.color red
  check <film>                   what a viewer would trip on
  changes <film> | undo <film>   what was changed, by whom, in words
  look <film> <out.png> [when]...   those moments side by side: seconds, a scene, or "zoom@40%";
                                 with none, every scene as it settles
  export <film> <out.mp4> [--tabs 4]
  capture <film> [name...] --start <url>   record the app, as captures.json says
  parts <film> [recording]       what the recordings hold that a move can aim at
  clip <film> <name> <video> <from> <seconds> [--cutout <video>]`;

const words = process.argv.slice(2);
const option = (name: string) => {
  const at = words.indexOf(`--${name}`);
  return at < 0 ? undefined : words.splice(at, 2)[1];
};
const [port, hostname, tabs, start, cutout] = ["port", "host", "tabs", "start", "cutout"].map(
  option,
);
const [command, folder, ...rest] = words;
if (!command || !folder) {
  console.log(HELP);
  process.exit(command ? 1 : 0);
}

async function main() {
  const project = new Project(resolve(folder));
  // A film can be recorded for before its shot.json exists.
  if (command === "capture") {
    if (!start) throw new Error("Say where to begin: --start <url>, a page or a sign-in link.");
    for (const { name, recording, faces } of await capture(project, rest, start))
      console.log(
        `${name}: ${Math.round(recording.size.w)} by ${Math.round(recording.size.h)}, ${Object.keys(recording.parts).length} named parts, ${faces.length} fonts`,
      );
    return;
  }
  if (command === "clip") {
    const [name, video, from, lasts] = rest;
    console.log(name, await clip(project, name, video, Number(from), Number(lasts), cutout));
    return;
  }
  const material = await project.material();
  if (command === "parts") {
    for (const [name, { parts }] of Object.entries(material.recordings))
      if (!rest[0] || rest[0] === name)
        for (const [id, part] of Object.entries(parts))
          console.log(`${name}  ${part.kind.padEnd(6)} ${part.label ?? ""} ${id.slice(0, 90)}`);
    return;
  }
  const { shot, changes } = await project.load();
  const solved = solveWith(shot, material);
  const findings = (now: Shot) => {
    const found = check(now, solveWith(now, material), material);
    console.log(
      found.map(({ at, say }) => `! ${seconds(at)} ${say}`).join("\n") || "Nothing to fix.",
    );
  };
  const report = (list: typeof changes) => {
    for (const { by, said, followed } of list) {
      console.log(`${by}: ${said.join(" ")}`);
      if (followed.length) console.log(`  followed on their own: ${followed.join(", ")}`);
    }
  };
  switch (command) {
    case "open": {
      const server = serve(project, { port: Number(port ?? 4400), hostname });
      console.log(`${shot.name}: ${server.url}`);
      return;
    }
    case "show": {
      for (const name of Object.keys(shot.styles ?? {}))
        console.log(`${name}: a style, for ${likes(shot, name).join(", ") || "nothing yet"}`);
      for (const [id, { is, at, says }] of Object.entries(things(shot)))
        console.log(
          `${id}: ${is} at (${at.x}, ${at.y})${says ? `, says ${JSON.stringify(says)}` : ""}`,
        );
      console.log();
      const coming = Object.entries(solved.scenes);
      for (const [id, move] of Object.entries(solved.moves)) {
        const { start, end } = solved.spans[id];
        while (coming.length && coming[0][1].start <= start + 0.02) {
          const [[name, scene]] = coming.splice(0, 1);
          console.log(
            `\n${name}, ${seconds(scene.start)} to ${seconds(scene.end)}: ${Object.keys(present(things(shot), shot.scenes?.[name])).join(", ")}`,
          );
        }
        const why = move.rides
          ? `Part of ${move.rides}`
          : [
              move.start && sayWhen(solved.moves, move.start),
              move.end && sayWhen(solved.moves, move.end, "Ends"),
            ]
              .filter(Boolean)
              .join("; ");
        console.log(
          `${start.toFixed(2).padStart(6)} to ${end.toFixed(2).padStart(5)}  ${id.padEnd(13)} ${move.object} ${move.does}. ${why}.`,
        );
      }
      console.log(`\nEnds at ${seconds(solved.ends)}.`);
      return findings(shot);
    }
    case "at":
      for (const [id, { rect, opacity }] of Object.entries(
        lookAt(shot, solved, material, Number(rest[0])),
      )) {
        if (rest[1] && rest[1] !== id) continue;
        const [x, y, w, h] = [rect.x, rect.y, rect.w, rect.h].map(Math.round);
        console.log(
          opacity > 0.01
            ? `${id}: from (${x}, ${y}), ${w} by ${h}, ${Math.round(opacity * 100)}% visible`
            : `${id}: not visible`,
        );
      }
      return;
    case "set": {
      const [path, ...said] = rest;
      const keys = path.split(".");
      const next = structuredClone(shot);
      type Spot = Record<string, unknown>;
      // A move a scene makes is changed by naming it, though the film has not said a word of it.
      if (solved.moves[keys[0]]) next.moves[keys[0]] ??= {};
      // What an object has from its style becomes its own when part of it is changed.
      const [own, whole] = [next.objects[keys[0]], things(shot)[keys[0]]] as unknown as Spot[];
      if (own && keys[2] && own[keys[1]] === undefined && whole[keys[1]] !== undefined)
        own[keys[1]] = keys[1] === "style" ? {} : structuredClone(whole[keys[1]]);
      const roots = [
        next,
        next.scenes ?? {},
        next.moves,
        next.objects,
        next.styles ?? {},
      ] as unknown as Spot[];
      // The shot may never have said its pace or its end.
      let spot = path === "pace" || path === "ends" ? roots[0] : roots.find((r) => keys[0] in r);
      for (const key of keys.slice(0, -1)) spot = spot?.[key] as Spot | undefined;
      if (!spot) throw new Error(`There is no ${path}. See "vean show".`);
      const text = said.join(" ");
      try {
        spot[keys.at(-1) as string] = JSON.parse(text);
      } catch {
        spot[keys.at(-1) as string] = text;
      }
      const saved = await project.save(next, "AI");
      report(saved.changes.slice(0, 1));
      return findings(saved.shot);
    }
    case "check":
      return findings(shot);
    case "changes":
      return report(changes);
    case "undo":
      await project.undo();
      return console.log("Took back the newest change.");
    case "look":
      await look(project, resolve(rest[0]), rest.slice(1));
      return console.log(resolve(rest[0]));
    case "export": {
      const began = performance.now();
      const frames = await film(project, resolve(rest[0]), Number(tabs ?? 4));
      return console.log(
        `${rest[0]}: ${frames} frames in ${seconds((performance.now() - began) / 1000)}`,
      );
    }
    default:
      console.log(HELP);
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
