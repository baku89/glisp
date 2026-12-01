# Glisp Canvas, for an agent

Glisp Canvas is a vector drawing app whose project is a Glisp program. What is on the canvas is what the program comes to, and dragging a handle rewrites a value in the program. These tools read and edit the program that is open in the browser. Each edit is one undo step there.

## Read these before writing code

Glisp is not Clojure or Scheme, and guessing its syntax fails. Call `guide` with a topic first:

| Topic | What it covers |
|---|---|
| `syntax` | The language in a page: calls, vectors, records, let-blocks, names with `=`, functions, types, paths, `@` and `#_`. |
| `canvas` | What a canvas program is, what is drawn, layers, paint, artboards, cards, units, and common shapes. |
| `metadata` | Every `^{...}` key a canvas reads: `label`, `doc`, `icon`, `params`, `min`/`max`, `canvas-at`, `graph-at`, and more. |
| `handles` | Giving a function of the program handles on the canvas (`handles`, `box`), and checking them. |
| `spec-syntax`, `spec-types`, `spec-eval` | The full specification, when the pages above are not enough. Long. |

## The tools

- Look: `read_program` (code, rows drawn, top slots), `slots_at` (go in a level), `get_selection`, `render` (PNG or SVG), `check` (diagnostics).
- Find out: `functions` (search the 200 or so functions), `signature` (one function in full), `type_at` (what a slot expects and has).
- Edit: `edit_at` (replace what is at a path), `set_meta` (add metadata at a path), `refer` (make one place refer to another), `apply` (call a function on rows, as quick-add does), `write_program` (replace everything).
- Verify: `check` after an edit, `handles_at` for the handles a row has, `render` to look.
- Act on the app: `select` (choose rows, as a click does), `list_actions` and `run_action` (what the menus do: export, group, align, boolean operations).

## Paths

A tool path is slot keys from the root joined by `/`. `read_program` and `slots_at` list them, so copy them from there instead of making them up.

| Key | What it is |
|---|---|
| `binding:NAME` | What is named `NAME` in a vector or a let-block: a row of the program. |
| `argN` | The Nth positional argument of a call, from 0. |
| `kw:NAME` | A keyword argument of a call. |
| `field:NAME` | A field of a record. |
| `paramN`, `returns` | A parameter's type and the return type of a function literal. |

`binding:ring/arg1` is the second argument of the call named `ring`. A row inside an artboard is `binding:board/arg1/binding:dot`. These tool paths are not the paths written in Glisp code (`./name`, `/name`), which `syntax` covers.

## How to work

1. `read_program`, and `get_selection` if the user points at something with a word alone, in any language: "this", "these", "it", "the selected one", "これ", "それ". That is what is selected, and the parts under `chosen` before the rows they are of. With nothing selected, ask which they mean.
2. `functions` with a word, then `signature`, before calling a function you have not used. Do not guess names or argument order.
3. Prefer `edit_at` on the smallest slot, or `apply` and `refer`, over `write_program`: the rest of the program, its names and its formatting stay as they are.
4. Read the `problems` an edit returns. A program with errors still draws, with defaults where something failed, so a picture is not proof that the code is right.
5. `render` to see the result. Handles are not in the render: use `handles_at`.

## Nothing is added that cannot be seen

Whatever you add has to show the moment it is added. A person who gets an empty canvas cannot tell a mistake from nothing having happened.

- A row you add has real sizes (no radius, width or scale of 0), a place within what is in view (look at where the other rows are with `read_program`, or at the artboard's area), and a `style` with a fill or a stroke. A bare path has no look of its own.
- A function you define gives every parameter a default that draws something. See "Defaults that draw" in the `canvas` topic. This matters most: a person adds a call to your function from the canvas with nothing given, and it starts at each parameter's default.
- After adding, `render` and look. If what you added is not in the picture, fix it before saying it is done.

## What you define goes with the selection box

A person scales and turns a shape by the box around it, whatever made it. A function you define that comes to a path does nothing in that box unless it says how, so give it `box` beside `handles` (see the `handles` topic):

- `scale` gives the parameters that change, by name: places move toward or away from `about`, and lengths grow by `x` and `y`, or by `x` alone with `even: true` where the shape has one scale, as a circle's radius does.
- `turn` turns its places about `about` and adds to any angle it has. Leave it out only for what cannot turn, as what stays level.
- Then `handles_at` on a row that calls it, which says whether the selection box can scale it, and try it on the canvas.

## A function can be a tool

A function of places can be a tool on the toolbar, beside the pen and the shapes. Bind it with `tool` in its metadata:

```
bubble = ^{tool: {label: "Speech Bubble" icon: "ph:chat-circle"}} (=> [at: point] …)
```

How it is used goes by what it takes. Every parameter has to be a `point`:

- One place: a click calls it with where it was clicked.
- Two places: a drag calls it with where the drag started and ended.
- `...places`: each click adds a place, and Enter ends it.

Each use adds a row that calls it, such as `(bubble [120 80])`. `tool: true` is enough when the function's own `label` and `icon` say what it is. Give the function `handles` too, so what it draws can be dragged after it is drawn.

Keep what the user made. Add rows instead of rewriting theirs, keep their names, and refer to their values instead of copying numbers.
