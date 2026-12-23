import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { drawing } from "../draw/remotion";
import { type Material, Stage } from "../draw/stage";
import { solveWith } from "../looks";
import type { Saved } from "../project";
import type { Shot } from "../shot";
import { Editor } from "./editor";

declare global {
  interface Window {
    showAt?: (t: number) => Promise<void>;
  }
}

/** The stage alone, for the exporter: it calls `showAt` for each frame and waits for the picture. */
function Bare({ shot, material }: { shot: Shot; material: Material }) {
  const solved = useMemo(() => solveWith(shot, material), [shot, material]);
  const [t, setT] = useState(0);
  useEffect(() => {
    window.showAt = async (next) => {
      flushSync(() => setT(next));
      await Promise.all(drawing.values());
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
    };
  }, []);
  return <Stage shot={shot} solved={solved} material={material} t={t} />;
}

// The film's own fonts and colors, after the editor's.
const style = Object.assign(document.createElement("link"), {
  rel: "stylesheet",
  href: "/style.css",
});
document.head.append(style);

const read = <T,>(path: string) => fetch(path).then((r) => r.json() as Promise<T>);
const [saved, material] = await Promise.all([
  read<Saved>("/api/shot"),
  read<Material>("/api/material"),
]);
const bare = location.pathname === "/stage";
document.body.classList.toggle("bare", bare);
createRoot(document.getElementById("root") as HTMLElement).render(
  bare ? (
    <Bare shot={saved.shot} material={material} />
  ) : (
    <Editor first={saved} material={material} />
  ),
);
