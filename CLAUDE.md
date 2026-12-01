# Glisp

A language made to be embedded in creative software: the same program is edited as code, as blocks, and through direct manipulation on a canvas.

## Where things are

- `spec/`: the specification, and what to read before changing behavior. `syntax.md`, `types.md`, `eval.md`, `host-api.md`.
- `packages/lang`: the language, `@glisp/lang`. No dependencies. Its prelude has labels and docs for people to read, but how anything looks, such as icons, belongs to a host.
- `packages/repl`: the terminal REPL. Logic in `core.ts`, `editor.ts`, `screen.ts`; `tui.ts` is the thin part that touches the terminal.
- `packages/tweeq`: edit an AST directly through Tweeq widgets, with a REPL beside it. The mapping from AST to GUI is pure (`structure.ts`, `repl.ts`), and the Vue components are thin.
- `site/lang`: the language's website, in English, with the guide and the playground, at `/lang/`.
- `site/canvas`: the drawing app, at `/canvas`, which is the point of all this. What is on the canvas comes from the program (`scene.ts`), and what moves it goes back with `solve`. A program is a vector, `[a = … b = …]`, the first in front: anything can be in it, and only what can be drawn is. A shape that is only gone by is hidden (`#_`).
- `dev_modules/tweeq`: Tweeq, as a submodule, used from source.

Hosts depend on `@glisp/lang`, and it depends on nothing. Keep it that way.

## Principles

These decide most questions. If a change seems to need breaking one, ask.

- **Evaluation changes nothing.** Not the AST, not any env. Editing means producing a new AST. An effect is an `IO` value that a host runs.
- **Evaluation comes to the same, every time and on any machine.** No clock and no `Math.random`: randomness is `random`, from a seed that a host writes into the program.
- **The environment is what is written**, visible and editable, not hidden state. `=` names an expression wherever it is, in a let-block, a vector or anything else, for what is around it. `prelude ← session` are let-blocks in a chain, and a canvas program is a vector: of what it draws and what that goes by, each by name.
- **Evaluation never throws on errors in the program.** A failure yields `()` with a diagnostic, and a typed slot turns `()` into the type's default, so there is always something to draw.
- **Syntax stays minimal.** Every form has to work in code, blocks, and direct manipulation alike. Reserved words are symbols where possible (`=>`, `?`, `|>`, `:`). There are no keyword literals (`:foo`).
- **Types are sets of values**, with structural subtyping. `_` on a value means "not known", so it fits any slot. Static analysis runs no value expression, only type expressions.
- **A function's body is its next rung on the abstraction ladder.** `~` marks what to work out within a step, so that helpers stay out of view. There is no quote form yet; `` ` `` is reserved for actions.
- **Results are cached on what a node refers to**, not on where it is (`freeRefs`, `Runtime`). Unchanged values stay `===` across edits.

## Working here

```sh
npm test            # vitest, with --expose-gc for the memory tests
npm run typecheck
npm run repl
npm run dev         # the website
npm run build
```

- `npm run typecheck` holds pave and geome to their own settings, as `dev_modules` has its own repositories: `site/canvas/typecheck.mjs` leaves out what Glisp's stricter ones say of them.
- A primitive or a path modifier added to the canvas (`site/canvas/src/graphics.ts`) is scaled and turned by the selection box, as far as what it is allows: its entry in `BOX_ANSWERS` changes its parameters (`inProportion` with its places, lengths, vectors and angles, or what is around it from what it is made of), not only says that it is there, which a test already asks. Test a scale and a turn of it in `wrapped.test.ts`. A function an agent defines in a program does the same with `box` (`site/canvas/agent/handles.md`).
- Spec and implementation change together. `spec.test.ts` runs the marked examples in `spec/` and `site/lang/guide.md`.
- Mark an example block with `<!-- test -->` above it when every `;; → value` in it should hold.
- The author writes the notes this design came from at baku89.com (`Glisp文法` and others). When they disagree with `spec/`, ask which one stands.
