# VEAN

One timeline for footage, motion graphics and your real product, edited by hand or by an AI.

Video tools ask you to say *when* in frame numbers and *where* in pixels, so changing one thing
means finding everything that depended on it. In VEAN you say what things have to do with each
other:

```json
"form":  { "object": "button",  "does": "appear", "start": "talk(ready).end + 0.2s", "lasts": 0.5 },
"reach": { "object": "pointer", "does": "travel", "to": "panel.save", "end": "form.end + 0.3s", "lasts": 0.7 }
```

Make the button slower and the pointer still arrives as it finishes. Move the panel and the pointer
still finds Save.

Most of a film is simpler than that. You say what is on screen in each moment, and the comings and
goings between them follow:

```json
"scenes": {
  "ask":    { "on": { "question": {} } },
  "cities": { "on": { "table": { "shows": "rows" } } },
  "rent":   { "press": "table.rent", "on": { "table": { "capture": "by-rent", "only": "oslo" } } }
}
```

The question leaves, the table arrives row by row, the pointer comes and presses, the rows travel to
their new order, and every row but Oslo steps back. Those are ordinary moves, so any one of them can
still be changed by name.

## Try it

You need [Bun](https://bun.sh), `ffmpeg`, and a headless Chrome (`bunx playwright install chromium-headless-shell`).

```bash
bun install
bun run hello                                    # the editor, on http://127.0.0.1:4400
bun src/cli.ts export examples/hello hello.mp4   # the film
bun src/cli.ts                                   # every command
```

## A film is a folder

| | |
| --- | --- |
| `shot.json` | The whole film: named objects and the styles they share, the scenes they are in, and moves for anything else |
| `captures.json`, `captures/` | Parts of a running app, recorded as elements and named parts |
| `footage/` | Clips: their frames, their sound, and a person cut out of them if you have one |
| `remotion/` | A bundled Remotion project, used as it is (`remotion bundle --public-path=/remotion/`) |
| `style.css` | The film's fonts and colors |

**Times** are seconds (`1.5s`) or a point on another move: `fold.end + 0.2s`, `zoom@40%`, or a word
someone says, `talk(hello).start`.

**Objects** are `text`, `box`, `pointer`, `footage`, `remotion`, and `app`: a recording of your
product. A recording keeps real type and shapes, so it is sharp at any size, and any named part can
be shown in turn, restyled, aimed at (`panel.save`) or pinned to. Record a second state and it can
`become` it: rows keep their names, so a new ranking is one move.

**A Remotion composition can take its cues from the timeline.** Anywhere in its props,
`{ "when": "rent.end" }` becomes the composition's own frame number at that moment.

How to plan a film, and everything a shot can say, is in [REFERENCE.md](REFERENCE.md). Read it first.

## For an AI

The file is the interface, and the command line answers questions about it:

```bash
vean show film          # every move, when it runs and what it waits on
vean at film 5.2 button # where the button is at 5.2 seconds
vean set film fold.lasts 1.2
vean check film         # clicks that miss, words gone before they are read
vean look film out.png 1.5 5.2 7   # see those moments
vean changes film       # what a person dragged, in words
```

An edit that makes no sense is refused with the reason. The editor picks up a change to the file
within a second or so, and logs every drag as a sentence.

## Where it stands

Early. Chrome draws every frame, and a clip's frames are extracted before you use them. Next is a
native renderer that has to match these frames.

This replaced the first VEAN, an editing core on MLT, in December 2026. That version is kept at the
tag [`vean-1`](https://github.com/Tshah-95/vean/tree/vean-1).

MIT. The version at `vean-1` stays AGPL-3.0.
