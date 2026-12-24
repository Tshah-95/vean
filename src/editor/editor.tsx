// The shot, playing, with handles on the same document an AI edits. Drag a picked object to move
// it, a bar to change how long it waits, a bar's edge to change how long it takes, a scene's edge to
// change how long it holds.
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { check } from "../check";
import { type Material, Stage } from "../draw/stage";
import { hold, place, restOf, shift, stretch } from "../edit";
import { lookAt, solveWith, sounds } from "../looks";
import type { Saved } from "../project";
import { holdOf } from "../scenes";
import type { Shot } from "../shot";
import { things } from "../styles";
import { lastsOf, sayWhen, seconds } from "../time";

type Drag = {
  id: string;
  how: "wait" | "long" | "place" | "hold";
  x: number;
  y: number;
  from: Shot;
};

async function send(body: unknown): Promise<Saved> {
  const response = await fetch("/api/shot", { method: "POST", body: JSON.stringify(body) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

export function Editor({ first, material }: { first: Saved; material: Material }) {
  const [saved, setSaved] = useState(first);
  const [shot, setShot] = useState(first.shot);
  const [t, setT] = useState(0);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState("");
  const [scale, setScale] = useState(0.35);
  const view = useRef<HTMLDivElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const busy = useRef(false);
  const live = useRef(shot);
  live.current = shot;

  const solved = useMemo(() => solveWith(shot, material), [shot, material]);
  const [asked, setPicked] = useState("");
  const findings = useMemo(() => check(shot, solved, material), [shot, solved, material]);
  const take = (next: Saved) => {
    setSaved(next);
    setShot(next.shot);
  };

  useEffect(() => {
    if (!view.current) return;
    const watch = new ResizeObserver(([box]) =>
      setScale(box.contentRect.width / first.shot.size.w),
    );
    watch.observe(view.current);
    return () => watch.disconnect();
  }, [first.shot.size.w]);

  useEffect(() => {
    if (!on) return;
    let request = 0;
    let then = performance.now();
    const step = (now: number) => {
      const passed = (now - then) / 1000;
      then = now;
      setT((at) => (at + passed >= solved.ends ? 0 : at + passed));
      request = requestAnimationFrame(step);
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [on, solved.ends]);

  // An AI's edit to the file shows here within a second or so.
  useEffect(() => {
    const poll = setInterval(async () => {
      if (drag.current || busy.current || document.hidden) return;
      const next: Saved = await fetch("/api/shot").then((r) => r.json());
      if (drag.current || busy.current || next.version === saved.version) return;
      setSaved(next);
      setShot(next.shot);
    }, 1200);
    return () => clearInterval(poll);
  }, [saved.version]);

  // A clip's sound keeps to the picture's clock.
  const voice = useRef<HTMLAudioElement>(null);
  const now = useRef(t);
  now.current = t;
  const heard = sounds(shot, solved).find(({ at, lasts }) => on && t >= at && t < at + lasts);
  const key = heard && `${heard.clip} ${heard.at} ${heard.from}`;
  useEffect(() => {
    const sound = voice.current;
    if (!sound) return;
    if (!heard) return sound.pause();
    sound.src = `/footage/${heard.clip}/sound.wav`;
    sound.currentTime = heard.from + now.current - heard.at;
    void sound.play().catch(() => {});
  }, [key]);

  const store = async (body: unknown) => {
    busy.current = true;
    try {
      take(await send(body));
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      take(await fetch("/api/shot").then((r) => r.json()));
    } finally {
      busy.current = false;
    }
  };
  const grab = (event: PointerEvent, id: string, how: Drag["how"]) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, how, x: event.clientX, y: event.clientY, from: shot };
    if (how === "place") setOn(false);
    else if (how !== "hold") setPicked(id);
  };
  const pull = (event: PointerEvent) => {
    const held = drag.current;
    if (!held) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (held.how === "place") {
      const at = restOf(held.from, held.id, scene);
      const to = { x: at.x + dx / scale, y: at.y + dy / scale };
      return setShot(place(held.from, held.id, to, scene));
    }
    const wide = lane.current?.clientWidth ?? 1;
    const was = solveWith(held.from, material);
    const by = Math.round((dx / wide) * was.ends * 30) / 30;
    if (held.how === "hold")
      return setShot(hold(held.from, held.id, holdOf(held.from, held.id) + by));
    const move = was.moves[held.id];
    // A move held by its end grows from its start, so its handle is on the left.
    const long = lastsOf(held.from, move) + (move.start === undefined ? -by : by);
    setShot(
      held.how === "wait"
        ? shift(held.from, was.moves, held.id, by)
        : stretch(held.from, was.moves, held.id, long),
    );
  };
  const drop = () => {
    const held = drag.current;
    drag.current = null;
    if (held && JSON.stringify(held.from) !== JSON.stringify(live.current))
      void store({ shot: live.current, version: saved.version });
  };
  const handles = { onPointerMove: pull, onPointerUp: drop, onPointerCancel: drop };
  const scrub = (event: PointerEvent) => {
    const box = lane.current?.getBoundingClientRect();
    if (!box) return;
    setOn(false);
    setT(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * solved.ends);
  };

  // In a film of scenes, the moves shown are the ones of the scene on screen.
  const scene = Object.keys(solved.scenes).findLast((name) => t >= solved.scenes[name].start);
  const within = scene && solved.scenes[scene];
  const rows = Object.entries(solved.moves).filter(([id]) => {
    const { start, end } = solved.spans[id];
    if (!within) return true;
    return start >= within.start - 0.02 && start < within.end - 0.02 && end - start > 0.02;
  });
  const picked = rows.some(([id]) => id === asked) ? asked : rows[0]?.[0];
  const chosen = solved.moves[picked];
  const object = chosen && things(shot)[chosen.object];
  const look = chosen && lookAt(shot, solved, material, t)[chosen.object];
  const movable =
    object && look && !on && look.opacity > 0.5 && !["remotion", "pointer"].includes(object.is);
  const left = (at: number) => `${(Math.max(0, at) / solved.ends) * 100}%`;

  return (
    <div className="editor">
      <div>
        <h1>{shot.name}</h1>
        <div ref={view} className="view" style={{ aspectRatio: `${shot.size.w} / ${shot.size.h}` }}>
          <div
            style={{ position: "absolute", transformOrigin: "0 0", transform: `scale(${scale})` }}
          >
            <Stage shot={shot} solved={solved} material={material} t={t} />
          </div>
          {movable ? (
            <button
              type="button"
              className="grab"
              aria-label={`Move ${chosen.object}`}
              style={{
                left: look.rect.x * scale,
                top: look.rect.y * scale,
                width: look.rect.w * scale,
                height: look.rect.h * scale,
              }}
              onPointerDown={(event) => grab(event, chosen.object, "place")}
              {...handles}
            />
          ) : null}
        </div>
        <audio ref={voice} />
        <div className="controls">
          <button type="button" className="main" onClick={() => setOn(!on)}>
            {on ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            disabled={!saved.changes.length}
            onClick={() => store({ undo: true })}
          >
            Undo
          </button>
          <span className="clock">
            {t.toFixed(2)} / {solved.ends.toFixed(2)}s
          </span>
        </div>
      </div>
      <div>
        <div className="card">
          <div
            className="rows"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              scrub(event);
            }}
            onPointerMove={(event) => {
              if (event.buttons && !drag.current) scrub(event);
            }}
          >
            <div ref={lane} className="head">
              <i style={{ left: left(t) }} />
            </div>
            {scene ? (
              <div className="row">
                <span className="label">Scenes</span>
                <span className="lane">
                  {Object.entries(solved.scenes).map(([name, { start, end }]) => (
                    <span key={name}>
                      <button
                        type="button"
                        className={name === scene ? "scene on" : "scene"}
                        title={name}
                        style={{ left: left(start), width: `calc(${left(end)} - ${left(start)})` }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          setOn(false);
                          // As it settles to, which is what its name stands for.
                          setT(end - 0.05);
                        }}
                      >
                        {name}
                      </button>
                      {shot.scenes?.[name].ends ? null : (
                        <span
                          className="edge"
                          style={{ left: `calc(${left(end)} - 8px)` }}
                          onPointerDown={(event) => grab(event, name, "hold")}
                          {...handles}
                        />
                      )}
                    </span>
                  ))}
                </span>
              </div>
            ) : null}
            {rows.map(([id, move]) => {
              const { start, end } = solved.spans[id];
              const fromEnd = move.start === undefined;
              return (
                <div key={id} className={id === picked ? "row picked" : "row"}>
                  <span className="label" title={move.name}>
                    {move.name}
                  </span>
                  <span className="lane">
                    <button
                      type="button"
                      className={move.rides ? "bar part" : "bar"}
                      aria-label={`${move.name}, ${start.toFixed(2)} to ${end.toFixed(2)} seconds`}
                      style={{ left: left(start), width: `calc(${left(end)} - ${left(start)})` }}
                      onPointerDown={(event) => {
                        if (!move.rides) return grab(event, id, "wait");
                        event.stopPropagation();
                        setPicked(id);
                      }}
                      {...handles}
                    />
                    {!move.rides && !(move.start && move.end) ? (
                      <span
                        className="edge"
                        style={{
                          left: `calc(${left(fromEnd ? start : end)} - ${fromEnd ? 4 : 8}px)`,
                        }}
                        onPointerDown={(event) => grab(event, id, "long")}
                        {...handles}
                      />
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
          {chosen ? (
            <p className="about">
              <b>{chosen.name}.</b>{" "}
              {chosen.rides
                ? `Part of “${solved.moves[chosen.rides].name}”, start to end.`
                : `${[
                    chosen.start && sayWhen(solved.moves, chosen.start),
                    chosen.end && sayWhen(solved.moves, chosen.end, "Ends"),
                    !(chosen.start && chosen.end) &&
                      `Takes ${seconds(lastsOf(shot, chosen))}${chosen.every ? ` each, ${seconds(chosen.every)} apart` : ""}`,
                  ]
                    .filter(Boolean)
                    .join(". ")}.`}
            </p>
          ) : null}
        </div>
        {problem || findings.length ? (
          <div className="card">
            <h2>Worth fixing</h2>
            <ul className="list">
              {problem ? <li>{problem}</li> : null}
              {findings.map(({ at, say }) => (
                <li key={`${at}${say}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setOn(false);
                      setT(at);
                    }}
                  >
                    <span className="clock">{at.toFixed(2)}s</span> {say}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {saved.changes.length ? (
          <div className="card">
            <h2>Changes</h2>
            <ol className="list">
              {saved.changes.map((change) => (
                <li key={change.at}>
                  <div className="dim">
                    {change.by}, {new Date(change.at).toLocaleString()}
                  </div>
                  {change.said.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                  {change.followed.length ? (
                    <div className="dim">Followed on their own: {change.followed.join(", ")}</div>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </div>
  );
}
