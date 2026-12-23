// A film is a folder: shot.json, and beside it captures/, footage/, a bundled Remotion project in
// remotion/, and style.css for its fonts and colors. Every change is saved whole and logged in
// words; a save made from an older version is refused, never merged.
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { appendFile, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Clip } from "./draw/footage";
import type { Material } from "./draw/stage";
import { explain } from "./edit";
import type { Recording } from "./recording";
import type { Shot } from "./shot";

type Change = { at: string; by: string; said: string[]; followed: string[]; before: Shot };
export type Saved = { shot: Shot; version: string; changes: Omit<Change, "before">[] };

const versionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);

/** One object, scene or move to a line, so an edit reads as one line in a diff. */
export function print(shot: Shot) {
  const { objects, scenes, moves, ...rest } = shot;
  const lines = (group: object) =>
    Object.entries(group)
      .map(([id, value]) => `    ${JSON.stringify(id)}: ${JSON.stringify(value)}`)
      .join(",\n");
  const head = Object.entries(rest).map(
    ([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`,
  );
  const groups = Object.entries({ objects, scenes, moves })
    .filter(([, group]) => group && Object.keys(group).length)
    .map(([name, group]) => `  "${name}": {\n${lines(group as object)}\n  }`);
  return `{\n${head.join("\n")}\n${groups.join(",\n")}\n}\n`;
}

/** A film told in scenes may have no moves of its own. */
const parse = (text: string): Shot => ({ moves: {}, ...JSON.parse(text) });

export class Project {
  constructor(readonly folder: string) {}
  path(...parts: string[]) {
    return join(this.folder, ...parts);
  }

  async material(): Promise<Material> {
    const read = async <T>(folder: string, ending: string) => {
      if (!existsSync(this.path(folder))) return {} as Record<string, T>;
      const names = readdirSync(this.path(folder), { recursive: true }) as string[];
      const files = names.filter((name) => name.endsWith(ending));
      const all = files.map(async (name) => [
        name.slice(0, -ending.length),
        JSON.parse(await readFile(this.path(folder, name), "utf8")) as T,
      ]);
      return Object.fromEntries(await Promise.all(all)) as Record<string, T>;
    };
    return {
      recordings: await read<Recording>("captures", ".json"),
      clips: await read<Clip>("footage", "/clip.json"),
    };
  }

  private async log(): Promise<Change[]> {
    const text = await readFile(this.path("changes.jsonl"), "utf8").catch(() => "");
    const lines = text.split("\n").filter(Boolean);
    return lines.map((line) => JSON.parse(line));
  }

  async load(): Promise<Saved> {
    if (!existsSync(this.path("shot.json")))
      throw new Error(`There is no shot.json in ${this.folder}.`);
    const text = await readFile(this.path("shot.json"), "utf8");
    const changes = (await this.log()).map(({ before: _, ...change }) => change).reverse();
    const shot = parse(text);
    for (const [id, thing] of Object.entries(shot.objects)) {
      // A composition fills the frame, so it need not say where it is.
      if (thing.is === "remotion") {
        thing.at ??= { x: shot.size.w / 2, y: shot.size.h / 2 };
        thing.size ??= shot.size;
      }
      if (!thing.at) throw new Error(`"${id}" does not say where it is: give it an "at".`);
    }
    return { shot, version: versionOf(text), changes: changes.slice(0, 30) };
  }

  async save(next: Shot, by: string, version?: string) {
    const text = await readFile(this.path("shot.json"), "utf8");
    if (version && version !== versionOf(text))
      throw new Error("The shot changed since you opened it.");
    const before = parse(text);
    // Explaining solves both versions, so an edit that makes no sense is refused here.
    const words = explain(before, next, await this.material());
    if (words.said.length) {
      await writeFile(this.path("shot.json.new"), print(next));
      await rename(this.path("shot.json.new"), this.path("shot.json"));
      const line = { at: new Date().toISOString(), by, ...words, before };
      await appendFile(this.path("changes.jsonl"), `${JSON.stringify(line)}\n`);
    }
    return this.load();
  }

  /** Takes back the newest change. */
  async undo() {
    const changes = await this.log();
    const newest = changes.pop();
    if (newest) {
      await writeFile(this.path("shot.json"), print(newest.before));
      const left = changes.map((change) => `${JSON.stringify(change)}\n`).join("");
      await writeFile(this.path("changes.jsonl"), left);
    }
    return this.load();
  }
}
