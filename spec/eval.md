# Glisp Evaluation Model

## Evaluation node

The fundamental unit of the evaluation model is an **evaluation node**: a pair `(AST, env)` of a syntax-tree node together with the scope environment in which it is to be evaluated.

The same AST node under different envs is a different evaluation node and (in general) yields a different value. Two references that resolve to the same `(AST, env)` pair denote the very same evaluation, share the same memoized result, and form a single shared node in the evaluation DAG.

The AST and the env are kept separate because they capture different things:

- **AST**: a static, immutable, pure tree, fixed at parse time. AST nodes do **not** carry parent pointers; subtrees can be freely shared, grafted, or transformed.
- **Env**: a dynamic chain that represents both the ancestor AST positions and the scope context of the current evaluation. The ancestor information needed for path navigation lives here, not on the AST itself.

## AST tree

The AST is the parse-time structure. Despite the name, it is a **concrete syntax tree (CST)**: it retains enough source-level information to round-trip the original source verbatim.

Each node carries:

- A list of syntactic children (head + arguments for applications, fields for records, elements for vectors, etc.).
- An array of **inter-position trivia** — whitespace and comments between the structural positions of the node. The number of slots depends on the node type's template (see below).
- Attached `^{...}` metadata.

Delimiters (`(`, `)`, `[`, `]`, `{`, `}`, `:` between record key and value, `=` between let-binding name and value, `^` introducing metadata, etc.) are **not** stored on the node. They are implied by the node's type at print time.

### Trivia per node type

For each node type, the number of trivia slots reflects the syntactic positions in its template. Some delimiters allow whitespace on both sides (flexible); others are glued to the adjacent token (sticky):

| Node type | Children | Trivia slots | Notes |
|---|---|---|---|
| Application `(head arg0 … argN)` | `1 + N` (head + args) | `N + 2` | inside `(` and `)` |
| Vector `[e0 … eN]` | `N + 1` | `N + 2` | inside `[` and `]` |
| Record outer `{f0 … fN}` | `N + 1` fields | `N + 2` | inside `{` and `}` |
| Let-block outer `{b0 … bN-1 expr?}` | `N` bindings + optional trailing expr | (count + 1) | inside `{` and `}` |
| Record-field `name: value` | 2 | 2 | flexible: trivia allowed on both sides of `:` |
| Name `name = value`, as of a let-binding | 2 | 2 | flexible: trivia allowed on both sides of `=` |
| Kwarg `key: value` | 2 | 2 | flexible: trivia allowed on both sides of `:` |
| Metadata-attached `^{meta} expr` | 2 | 1 | `^` is **sticky** to `{`; trivia only between `^{...}` and `expr` |
| `~expr` | 1 | 0 | **sticky** |
| Spread `...expr`, `...~expr` | 1 | 0 | **sticky** |
| Path `../...`, `./...`, `/...` | atom-internal | 0 | path tokens are single atoms; no trivia inside |

The flexible/sticky split is chosen so layout-affecting delimiters (`:`, `=`) accommodate multi-line forms, while prefix-style modifiers (`^`, `~`, `...`) remain visually attached to what they modify.

No parent pointer. The "where am I in the tree" information is supplied by the env at evaluation time. Subtrees are immutable and freely shareable / graftable across other trees. Source positions are not stored explicitly; they are derivable by walking trivia.

### AST node kinds

The AST is a discriminated union keyed by `kind`. Hosts construct ASTs via builders (`lit`, `sym`, etc. — see [host-api.md](./host-api.md)) and rarely need to inspect them, but for macro tooling or formatters that do, the `kind` set is fixed:

| `kind`     | Node                 | Notes                                                         |
| ---------- | -------------------- | ------------------------------------------------------------- |
| `'lit'`    | literal              | a `number`, `string`, `boolean`, or the `unit` value          |
| `'host'`   | host-value embed     | wraps an arbitrary host-side value (typed host fn, type value, `IO`, opaque JS object). Eval yields the value as-is; `print` cannot round-trip it to source. Used by `g.host`. |
| `'sym'`    | symbol               | a bare identifier referring to a binding                       |
| `'call'`   | application          | `(head arg0 arg1 ...)`                                        |
| `'access'` | accessor sugar       | `target.key`. Same eval semantics as `Call(target, [Lit(key)])`; distinct kind for source round-trip |
| `'vec'`    | vector literal       | `[e0 e1 ...]`                                                  |
| `'record'` | record literal | `{x: 10 y: 20}`. The same AST shape expresses a record type when its field values happen to be type values (handled by the type system, not by a different `kind`). |
| `'let'`    | let-block            | `{name = expr ...}`                                           |
| `'fn'`     | function literal     | `(=> ...)` with parameters, return type, optional body        |
| `'path'`   | path                 | `./...`, `../...`, `/...`                                     |
| `'unquote'`| compute within a step | `~expr`                                                       |
| `'spread'` | spread               | `...expr`; `...~expr` is a spread of an `'unquote'`           |
| `'meta'`   | metadata-attached    | `^{...} expr`                                                 |

A [name](./syntax.md#names--) given with `=` is not a kind of its own: it is held by the node it stands in, as a let-block holds the names of its bindings. The detailed field shape per kind is left to the implementation (e.g. how kwargs and names are represented inside `'call'`, how generics are stored on `'fn'`). Hosts that pattern-match should rely only on `kind` and on field accessors documented by the implementation.

### AST equality

Two ASTs are equal when they have the same **structural form**, compared recursively:

- Same node type (Application, Vector, Record, Let-block, etc.).
- Same children in the same order, each pair recursively equal.
- Same primitive value for atoms — numbers by IEEE 754 equality, strings by code-point sequence, booleans by identity, the unit literal compared as itself.

Equality **ignores**:

- **Trivia** (whitespace, comments). `(+ 1 2)` and `(+   1   2)` are equal ASTs.
- **Attached metadata `^{...}`**, in line with the rule that metadata does not affect type or value identity ([types.md — Equality](./types.md#equality)).
- **Memory identity**. Two distinct AST instances with the same structure are equal.

This is the structural meaning used by host comparisons.

The memoization cache (see [Cycle detection](#cycle-detection)) is keyed by `(AST instance, env instance)` — **identity-based**, not structure-based — for performance. Two structurally equal but distinct AST instances are different memo keys; that is intentional and harmless because each instance still evaluates to the same value.

## Environment

The env is the **scope context** in which an AST is evaluated: a chain of frames, each describing one level of enclosing scope (and providing the ancestor structure that path navigation walks).

```
Env  ::= null            ;; root sentinel (above top-level)
       | Frame
Frame = {
  ast:      ASTNode            ;; the AST node this frame represents
  parent:   Env                ;; one level up
  bindings: Map<Name, (AST, Env)>?   ;; only on frames whose node has names
}
```

When `eval` recurses into a syntactic child of the current AST, the env naturally tracks the ancestor chain — every let-block, function literal, record, vector, and application is pushed as a frame on the way down. One contributes `bindings` if what is directly in it has [names](./syntax.md#names--), and is transparent to bare-name lookup otherwise; all of them participate in path navigation.

However, **the env and the AST being evaluated are independent**: for a host-driven `eval(ast, env)`, the AST need not be a structural descendant of `env`'s top frame. The env is only consulted for name and path resolution; it does not constrain what AST may be evaluated against it. Hosts can synthesize an AST on the fly, or pull a sub-expression out of a larger tree, and evaluate it against any env that supplies the names and ancestor levels the AST refers to.

Three kinds of frames carry `bindings`:

| Frame | `parent` | `bindings` |
|---|---|---|
| Top-level | `null` | host-provided initial bindings |
| A node with names: a let-block `{a = ... b = ... ...}`, or a vector, call or record with `name = ...` in it | enclosing frame | each `name → (value-AST, this-frame)` where `value-AST` is the expression on the right of `=` (self-referential, enables recursive bindings) |
| Function body | the closure's captured lexical env | each `parameter → (argument-AST, caller's env)` where `argument-AST` is the expression passed at the call site |

When `eval` recurses into a child of the current AST, it pushes a new frame `{ ast: currentAST, parent: env, bindings: bindings-if-any }` and evaluates the child against the extended env.

## Closures

A function value is a closure: the function literal AST paired with the env in which the literal was evaluated.

```
Closure = (function_literal_AST, captured_env)
```

When the closure is called, a new function-body frame is pushed:

```
body_frame = {
  parent:   closure.captured_env       ;; lexical scope
  bindings: { pᵢ: (argᵢ-AST, caller_env) for each parameter pᵢ }
}
```

Argument expressions are evaluated in the caller's env (where they textually appear).

## Bare-name lookup

For a bare name `x` at env `e`:

```
resolve(x, e): (AST, Env)
```

Walk `e`'s frame chain. At each frame, check whether its `bindings` (if any) contain `x`. Return the innermost found `(AST, env)` pair. If no frame contains `x`, emit a diagnostic and yield `()` as the resolved value (see [Failure as `()`](#failure-as-)).

Frames without `bindings`, those of nodes with no names in them, are skipped — they are transparent to bare-name lookup. Keys are never bindings: a call's frame binds the names given to its arguments, not its parameters' names.

## Path lookup

A path atom carries a sequence of segments. Each segment is one of: `'..'` (go up to parent), a name, a key (written `key:`), or an integer. A leading `'/'` has the walk begin at the root frame: the outermost frame whose node is written, past those that only stand for what a host binds (the prelude and what is layered on it). With no such frame, a diagnostic is emitted and the path yields `()`.

To resolve a path at env `e`, start with the env's top frame (representing the AST node containing the path) and process segments in order:

1. `'..'` — pop one frame off `e` (move to the parent's frame). The resulting frame is the new "current frame".
2. a name — the child of the current frame's AST node that has this name, given with `=`: a let-block binding, or a named element, argument or field value.
3. a key — what fills a slot of the current frame's AST node: a record field, or a call's argument, by keyword or by the name of the parameter in the head's signature. A variadic parameter's name refers to the remaining arguments as a vector, which adds no level for paths inside them.
4. an integer — an index into a vector's elements. A call's arguments are reached by key, not by position. A let-block's trailing expression has a path only if it has a name. A path cannot descend into a function literal, and cannot appear in a function signature (a syntax error).

After processing all segments, the result is the evaluation node `(target_AST, env_at_target)`. When the path runs out of frames to pop (popping above top-level) or a name/integer fails to address a child, a diagnostic is emitted and the path yields `()`.

For a vector `[e0 e1 ...]`, indices are `0` = `e0`, `1` = `e1`, etc.

`env_at_target` is the env that the target AST would be evaluated in if reached by ordinary recursive descent from the top-level: walk the AST from top-level down to the target, pushing a frame at each node with names on the way:

- **A node with names** entered: push a frame whose bindings are its `name = value` pairs (with self-referential `parent`).
- **Top-level**: the host's initial env.

For path traversals that stay within scope-flat structures (records, vectors, applications), `env_at_target` equals the current env — no pop/push is needed.

If the parent walk takes the path above top-level, or a segment fails to address any child, emit a diagnostic and yield `()` (see [Failure as `()`](#failure-as-)).

Path navigation traverses the full AST tree; records, vectors, and applications participate (unlike bare-name lookup). Wrapping an expression in a vector therefore changes the dot-count required to reach an outer position.

## Evaluation

```
eval: (AST, Env) → Value
```

`eval` is a pure function over evaluation nodes. For any fixed `(AST, env)` pair the result is identical, so the result can be memoized on `(AST identity, env identity)`. Memoization on the evaluation node is what makes shared sub-computations explicit as a DAG.

Nothing in a program can come out differently from one evaluation or one machine to the next. There is no clock and no source of entropy to evaluate. Randomness is `random`, whose values only its seed and a number decide. What varies, a host chooses when editing, and writes into the program as a literal: a tool rolling a seed is an edit.

When `eval` recurses into a sub-expression, it passes the sub-AST and the *same* env (no new frame created), unless the sub-expression is itself a node with names, or a function call, in which case a new frame is pushed.

### Lazy semantics

- Let-block bindings and function arguments are not evaluated when the binding/call frame is created. They are evaluated lazily when the bound name is used.
- Forcing a name `x` at env `e` means: `eval(resolve(x, e))`.
- The forced result is memoized on `(binding_AST, binding_env)` and reused on subsequent forces.
- Forcing happens when a value is needed: as the operand of a primitive operation, as the value being cast, as the predicate of a conditional, when read by the host, etc.

### Cycle detection

The memoization cache holds three states per evaluation node:

```
State = NotComputed | InProgress | Computed { value, diagnostics }
```

When forcing `(AST, env)`:

- `Computed`: return the cached value.
- `InProgress`: a cycle is detected. Return `()` and emit a diagnostic. Do not transition state — the in-progress entry remains so the outer evaluation that started this cycle finishes normally and writes `Computed`.
- `NotComputed`: transition to `InProgress`, evaluate, store `Computed`, return.

Examples like `{a: ./b:  b: ./a:}` resolve via this rule: each field becomes `()`, which is then coerced to its declared type's default at the next typed slot.

A path reaches what it refers to in a frame of its own each time, so a node that refers back to itself by a path, as a point to its own number (`[../points:/0/0 0]` as the first point), is not caught by the env it is in. It is caught by the node: coming to the same node by a path 32 times, each inside the last, is a cycle, whose path is `()` with the diagnostic `circular reference`. The 32 leave room for a function that calls itself, which comes to the same node by a path a few times over.

### `~` during evaluation

`~` is **transparent during evaluation**: `eval` produces the same value as if it were not present, and it does not count as a level for paths. It only matters for `expand` (see [Multi-step evaluation](#multi-step-evaluation--abstraction-ladder)).

### Special forms

Three forms have evaluation semantics that go beyond ordinary function application: `?` (match), `|>` (pipe), and `%` (partial-application placeholder). See [syntax.md](./syntax.md#special-forms) for surface syntax.

#### `%` — partial-application desugaring

A node written with `#` is rewritten to a function literal by a pre-evaluation pass over the AST. The pass is bottom-up: each node N ∈ {Application, Vector, Record} with `#` is replaced with an internal function-literal AST equivalent to

```
(=> [x: T] [N with all % occurrences replaced by x])
```

where the parameter type `T` is **inferred from context** during the type-inference pass — typically from how the surrounding expression uses N's value. The desugared literal is *internal*: the source-level rule "every parameter must be named with a type annotation" applies to user-written code, not to AST nodes synthesized by this pass. The inference pass closes the gap by deriving `T`.

Bottom-up order ensures `%` binds to the **innermost** `#` around it: by the time a `#` is rewritten, those inside it have no `%` left, and every `%` remaining in N, at any depth, is its own. After this pass:

- The AST contains no remaining bare `%` tokens at expression positions; a `%` outside `#`, or in a type position, parameter list, or record key (see [syntax.md](./syntax.md#partial-application--)), is a syntax error.
- A function literal `(=> ...)` may legitimately enclose a desugared sub-expression: `(=> [x: number]: R #(* x %))` becomes `(=> [x: number]: R (=> [y: number] (* x y)))`, a higher-order result. The outer literal's body now contains an inner literal — both are valid.
- All subsequent `eval` / `expand` proceeds on a `%`-free AST.

#### `?` — match

The AST has the shape `(? value pat1 res1 pat2 res2 ... patN resN)`. The total argument count after the head must be odd (one `value` plus an even number of clause halves); otherwise a syntax error.

Evaluation:

1. Force `value` to a value V.
2. For each clause `(patK, resK)` in order:
   1. If `patK` evaluates to a **type** T, run a non-fallback cast of V against T. If V belongs to T, the clause matches: force and return `resK`.
   2. Otherwise, force `patK` to a value P, and compare V to P by structural equality. If equal, the clause matches: force and return `resK`.
3. If no clause matches, return `()`.

The "non-fallback cast" used in 2.i is an internal evaluator primitive that yields a boolean ("does V belong to T?") instead of producing the type's `default`. Diagnostics generated by failed match-attempts on intermediate clauses are discarded; only diagnostics from the value, from the matched clause, or from the no-match `()` propagate.

A static check ensures every `resK` has the same type. The result type of the whole `?` form is that common type.

#### `|>` — pipe

The AST has the shape `(|> input step1 step2 ... stepN)`. After the `%` desugaring pass:

- `input` is an ordinary expression and each `stepK` is an ordinary expression evaluating to a function. `#(|> % step1 ... stepN)` is a function by the `%` pass, and the rule below applies inside its body.

Evaluation:

1. Force `input` to a value V.
2. For K = 1 to N: force `stepK` to a function FK; set V := FK(V).
3. Return V.

If any `stepK` does not evaluate to a function, the call FK(V) is a type error, handled by the standard default-fallback rules at the surrounding typed slot.

#### `IO`

Evaluation changes nothing: not the AST, not any env. An effect is a value of type `IO`, which the host runs when it chooses. Editing the environment is such an effect, and it produces a new let-block rather than changing a frame in place, so evaluation results stay valid and undo is a matter of restoring the old one. `name = expr` and `./path/seg = expr` in a REPL or application shell evaluate to this kind of `IO`. A name that does not exist yet is added to the let-block or record holding it.

The `IO` type itself is a brand on the deferred-effect value. `eval` treats `IO`-typed values like any other value (no implicit forcing); explicit `run` is the host's responsibility.

`IO` is parametric: `(IO T)` describes an IO that comes to a `T` when it is run, and the bare `IO` is sugar for `(IO _)`. The runtime cannot inspect what it comes to without running it, so any `IO` value satisfies any `(IO T)` slot at runtime; structural compatibility between two annotated `(IO T)` slots flows through the type checker (covariant in the payload). An effect that is only said how to run comes to `()`.

Effects are put together by what goes with the type. Each gives an `IO`, and does nothing until a host runs it: then its parts are done in order. A function given to one is called as the effect is run, with what the effect before it came to.

| | |
|---|---|
| `IO.none` | does nothing, and comes to `()` |
| `(IO.pure v)` | does nothing, and comes to `v` |
| `(IO.seq a b ...)` | each in order, coming to what the last does |
| `(IO.all [a b ...])` | each in order, coming to what each came to, as a vector |
| `(IO.map io f)` | `io`, coming to `(f v)` for the `v` it came to |
| `(IO.bind io f)` | `io`, then the effect `(f v)` gives, coming to what that does |
| `(IO.when c io)` | `io` if `c` is true, and `IO.none` otherwise |

```glisp
(IO.seq save (IO.bind read #(IO.when (> % 0) notify)))
```

## Multi-step evaluation / Abstraction ladder

A core design principle of Glisp: **every expression has an abstraction ladder** — a chain of progressively-more-evaluated forms with the same final value. Hosts (in particular visual / GUI editors) can show, edit, and reason at any rung.

A function's body is its next rung, so a definition states what the function is one level of abstraction down:

```glisp
circle  = (=> [c: vec2 r: number]: Path (ellipse c [r r]))
ellipse = (=> [c: vec2 r: vec2]: Path (path ...~(ellipse-segments c r)))

(circle [0 0] 10)                ;; rung 0: source
(ellipse [0 0] [10 10])          ;; rung 1
(path [10 0] [0 10] ...)         ;; rung 2: the segments are computed, how is not shown
<the Path value>                 ;; rung ∞: final value
```

This is the language analogue of "Expand Appearance" in vector graphics editors: any sub-form can be replaced by a more concrete form below it on the ladder, or its final value, without changing meaning.

### Two operations

```
eval:    (AST, Env) → Value
expand:  (AST, Env) → AST           ;; one step, returns the next rung
```

- `eval` produces the final value. `~` is transparent to it.
- `expand` performs one step. Repeated `expand` calls climb down the ladder.
- Metadata stays on what it is on: `^{open: true} (circle [0 0] 10)` steps to `^{open: true} (ellipse [0 0] [10 10])`.

Both operations agree on the final value: `eval(AST, env)` equals `eval(expand(AST, env), env)`.

### One step

- A call to a closure steps to the closure's body, with each parameter replaced by the argument expression as written. A `?` at the tail of the body resolves within the same step, so the rung is the selected clause.
- A relative path in an argument goes on reaching what it reached from the call. The argument was a child of the call, and the rung stands where the call did: where the body puts the argument further in, or makes it the rung itself, each path that leads out of the argument goes up by that many more levels, or fewer.
- A bare `?` steps to its selected clause, or to `()` when none matches.
- A call to a host function steps to what its expansion says, if it has one (see [Host functions](#host-functions)).
- Everything else is a fixed point: literals, let-blocks, vectors, records, function literals, and other calls to host functions. `expand` returns the same node, and the value comes from `eval`.

Which sub-expression to step is up to the host. Stepping the argument first takes `(sq (+ 1 1))` to `(sq 2)`, without the function saying anything about it.

### `~` — work this out within the step

`~expr` marks an implementation detail. It is worked out during the step, so its intermediate forms never appear on the ladder. It is how a definition keeps recursion and helpers out of view.

Only what is needed gets computed, the same way lazy evaluation works:

- A condition of `?` and an argument to a host function are forced.
- An argument that is merely passed along stays as written.
- `~x` on a parameter asks for that argument itself, so it is forced.

```glisp
repeat = (=> {T} [v: T n: number]: [...T]
             (? (== n 0) true [] _ [v ...(repeat v (- n 1))]))
pow    = (=> [x: number a: number]: number (* ...~(repeat x a)))
sq     = (=> [x: number]: number (* ~x ~x))

(pow (+ 1 1) (+ 1 2))            ;; a is needed, x is passed along
(* (+ 1 1) (+ 1 1) (+ 1 1))
8

(sq (+ 1 1))
(* 2 2)
4
```

`...~expr` is `...` applied to `~expr`: the result is inlined when it is a vector literal. A `~` inside a clause of a nested `?` waits until that clause is selected.

### Host functions

A host function has no body, so by default a call to it has no next rung: `expand` returns the same node, and the value comes from `eval`. It can say otherwise with `withExpansion`, which receives the argument expressions as written and a context for working out only those it needs. It returns the next rung, or null for none. `**` uses this, so `(** (+ 1 1) 3)` expands to `(* (+ 1 1) (+ 1 1) (+ 1 1))`, while `(** 2 0.5)` has no next rung. A path in an argument that goes up to the call and down to one of its own arguments, as a corner written by its size does, goes to where that argument is in the next rung: with `(square (origin) side)` expanding to `(rect origin [side side])`, `../size:` in the origin becomes `../size:/0` in its x and `../size:/1` in its y, as the one that is across or down from it. A path going up past the call goes up as much further as its argument now is.

### Going up

Going down from a call is one way, but going up is not: a circle by its center and radius is also the circle through three places on it, or by the two ends of a diameter, and each of those goes down to it. `abstract(AST, Env) → AST[]` gives the calls one rung up that a call could be written as, each coming to the same value. A host function says them with `withAbstraction` (see [host-api.md](./host-api.md#how-it-goes-up)); a call to anything else has none. Several expressions [go up together](#going-up-from-several) to a function of their own.

- What is passed along from the call is written as it was, from wherever in it, and a relative path in it goes on reaching what it did, however much further in or out it is now: `(pair [../../w ../../w])` going up to `(both ../w)`. A path that refers to something else in the call is written as what that comes to, as there is nothing there for it to refer to: `(pair [3 ./0])` going up to `(both 3)`.
- One that does not come to the call's value is left out: one that is the same as it, as a value can say what is (see [host-api.md](./host-api.md#a-value-of-your-own)), is kept.
- What a call could be written as, one rung beside it, is what is one rung up from its next rung, other than calls to the same function.

### Going up from several

Several expressions that say much the same go up together, to a function that none of them was a call to: `generalized(root, env, nodes, name) → AST` binds it in `root`, and has each of them be a call to it.

<!-- test -->
```clojure
{a = (+ (* 2 3) 1)
 b = (+ (* 2 5) 1)}
;; goes up to
{f = (=> [value: number] (+ (* 2 value) 1))
 a = (f 3)
 b = (f 5)
 [a b]}                          ;; → [7 11]
```

- What they all say is the body, and what they say differently are the parameters, each named for the slot it was in, or `value` where that has no name, and typed as that slot is. Where nothing of a vector, a record or a call is in common, it is one parameter as a whole.
- Each call goes down to the expression it was, so it comes to the same.
- A name or a path goes to the body only if it means the same there. A name that means something else where the function is bound, a path that is relative, and what binds names for something that differs, stay in the arguments.
- A path goes on reaching what it reached. What it reached in an argument is in the argument still. What it reached in what is now the body is bound beside the function, for the body and the path to refer to by name: `fRadius = 5`. If that has a parameter in it, it is a parameter as a whole instead.
- There is no function to go up to where they say nothing in common, or nothing differently.

One expression alone goes up to a function of no parameters, whose body is the expression as it is written:

<!-- test -->
```clojure
{a = (+ (* 2 3) 1)}
;; goes up to
{f = (=> [] (+ (* 2 3) 1))
 a = (f)
 a}                              ;; → 7
```

- A path in it that reaches something in it stays as it is. One that climbs out of it goes from the root there, as the body is somewhere else.
- There is no function to go up to if a name in it means something else where the function is bound, or if a path from outside of it reaches into it, as none goes into a function.

### Going up from a call, apart from some of what it is given

A call goes up to a function of only some of what it is given: `partiallyApplied(root, env, node, holes, name) → AST` binds a function in `root` whose parameters are the arguments at `holes`, and whose body says the rest of what the call said. The call is a call to it, giving it those arguments.

<!-- test -->
```clojure
{a = (+ 1 2 3)}
;; with the first argument left to be given, goes up to
{f = #(+ % 2 3)
 a = (f 1)}
a   ;; → 6
```

One parameter is written as `%`, where no `#` or `%` is written in the call already. Several are named, each for what the function called calls it and of the type wanted there, in the order they were given:

<!-- test -->
```clojure
{f = (=> [x: number y: number] (+ x 2 y))
 a = (f 1 3)}
a   ;; → 6
```

### Termination of `expand`

A single call to `expand` always terminates. A `~` that recurses without end leaves the call unexpanded. A host iterating `expand` should stop when the result is the input (fixed point reached); `expandLadder` and `expandAll` do this, with a step limit as a guard against pathologically long ladders.

### Moving a body to the call site

- A name steps to the expression it is bound to, and means the same thing there. A name bound to a host value has no expression, so it is a fixed point, and so is one whose expression has a path in it, as a path is relative to where it is.

A body means the same thing after it moves:

- A free name in the body that the call site has shadowed embeds the value it had at the definition. A number, string or boolean is written out, and otherwise that rung prints it as `<closure>` or `<host-fn>`, so it does not round-trip to source.
- A binder in the body that would capture a free name of an argument is renamed: `{y = 1 (+ x y)}` with the argument `y` becomes `{y_1 = 1 (+ y y_1)}`.

A path inside an argument is not adjusted for its new depth, so such a rung may not agree with `eval`. This is an open problem.

## Failure as `()`

`()` (the unit literal) is the canonical signal for "value cannot be determined". Any evaluator failure produces `()`:

- Unresolvable bare name (no frame in the chain has the name).
- Path navigating above top-level or addressing a non-existent child.
- Out-of-bounds access (`[].1`, `(rec "missing-key")`).
- Cycle detected during forcing.
- A function of numbers given what it has no number for: dividing by 0, the square root of a negative number, the logarithm of 0 or less, the angle of a sine past 1, a power of a negative number that is not whole, or infinity less infinity. No function of numbers in the prelude comes to `NaN` unless it is given one, which goes on as it is.
- Recursion too deep, or too much to work out in one evaluation, so that a program that would never finish comes to `()` instead of hanging its host. Recursion among functions is otherwise ordinary.
- Sub-expression that cannot be reduced to a value for any reason.

`()` is polymorphic in the sense that it is accepted at any typed slot (function parameter, record field declared with `:`, cast). When `()` arrives at a typed slot of type `T`, it is coerced to `T`'s `default` metadata value (see [types.md](./types.md)).

A diagnostic is emitted at the failure source and at the coercion site (with optional suppression for declared-optional positions).

The dual role of `()`:

- As an explicit value: the unique inhabitant of `unit`.
- As an implicit signal: "missing", coerced to the slot type's default at typed slots.

In the second role `()` flows through untyped positions (let-block bindings, vector elements, intermediate expressions) and is only converted at a slot that carries a type expectation.

## Diagnostics

Evaluation never throws. Each evaluation produces a set of diagnostics alongside its value. A diagnostic carries the location at which it was produced:

```
Diagnostic = {
  level:   'error' | 'warning' | 'info'
  message: string
  source:  (AST, Env)        ;; the evaluation node that produced it
}

Diagnostics = Set<Diagnostic>
```

The diagnostics attached to an evaluation node are the **union** of:

- Diagnostics produced directly at this node (type mismatch, unresolvable name, path failure, cycle, etc.).
- Diagnostics propagated from every sub-evaluation reached during this evaluation.

So evaluating `(* (+ "undo" 4) 20)` carries up the type-mismatch diagnostic from `(+ "undo" 4)` to the surrounding `(* ... 20)`. The host can query the outermost evaluation node and obtain every diagnostic that occurred below it.

Diagnostics are stored on the same memo cache as values, with a three-state shape (see [Cycle detection](#cycle-detection)):

```
State    = InProgress | Computed { value: Value, diagnostics: Diagnostics }
MemoCache: Map<(AST, Env), State>
```

A missing entry is implicitly "not computed yet". Because `eval` is pure, the same evaluation node always yields the same value and the same diagnostic set, so the cache is consistent.

The evaluator's return value is a plain `Value`. Diagnostic information is reached via the evaluation node, not the value itself, so primitive values do not need to be wrapped.

## Static name resolution pass

`resolve(ast, env)` walks the AST and binds every bare name and path to its target against the surrounding scope structure, running nothing. References that fail become diagnostics with the same messages evaluating them would produce, including in branches and function bodies that never run. `check` reports them alongside type errors. Duplicate let bindings and record fields are reported as warnings, and the last one wins.

Scopes mirror the evaluator's frames: vectors, records, calls, and let-blocks each add a level, and a function literal adds one around its body. Generics are visible to a function's types and body; parameters to its body only, since a parameter's type is evaluated before any argument is bound.

`freeRefs(ast)` is the context-independent half: the bare names a node does not bind itself, and the paths that climb out of it. It depends on the node alone, so it is cached per AST instance. Since a node's value is determined by its own structure and what these refer to, it is the basis for incremental evaluation (see [Open questions](#open-questions)).

## Working backward

`solve` is evaluation in reverse: given a node and the value it should have, it makes the edit that gets there. Like any edit, it makes a new AST, and what is unchanged stays `===`.

It goes down from the node to a literal, the only thing it changes:

- A name goes to what it is bound to, and a path to what it lands on. Neither goes outside the root, so the prelude stays as it is.
- A vector or a record goes into each element or field whose value differs, and `a.x` into `a`. The shape has to stay the same.
- A let-block goes to what it gives. `^T v` and `~` go to what they hold.
- A call to a closure goes through its body, and a parameter leads to the argument as written. The literals of a function stay, since other calls share them, unless a host says it has gone into that function, where a change is meant for every call.
- A call to a host function asks its inverse what an argument would have to be. See [Which argument changes](#which-argument-changes).

It stops at `@`, including a path that goes through something locked to what is in it, and a node it is asked to change that is inside something locked, at a node the host holds for this edit (`held`), at a host function with no inverse, and for now at `?`, `|>` and `overload`. An inverse gets the arguments as the function would, what failed being the type's default, and one that throws has no way back: like evaluation, `solve` gives a diagnostic, and does not throw for an error in the program.

`map` works its function backward for each element, and then what it is passed backward to that. Only the argument changes: not the function's literals, and not what it refers to from outside.

### Only part of a value

`UNSET` in what is wanted is a part that can come to whatever it does. `[x (* x 2)]` wanted to be `[5 UNSET]` makes `x` 5, and the second element follows along. This is what editing one element of a vector means, where wanting the whole of it would fail.

A part that is wanted as it already is was not asked to change, and is such a part: it follows where what it refers to is changed. `{in: ./out: out: [1 2]}` wanted to be `{in: [5 7] out: [1 2]}` makes `out` `[5 7]`, as `in` is `out`, and so does wanting `{in: [1 2] out: [5 7]}`. A part asked to change still has to come to what was asked.

### Which argument changes

Of a call's arguments, it tries a literal first, as that changes nothing else, and then a later one before an earlier one, as what comes later is less of what a call is. `(+ a 1)` changes the `1`, `(+ a @1)` changes `a`, and `(+ a b)` changes `b`, or `a` if `b` cannot change. The first that works is the one, so a program steers it with `@`.

After a literal, and before going by the order, comes a path through a parameter whose type says `changesFirst: true`, of a host function. A host says this of what can change without what a thing is changing, such as where it is: with `(circle (center: Place) radius)`, `(+ ../a/center: ../a/radius:)` changes the center, whichever way around it is written, and the radius only if the center cannot change. A call as an argument counts as such a path where the argument it would go into first is one, so that `(+ (+ /a/center: /a/radius:) /b)` changes the center too, but `(+ (+ /a/center: 3) /b)` does not, as its `3` comes first.

### What cannot add up

The result is checked by evaluating it. It fails, with a diagnostic, rather than give a wrong value when a name would need two values, as in `[x x]` wanted to be `[5 7]`, or when what it changes is used more than once, as in `(+ a a)`. Solving such constraints is not done yet.

A number it writes is rounded to 12 significant digits as long as the value still comes out, so that `(** @3 a)` wanted to be 81 gives `a` as `4`, and not `4.000000000000001`.

## Incremental evaluation

`Runtime` evaluates a root AST as the host replaces it. The host keeps an immutable AST and passes each version to `setRoot`.

A plain `evaluate` memoizes on `(AST instance, env instance)`. Replacing a node creates new ancestors and new env frames beneath them, so that alone would miss the cache for the whole tree. `Runtime` keys results on a **signature** instead:

```
signature(node, env) = (content of node, signature of each thing it refers to)
```

- **Content** is the structure, ignoring identity, trivia, and metadata other than `#_` and `default`, which are the only metadata evaluation reads. So changing a `label` recomputes nothing, and neither does changing what only metadata refers to, reformatting, or reparsing unchanged text.
- **What a node refers to** comes from `evaluatedRefs`, which is `freeRefs` apart from what only metadata refers to and what `#_` bypasses, with each name and path resolved in `env`. A dependency that fails to resolve contributes that fact.
- **Bindings can form cycles.** A strongly connected component gets one signature for the group as a whole. A cycle of function literals is ordinary recursion. A cycle through anything else is a value depending on itself, whose result depends on where the cycle was entered, so neither it nor anything depending on it is cached.

This has the following consequences for a host:

- An edit recomputes what depends on it. Everything else returns the same JS value, so an unchanged value is `===` across edits.
- Restoring an earlier root is an undo served from the cache, as long as its entries have not been evicted.
- Host functions must be pure, since a cached result outlives the root it was computed for. Values must not be mutated, since they may be shared between positions.
- A result that did without [what the host has yet to bring](./host-api.md#what-the-host-has-yet-to-bring) is not cached, and neither is anything depending on it, so evaluating again once the host has it comes to the value.
- What is written alike, in the same scope, comes to one value, as metadata is no part of it. So `A = ^{icon: "x"} (: number p default: 1)` and `B = (: number p default: 1)` are `===`, and finding a name from such a value finds whichever is bound first.
- A cached diagnostic's `source` is the node that produced it first, which may belong to an earlier root.
- A cached closure keeps the frame it captured, and through it that root, for as long as the entry lives.

**Whose cache.** `Runtime.adopt(frame)` has a plain `evaluate` in that frame, or in one on top of it, use the runtime's cache too. A `Session` does this for its let-frame, so a host reading a program through `session.env` gets values that are `===` across edits without keeping the runtime at hand.

**Lifetime.** `Runtime` owns its cache. Each `setRoot` starts a generation, using an entry marks it and everything it was computed from, and entries beyond `maxEntries` are evicted oldest first and cheapest first. Frames inside a function call are short-lived, so a result computed there is kept only if it took at least `heavyMs`.

## Open questions

- **Default fallback propagation**: when a sub-expression's evaluation falls back to a default value, how does the diagnostic propagate up the surrounding expression?
