# Tasty Style Rendering Pipeline

The pipeline turns a styles object into CSS rules. For each style, exactly one value applies in each state, because the rule of a value also excludes the states of all values with a higher priority. This page is for people who change the pipeline. To write styles, read the [Style DSL](dsl.md).

The code is in [`packages/core/src/pipeline/`](https://github.com/tenphi/tasty/tree/main/packages/core/src/pipeline). File names below are relative to that folder.

## Overview

The pipeline takes a `Styles` object and produces an array of `CSSRule` objects ready for injection into the DOM. The entry point is `renderStyles`, which has two overloads: called with a selector or class (`renderStyles(styles, '.t1')`) it returns the rules directly; called without one (`renderStyles(styles)`) it returns `{ rules }` for a caller that will allocate the class name itself. The per-handler flow is:

```
Input: Styles Object
         ↓
    ┌──────────────────────────────────────────┐
    │  0. PRE-PARSE NORMALIZATION              │
    │     extractCompoundStates                │
    │     (drop don't-care AND atoms)          │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  1. PARSE CONDITIONS                     │
    │     parseStyleEntries + parseStateKey    │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  1b. MERGE ENTRIES BY VALUE              │
    │     mergeEntriesByValue                  │
    │     (collapse same-value non-defaults)   │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  2a. EXPAND USER OR BRANCHES             │
    │     expandOrConditions                   │
    │     (A | B | C → A, B&!A, C&!A&!B)       │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  2b. BUILD EXCLUSIVE CONDITIONS          │
    │     Negate higher-priority entries       │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  3. EXPAND DE MORGAN OR BRANCHES         │
    │     expandExclusiveOrs                   │
    │     (only for at-rule ORs from negation) │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  4. COMPUTE STATE COMBINATIONS           │
    │     Cartesian product across styles      │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  5. CALL HANDLERS                        │
    │     Compute CSS declarations             │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  6. MERGE BY VALUE                       │
    │     Combine rules with same output       │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  7. MATERIALIZE CSS                      │
    │     Condition → selectors + at-rules     │
    └──────────────────────────────────────────┘
         ↓
    ┌──────────────────────────────────────────┐
    │  runPipeline post-pass:                  │
    │  - sort by order, @starting-style last   │
    │  - dedupe identical rules                │
    └──────────────────────────────────────────┘
         ↓
Output: CSSRule[]
```

**Nested styles:** `processStyles` calls itself for the styles of each sub-element, with a longer selector, so they go through the same stages on their own. `getNestedSelectors` (`sub-element-selector.ts`) returns what a key adds to the selector, one text for each item of its `$`. It reads a `$` as CSS reads a selector: a space means "inside". An item without a defined meaning, such as `::before` with no element before it, gives a warning and no rules for that sub-element. Recipes are applied before the pipeline, which warns about a `recipe` that is left and skips it.

**Simplification** (`simplifyCondition` in `simplify.ts`) is not a separate numbered stage. It runs inside OR expansion, exclusive building, `expandExclusiveOrs` branch cleanup, combination ANDs, merge-by-value ORs, and materialization. Every call is cached by condition unique-id, so the repetition is cheap.

**Post-pass:** After `processStyles` collects rules from every handler, `runPipeline` (`index.ts`) **stable-sorts rules by their cascade `order` hint (ascending source priority)** so lower-priority rules come first and higher-priority rules win, and drops repeated rules. The `order` of a `@starting-style` rule is higher than any priority, so it comes **after** all normal rules, except those of a raised longhand (below). Of identical rules (same `selector|declarations|atRules|rootPrefix|startingStyle`) the last one is kept: it overrides every rule between it and the earlier ones, so dropping those changes nothing, while dropping the last would hand its states to a rule in between. Each Stage 4 snapshot takes the highest source priority among its entries as its `order` hint, and counts the `__` floors among them. Rules overlap only through floors, and of the rules that match in a state, the one that must win carries the fewest: a floor stands in only where its style has no state that holds. So a handler emits its rules with more floors first (`floorsFirst`). The sort keeps that: a rule with more floors never has a higher `order` than one it overlaps, since it has a floor, at priority 0, where the other has a state. Only the handler's own rules move, so a floor keeps its place among the rules of other handlers. When Stage 6 merges same-output rules, the merged rule keeps the lowest `order` of its group, so a rule carrying the `__` floor's value keeps the floor's early position (threaded `ComputedRule → CSSRule`). A handler that combines several state maps merges only rules with the same number of floors and the same `order`: merged across them, a rule would move past one it must follow. This ordering is cascade-critical because Stage 7 equalizes specificity with `:where()`: once every state selector carries zero specificity, source order alone decides which of two overlapping rules wins — most importantly the `__` fallback floor (low order, emitted first) versus the states layered over it, and `@starting-style` versus its normal counterpart. Mutually-exclusive rules are unaffected by ordering (they never both match), so reordering them is safe.

**Longhands:** A style wins over the one that its name starts with, because CSS resets `overflow-x` with every `overflow`. A CSS longhand also wins over a shorthand with another name: `borderTopColor` over `borderColor`, `alignSelf` over `placeSelf`. A plain CSS property also wins over a style of Tasty that writes it: `borderRadius` over `radius`, and `marginInline` over `marginTop`, whose handler writes the whole `margin` when both are set. So does a logical style over the physical ones: `inlineMargin` over `margin`. `getWeakerNames` (`../styles/weaker-names.ts`) knows all of these. `buildHandlerQueue` looks for such names on one selector. If there are any, `sortLonghands` puts `overflow` before `overflowX`, and `all` before everything. That is enough while the states of the two are the same or don't overlap. Otherwise `raiseLonghand` adds the highest `order` of the shorthand to the `order` of the longhand's rules:

```typescript
// { overflowX: 'auto', overflow: { _: 'visible', hovered: 'hidden' } }
//
// .t:where(:not([data-hovered])) { overflow: visible; }   ← order 0
// .t:where([data-hovered]) { overflow: hidden; }          ← order 1
// .t { overflow-x: auto; }                                ← order 0, raised to 1
```

The other rules don't move. The `order` counts for all of them, though: like the rule of a state, a raised rule comes after every rule with a lower `order`. That can be a rule of another selector that matches the same element, such as `.b` after `.a`. Only names are compared. The properties that a handler returns don't count, so a new CSS shorthand or style of Tasty that sets a property with another name needs a line in `weaker-names.ts`.

**Layers:** Rules that share a selector and at-rules are later merged into one rule, at the first one's place (`mergeStyleResults` for a direct selector, `formatRules` for SSR, `SheetManager.insertRule` at runtime). That moves a rule in front of every rule between the two, which matters when the moved rule has to win over one of those: over a rule of the same handler that carries more `__` floors, or over a rule of its shorthand. Such rules have the same `source`, and the one that has to win has the higher `level`. `assignLayers` (`index.ts`) finds these after the sort: such a rule starts a new `layer` for its selector, and later rules with that selector join the new layer. The three mergers merge only within a layer (`StyleResult.layer`, unset for the first one), so the rule stays a rule of its own after the one it wins over:

```typescript
// { fill: { hovered: '#b' }, padding: { __: '1x', hovered: '2x' } }
//
// .t:where([data-hovered]) { background-color: … }   ← fill, order 0
// .t { padding: 8px; }                               ← the floor
// .t:where([data-hovered]) { padding: 16px; }        ← layer 1: not merged into the first rule
```

---

## Stage 0: Pre-parse Normalization

**File:** `exclusive.ts` (`extractCompoundStates`)

### What It Does

Runs on each style's value map **before** any parsing, when the map has at least three keys and one of them uses `&`. An atom is a **don't-care** when flipping it never changes which value the map resolves to; every key that mentions a don't-care atom is dropped.

### How It Works

1. Split each key into its top-level `&` atoms. Keys containing `|`, `^`, or `,` at top level are a single opaque atom. The `__` floor, and a key that misuses `_` or `__`, are kept verbatim and left out of the analysis.
2. Treat the map as the cascade it is: the last authored key whose atoms all hold wins, and the default state `_` is always the lowest priority.
3. An atom is a don't-care when, in every state, the cascade resolves to the same value with the atom present as with it absent. Only the states `(K₁ minus the atom) ∪ K₀`, for every key `K₁` that contains the atom and every key `K₀` that does not (or none), can tell the two apart, so the check is quadratic in the number of keys rather than exponential in atoms.
4. Drop every key that contains a don't-care atom. With the atom forced absent those keys never match, and by definition the result is unchanged.

The check is over the cascade, not over pairs of keys. In `{ _: A, checked: B, 'invalid & checked': C, disabled: A }`, `disabled` has the value of the default state, but it outranks `checked`: a checked, disabled element gets `A`, so `disabled` is not a don't-care.

Atoms are compared as strings and treated as independent. Real atoms can be related (`theme=dark` vs `theme=light`, nested media ranges); that only rules states out, so a don't-care over independent atoms is one for every real state too. A map with more than 32 distinct atoms is left unreduced.

### Why

Removing don't-care dimensions before parsing prevents combinatorial blowup in later stages. `mergeEntriesByValue`, `buildExclusiveConditions`, and materialization all see fewer entries and fewer spurious conditions.

### Example

```typescript
// Input (value map)
{ _: 'A', '@dark': 'B', '@hc': 'A', '@dark & @hc': 'B' }
// @hc is a don't-care: its presence never changes the value.

// Output
{ _: 'A', '@dark': 'B' }
```

---

## Stage 1: Parse Conditions

**Files:** `exclusive.ts` (`parseStyleEntries`), `parseStateKey.ts` (`parseStateKey`), `../parser/state-key.ts` (the notation itself: tokens, operators and kinds of state, which the ESLint plugin reads with too), `../parser/state-query.ts` (what is inside `@media()`, `@()` and `@supports()`)

### What It Does

Converts each state key in a style value map (like `'hovered & !disabled'`, `'@media(w < 768px)'`) into `ConditionNode` trees. `readWholeStateMap` (`../utils/read-state-map.ts`) has already taken out the states that are not there, before Stage 0: those whose value is `undefined`, `null`, another state map, or an `'@inherit'` that no merge could resolve. A `false` stays, as a state with no value. A `null` as the default stays only in the order: the states of `{ _: null, open: '1' }` still come after a style without states. `parseStyleEntries` walks the object keys in source order and assigns priorities; `parseStateKey` parses a single key string.

`parseStyleEntries` also handles the default state `_` and the fallback floor `__` before the priority order is finalized. The default state only behaves correctly as the lowest-priority state, so a misplaced one is moved to the front (`MISPLACED_DEFAULT_STATE` warning). The `__` key is pulled out as a separate floor entry (`floor: true`, `TrueCondition`) and always assigned the lowest priority. If the default is the only other entry and has a value, it applies everywhere, so the floor is dropped.

A key that Tasty can't read is `FALSE` as a whole, with an `INVALID_STATE_KEY` warning, and its entry is dropped here. So the default state never gets its negation, and the map works as if the key were not there. That covers text that is no notation (`a b`, `(a`), a `_` or `__` combined with other states (`_ & hovered`), an alias that is not defined, is circular or is itself broken, a query of the wrong shape (`@media(w < 600)`), and a query inside `@own()`, `@root()` or `@parent()`, which hold only states of an element.

### How It Works

1. **Tokenization** (`tokenizeStateKey`): The state key is split into tokens:
   - Operators: `&` (AND), `|` or `,` (OR), `!` (NOT), `^` (XOR)
   - Parentheses for grouping
   - State tokens: `@media(...)`, `@root(...)`, `@parent(...)`, `@own(...)`, `@supports(...)`, `@(...)`, `@starting`, predefined states, modifiers, pseudo-classes, classes (`.name`), attribute selectors (`[disabled]`)

2. **Parsing** (`readStateExpression`): The operators bind in this order, the tightest first:

   ```
   ! (NOT) > & (AND) > ^ (XOR) > | (OR)
   ```

3. **State Token Interpretation**: Each state token is converted to a specific condition type:
   - `hovered` → `ModifierCondition` with `attribute: 'data-hovered'`
   - `theme=dark` → `ModifierCondition` with `attribute: 'data-theme', value: 'dark'`
   - `:hover` → `PseudoCondition`
   - `@media(w < 768px)` → `MediaCondition` (`subtype: 'dimension'`) with bounds
   - `@media(prefers-color-scheme: dark)` → `MediaCondition` (`subtype: 'feature'`, `feature` + `featureValue`)
   - `@media(print)` or `@media:print` → `MediaCondition` (`subtype: 'type'`)
   - `@root(schema=dark)` → `RootCondition` wrapping the inner condition
   - `@parent(hovered)` → `ParentCondition` (optional `direct` for immediate parent)
   - `@own(hovered)` → `OwnCondition` wrapping the parsed inner condition
   - `@supports(display: grid)` → `SupportsCondition`
   - `@(w < 600px)` → `ContainerCondition` (dimension, style, or raw subtypes). The value of a style query, `@($size=2x)`, is read by the parser of style values
   - `@mobile` → Resolved via predefined states, then parsed recursively. A local alias resolves against local, then global aliases; a global alias resolves against global aliases only. A stack of the aliases being resolved stops a cycle

`warnings.ts` has the codes of the warnings, and a way for a test to catch them.

### Why

The condition tree representation enables:

- Boolean algebra operations (simplification, negation)
- Semantic analysis (detect contradictions)
- Flexible CSS generation (different output for media vs. selectors)

### Example

```typescript
// Input
'hovered & @media(w < 768px)'

// Output ConditionNode
{
  kind: 'compound',
  operator: 'AND',
  children: [
    { kind: 'state', type: 'modifier', attribute: 'data-hovered', ... },
    { kind: 'state', type: 'media', subtype: 'dimension', upperBound: { value: '768px', ... }, ... }
  ]
}
```

---

## Stage 1b: Merge Entries By Value

**File:** `exclusive.ts` (`mergeEntriesByValue`)

### What It Does

Collapses parsed entries that share the same value when doing so provably preserves the authored cascade. Only **non-default** entries are merged — an entry with the default state (`_` → `TrueCondition`) is never merged with a non-default entry.

### How It Works

Entries arrive sorted highest-priority-first. For each entry the pass walks already-emitted entries from most-recent backward, looking for the nearest same-value entry where merging is safe. If found, the two entries collapse into one (priority becomes the maximum of the pair, condition becomes the simplified `OR`). Default entries are emitted as singletons and never participate in a merge.

### The Safety Condition

Merging two same-value entries with conditions `C_h` (higher priority) and `C_l` (lower priority) lifts the lower one up to `p_h` and changes the higher-priority "blocker" for every intermediate-priority entry from `!C_h` to `!(C_h | C_l) = !C_h & !C_l`. The added `!C_l` constraint can incorrectly block an intermediate entry that should have won.

The merge is safe iff for every entry `e_m` strictly between them in priority with a different value,

```
simplify(C_m & C_l & !C_h) = FALSE
```

i.e. there is no scenario where the intermediate state could have matched, the lower same-value entry would also have matched, and the higher one would not. This is the only way the merge could leak through and shadow the intermediate state.

An intermediate whose condition always holds (a tautological key, or same-value keys that already merged into one, like `beta | !beta`) is checked like any other. Only the default state `_` and the `__` floor are exempt from the check, and they are always the lowest priorities, so they are never intermediates.

### Why

Without this pass a value map like `{ '@dark': 'red', '@dark & @hc': 'red' }` would create two separate entries that later produce two CSS rules with identical output. Merging before exclusive building keeps the exclusive condition algebra small and avoids duplicate CSS. The safety check ensures we never break the cascade in service of this optimization.

**Why defaults are kept separate:** merging `TRUE | X` collapses to `TRUE`, destroying X's participation in the exclusive cascade. Intermediate-priority states would then lose their `:not(X)` negation, producing overlapping CSS rules.

### Example — Safe merge (still collapses)

```typescript
// { '@dark': 'red', '@dark & @hc': 'red' }
//
// Entries, the highest priority first:
//   priority 1: 'red' when dark & hc
//   priority 0: 'red' when dark
//
// No entry between them has another value, so they merge into one:
//   priority 1: 'red' when (dark & hc) | dark, which simplifies to dark
```

The compound dark/HC dedup pattern `{ _: light, '@dark': dark, '@hc': hc, '@dark & @hc': dark }` also collapses cleanly because `@hc & @dark & !(@dark & @hc)` simplifies to FALSE — the intermediate `@hc` is structurally blocked by the contradiction.

### Example — Unsafe merge (must NOT collapse)

```typescript
// { hovered: 'red', pressed: 'blue', disabled: 'red' }
// Authored cascade: disabled > pressed > hovered.
// Merging hovered (priority 0) with disabled (priority 2) would lift
// hovered to priority 2 and rewrite `pressed`'s exclusive from
// `pressed & !disabled` to `pressed & !disabled & !hovered`, making
// `pressed + hovered` resolve to red instead of blue.

// `simplify(pressed & hovered & !disabled)` is not FALSE — three
// independent modifiers can all be active — so the entries are kept
// separate. Stage 6 `mergeByValue` will later combine the two red
// CSS rules into one selector group, but only after the cascade is
// correctly resolved.
```

---

## Stage 2a: Expand User OR Branches

**File:** `exclusive.ts` (`expandOrConditions`)

### What It Does

Runs **before** `buildExclusiveConditions`. Splits an OR that the author wrote, or that joins states with one value, into sibling entries, each made exclusive against the OR branches that come before it. An OR whose branches all fit in one selector (`hovered | focused`) is left as it is: Stage 7 writes it as `:is()`.

### How It Works

For an entry with condition `A | B | C`:

```
A            (first branch, no prior)
B & !A       (second branch exclusive from first)
C & !A & !B  (third branch exclusive from first two)
```

Each expanded branch gets a `stateKey` suffix like `[0]`, `[1]`, `[2]`. Branches that simplify to `FALSE` are dropped. Branches inherit the original entry's priority.

This pass doesn't sort the branches: only an OR that comes from a negation needs that (Stage 3). A branch with a container query is not excluded: see [Container Queries](#container-queries-are-not-excluded).

### Why

Running this before exclusive building means the Stage 2b negation cascade sees one branch per entry and never has to reason about nested ORs while computing `!prior`. It also avoids emitting overlapping CSS rules: `{ 'compact | @media(w < 768px)': 'red' }` becomes two mutually exclusive entries rather than one rule whose two branches could both match simultaneously.

---

## Stage 2b: Build Exclusive Conditions

**File:** `exclusive.ts` (`buildExclusiveConditions`)

### What It Does

Ensures each style entry applies in exactly one scenario by ANDing each condition with the negation of all higher-priority conditions.

### How It Works

Given entries ordered by priority (highest first):

```
A: value1 (priority 2)
B: value2 (priority 1)
C: value3 (priority 0)
```

Produces:

```
A: A                    (highest priority, no negation needed)
B: B & !A               (applies only when A doesn't)
C: C & !A & !B          (applies only when neither A nor B)
```

Each exclusive condition is passed through `simplifyCondition`. Entries that simplify to `FALSE` (impossible) are filtered out.

Every entry is added to the "prior" list, including one whose condition is `TRUE`. That can be a tautological key, or same-value keys that merged into one in Stage 1b (`alpha: X, '!alpha': X` → `TRUE`). Such an entry always applies at its priority, so negating it correctly makes every lower entry `FALSE`. The default state `_` is `TRUE` too, but it is always the lowest priority, so no entry comes after it.

### `__` fallback floor

An entry flagged `floor: true` (from the `__` key) is the one
exception to the negation cascade above. `buildExclusiveConditions` **pulls the
floor entries out** before the negation pass, builds the remaining entries with a
plain unconditional negation loop, then re-appends each floor with its own
(`TRUE`) condition as the exclusive condition. So the floor **always applies**,
never receives `!prior`, and never negates lower-priority entries. Because its
condition is `TRUE`, Stage 1b `mergeEntriesByValue` already leaves it untouched
(same guard as the default state), so no floor-specific merge handling is
needed.

This exists to fix the _unknown-query hole_: CSS three-valued logic makes
`not(unknown) = unknown`, so next to a container query the default silently
never applies where there is no such container. A `__` floor sidesteps negation
entirely and lets the positive override layer on top via the cascade (see Stage 7's `:where()`
equalization and the ascending-priority post-pass).

Because the floor is **additive** (always emitted, never negated) rather than
mutually exclusive, it differs observably from the default state in two ways
beyond the unknown-query fix: an "empty" higher-priority state (one that emits no
declarations) cannot unset the property — the floor still applies — and when
states emit different declaration sets, the floor's declarations bleed through
wherever a winning state does not override the same property. The default state,
being negated, swaps out cleanly. See [`_` or `__`](dsl.md#_-or-__).

### Why

The rules of one style with different values never overlap, so neither specificity nor the order of the rules decides which value applies.

### Container Queries Are Not Excluded

A container query is unknown where the element has no such container, and so is its negation. So Tasty writes the negation only where the values differ. Rules with one value can overlap:

- An entry doesn't exclude an earlier one that has the same value and a container query. For `{ _: A, hovered: B, '@(card, w < 40x)': A }`, the default is `!hovered`, so it applies outside of a card too.
- No branch of an OR excludes one with a container query, here and in Stages 2a and 3. `@(card, w < 40x) | @(panel, w < 40x)` gives two plain rules, so the second applies in a panel that is in no card. For `{ _: A, 'hovered & @(card, w < 40x)': B }`, the default is `!query` and `!hovered`, not `!query` and `!hovered & query`.

### Example

```typescript
// Style value mapping
{ padding: { _: '2x', 'compact': '1x', '@media(w < 768px)': '0.5x' } }

// After exclusive building (highest priority first):
// @media(w < 768px): applies when media matches
// compact & !@media(w < 768px): applies when compact but NOT media
// !compact & !@media(w < 768px): default, applies when neither
```

---

## Stage 3: Expand De Morgan OR Branches

**File:** `exclusive.ts` (`expandExclusiveOrs`), `materialize.ts` (`sortOrBranches`, `excludeEarlierBranches`)

### What It Does

Runs **after** `buildExclusiveConditions`. Handles ORs that arise **during** exclusive building from De Morgan negation — e.g. when a higher-priority condition `A & B` gets negated into the next entry's exclusive as `!(A & B) = !A | !B`. When such an OR mixes **at-rule** context (`media`, `container`, `supports`, `starting`) with other branches, each branch needs to keep its own at-rule wrapping.

This is the companion to **Stage 2a** (user-OR expansion). The split exists because the two passes have different data and different correctness needs:

| Stage                   | Runs on                                  | Sees ORs from                                        | Sorts branches?              |
| ----------------------- | ---------------------------------------- | ---------------------------------------------------- | ---------------------------- |
| 2a `expandOrConditions` | `ParsedStyleEntry.condition`             | User-authored `\|` in state keys                     | No — user order is stable    |
| 3 `expandExclusiveOrs`  | `ExclusiveStyleEntry.exclusiveCondition` | De Morgan negation inside `buildExclusiveConditions` | Yes — at-rule branches first |

### How It Works

1. Collect top-level OR branches of `exclusiveCondition`.
2. If there is no OR (single branch), the entry is unchanged. Pure selector ORs with no at-rule context are also left alone (materialization handles them via `:is()` / variant merging).
3. Otherwise `sortOrBranches` reorders branches by a rank — `@supports` branches first, then other at-rule branches (media / container / starting), then pure-selector branches. This is load-bearing for correctness (see below).
4. Each branch is made exclusive against prior branches: `branch & !prior[0] & !prior[1] & ...`, then simplified.
5. Impossible branches are dropped; expanded entries get a synthetic `stateKey` suffix like `[or:0]`.

### Why the sort matters

**At-rules before selectors.** Consider `!A | !B` where A is an at-rule (e.g. `@supports(grid)`) and B is a modifier (e.g. `:has(foo)`):

- **With at-rule-first sort** (`!A`, then `!B & A`): the first branch emits "outside `@supports`", the second emits "inside `@supports` with `:not(:has(foo))`". Full coverage.
- **Without the sort** (`!B`, then `!A & B`): the first branch emits `:not(:has(foo))` as a bare selector with no at-rule context — leaking the rule outside `@supports`. The second is incomplete.

**`@supports` before other at-rules (Kleene logic).** A `@supports` feature query is special: anything ANDed with it can become _unknown_ — not simply false — when the feature is unsupported. The canonical case is a feature guard over a dependent query, e.g. `@supports(container-type: scroll-state) & @(scroll-state(scrolled: block-end))` (`S & C`). The default's exclusive is `!(S & C) = !S | !C`, which `simplify` sorts alphabetically into `[!C, !S]`.

- **Expanding `!C` first** emits a bare `@container (not scroll-state(...))` rule. In a browser without `scroll-state` support that query is unknown (not false), so it matches nothing and the default `inset` is never applied — a coverage hole.
- **Expanding `!S` first** yields `!S | (S & !C)`: a bare `@supports (not (container-type: scroll-state))` fallback carrying the default, plus the dependent negation nested inside the supported scope. Full coverage, and the unsupported path never references the guarded query.

Because `!S | (S & !R) ≡ !S | !R` in two-valued logic, this reordering is a no-op for cases without an `@supports` guard. `makeOrBranchesExclusive` (`materialize.ts`) also puts `@supports` first, for ORs that survive nested inside an AND (e.g. `compact & (!S | !C)`).

The pre-build Stage 2a pass doesn't need this because user-authored ORs aren't produced by negation and their branches are expected to apply in each branch's own scope.

### Example (conceptual)

See the comment block on `expandExclusiveOrs` in `exclusive.ts`: a default value whose higher-priority sibling is `@supports(...) & :has(...)` gets an exclusive of `!@supports | !:has`. Expansion yields one branch under `@supports (not ...)` and another under `@supports (...) { :not(:has()) }` instead of a bare `:not(:has())` rule.

---

## Stage 4: Compute State Combinations

**File:** `index.ts` (`computeStateCombinations`)

### What It Does

Computes the Cartesian product of all style entries for a handler, creating snapshots of which value each style has for each possible state combination.

When every input is a direct value rather than a state map, the pipeline skips stages 0–4 and passes one unconditional snapshot directly to the handler. This avoids building exclusive entries and a Cartesian product for ordinary state-free styles.

### How It Works

1. Collect exclusive entries for each style the handler uses
2. Compute Cartesian product: every combination of entries
3. For each combination:
   - AND all `exclusiveCondition` values together
   - `simplifyCondition` the result
   - Skip if simplified to `FALSE`
   - Record the values for each style

### Unset States

The entries of a map without the default state `_` (and without a `__` floor) do not cover every state. A product of such entries alone would call the handler only inside the map's states, and the handler's other styles would not render outside them: `{ display: 'grid', hide: { compact: true } }` would lose `display: grid` without `compact`.

So when a handler has several styles set, `addUnsetRemainder` (`exclusive.ts`) gives such a map one more entry before Stage 2a: an implicit default marked `unset`, at priority 0. Stages 2b–3 turn it into the negation of the map's states, and drop it when those states already cover everything. In its combinations the style is absent from the snapshot, as when it is not set at all, and a combination where every style is unset is skipped.

Next to a container query, that negation is unknown where the element has no such container, and the handler's other styles would be lost: `{ display: 'flex', hide: { '@(card, w < 40x)': true } }` would not be `flex` outside of a card. So the `unset` entry of a map with a container query is a floor, unless the handler only `reads` the style. With a style that it handles, a handler writes at least the properties that it writes without it, so the other rules cover this one. The exception, `row-gap` or `column-gap` next to a `gap` that writes margins, does nothing there. Where several maps have the same query, each combination with a floor has its condition too: `floorsFirst` leaves out a rule that another one with fewer floors overrides in full.

A state with no value (`false`) under a `__` floor that has a value is skipped the same way: `{ minWidth: { __: '20px', wide: false } }` leaves `wide` to the floor, whose own combination already covers it. Without the skip, the handler would get the style unset there and could write a reset over the floor.

```typescript
// { display: 'grid', hide: { compact: true } }
// display: [{ value: 'grid', condition: TRUE }]
// hide:    [{ value: true, condition: compact }, { unset, condition: !compact }]
//
// compact:  { display: 'grid', hide: true }  → display: none
// !compact: { display: 'grid' }              → display: grid
```

### Why

A handler can take several styles: the one of `display` also takes `hide`, `textOverflow` and others. With all the valid combinations, it runs once for each state and always gets the values that apply together.

### Example

```typescript
// The handler takes: ['minWidth', 'maxWidth']
// minWidth has entries: [{ value: '20x', condition: A }, { value: '10x', condition: B }]
// maxWidth has entries: [{ value: '80x', condition: C }, { value: '40x', condition: D }]

// Combinations:
// { minWidth: '20x', maxWidth: '80x', condition: A & C }
// { minWidth: '20x', maxWidth: '40x', condition: A & D }
// { minWidth: '10x', maxWidth: '80x', condition: B & C }
// { minWidth: '10x', maxWidth: '40x', condition: B & D }
```

---

## Stage 5: Call Handlers

**File:** `index.ts` (within `processStyles`)

### What It Does

Invokes style handlers with computed value snapshots to produce CSS declarations.

### How It Works

1. For each state snapshot (condition + values):
   - Call the handler with the values
   - Handler returns CSS properties (e.g., `{ 'padding-top': '16px', 'padding-bottom': '16px' }`)
   - Handler may also return `$` (selector suffix) for pseudo-elements
2. Create computed rules with the condition, declarations, and selector suffix

A handler never gets an empty string. `''`, or only spaces, is no value, as `false` is: `dropEmptyValue` (`../utils/empty-values.ts`) changes it to `false` when the pipeline reads the styles.

### Why

A handler knows the value notation of its styles and the CSS properties that they need.

---

## Stage 6: Merge By Value

**File:** `index.ts` (`mergeByValue`)

### What It Does

Combines rules that have identical CSS output into a single rule with an OR condition.
Zero- and one-rule inputs return unchanged because no merge is possible.

### How It Works

1. Group rules by `selectorSuffix` plus a stable string for declarations (JSON via an internal `declStringCache` `WeakMap` on declaration objects)
2. For rules in the same group:
   - Merge their conditions with OR
   - `simplifyCondition` the resulting condition
3. Output one rule per group

### Why

Different state combinations might produce the same CSS output. Rather than emitting duplicate CSS, we combine them into a single rule. This reduces CSS size and improves performance.

### Example

```typescript
// Before merging:
// condition: A → { color: 'red' }
// condition: B → { color: 'red' }

// After merging:
// condition: A | B → { color: 'red' }
```

---

## Stage 7: Materialize CSS

**File:** `materialize.ts` (`conditionToCSS`, `materializeComputedRule` in `index.ts`)

### What It Does

Converts condition trees into actual CSS selectors and at-rules.

### How It Works

1. **Condition to CSS components** (`conditionToCSS`): Walk the condition tree and build `SelectorVariant` data:
   - `ModifierCondition` → attribute selectors (e.g. `[data-hovered]`); optional `operator` (`=`, `^=`, `$=`, `*=`)
   - `PseudoCondition` → pseudo-class (e.g. `:hover`)
   - `MediaCondition` → `@media` (dimension, feature, or type)
   - `ContainerCondition` → `@container` (dimension, style query, or raw)
   - `RootCondition` → `rootGroups` / root prefix fragments
   - `ParentCondition` → `parentGroups` / ancestor selectors (`direct` → child combinator path)
   - `OwnCondition` → `ownGroups` on the **styled** element (sub-element / `&` scope), optimized with `optimizeGroups`
   - `SupportsCondition` → `@supports` at-rules
   - `StartingCondition` → `@starting-style` wrapper

2. **AND / OR on variants**: AND merges variant dimensions; OR yields multiple variants (later merged into `:is()` / `:not()` groups where appropriate). An AND of ORs multiplies their variants, which drops the combinations that contradict each other. When more than `MAX_EXPANDED_VARIANTS` are left, an OR joins as one `:is()` group instead, so independent keys add to the selector rather than multiply it. Alternatives in different at-rules, or on the root, a parent or a sub-element, can't share an `:is()` and still multiply.

3. **Contradiction detection**: During variant merging, impossible combinations are dropped (e.g. conflicting media, root, or modifier negations).

4. **`materializeComputedRule`**: Groups variants by sorted at-rules plus root-prefix key; within each group, `mergeVariantsIntoSelectorGroups` merges variants that differ only in flat modifier/pseudo parts; builds selector strings and emits one or more `CSSRule` objects. The rule's `order` hint (cascade priority) is propagated here for the post-pass sort.

5. **`:where()` specificity equalization**: Every stateful part of the selector is wrapped in `:where(...)` so it contributes **zero specificity**:
   - the flat root modifiers + pseudos and the root element's `:is()`/`:not()` groups are combined into one `:where(...)` (`buildSelectorFromVariant`);
   - the sub-element (`@own`) groups are wrapped in a **separate** `:where(...)` so the sub-element's structural `[data-element="X"]` specificity is preserved while its states are zeroed. When the suffix ends in a pseudo-element, these are the pseudo-element's own states and stay after it (`::part(label):where(:hover)`). States a pseudo-element can't have (attributes, modifiers, classes, tree-structural pseudo-classes) are dropped with a `PSEUDO_ELEMENT_STATE_IGNORED` warning before Stage 0, using the CSS language alone, never per-browser support (`pseudo-element-states.ts`). A direct selector that ends in a pseudo-element (`.card::before`) is rendered separately: its root states are checked the same way and go after the pseudo-element, its `@parent` segments before it, at the `pseudoElementAt` each `CSSRule` records;
   - `@parent` ancestors (`parentGroupsToCSS`) become `:where(... *)` / `:where(:not(... *))`;
   - the `@root` context prefix (`rootStateToPrefix`) becomes `:where(:root...)` (zeroing the `:root` pseudo too). A part of a direct selector can be the root itself, as in `html .card` or `[data-schema]`, and an ancestor prefix would ask for a `:root` around it. So the state is a test next to it, `html .card:where(:root[data-schema="dark"], :root[data-schema="dark"] *)`, and just `:root:where([data-schema="dark"])` for `:root`. Only tags and classes, such as `body` or `.card`, take the prefix.

   The only specificity anchors that remain are the doubled component class (`.tXX.tXX`, added by the injector) and sub-element `[data-element]` attributes. Because Stage 2b already makes ordinary rules mutually exclusive, zeroing specificity never changes _which_ rule matches — it only makes additive layering (`__` fallback floor, `@starting-style`) resolve deterministically by source order (see the post-pass). Canonical sorting/dedup/subsumption still run first; `:where()` is only the final wrapper, and both output paths (injector and direct-selector / SSR) consume the same wrapped fragments.

### Why

CSS has different mechanisms for different condition types:

- Modifiers → attribute selectors
- Media queries → `@media` blocks
- Container queries → `@container` blocks, one for each container name, and without a name one for each feature, because a browser takes the nearest container that can answer everything in a query
- Root state → `:root` / root groups
- Supports → `@supports` blocks

The materialization layer handles these differences while maintaining the logical semantics of the condition tree.

### Output Structure

```typescript
interface CSSRule {
  selector: string | string[]; // Selector fragment(s); array when OR’d selector branches
  declarations: string; // CSS declarations (e.g. 'color: red;')
  atRules?: string[]; // Wrapping at-rules
  rootPrefix?: string; // Root state prefix
  rootState?: string; // Root-state segment without its :root anchor, for a direct selector that can be the root
  pseudoElementAt?: number[]; // Per selector fragment, where a direct selector's pseudo-element goes
  startingStyle?: boolean; // Wrap declarations in @starting-style
  layer?: number; // Rules with this selector merge only within a layer
  // Internal, for the post-pass:
  order: number; // Cascade order hint (ascending source priority)
  level?: number; // Of two rules with one source, the higher level has to win
  source?: number; // The handler, or the shorthands and longhands of a selector
}
```

When `renderStyles` runs **without** a selector, returned rules include `needsClassName: true` (compatibility field for the injector); that flag is not part of `CSSRule` (defined in `materialize-types.ts`).

---

## Condition Types

**File:** `conditions.ts`

### ConditionNode Hierarchy

```
ConditionNode
├── TrueCondition     (matches everything)
├── FalseCondition    (matches nothing)
├── CompoundCondition (AND/OR of children)
└── StateCondition
    ├── ModifierCondition    (data attributes; optional value + match operator)
    ├── PseudoCondition      (CSS pseudo-classes: :hover)
    ├── MediaCondition       (subtype: dimension | feature | type)
    ├── ContainerCondition   (subtype: dimension | style | raw)
    ├── RootCondition        (inner condition under :root)
    ├── ParentCondition      (@parent(...); optional direct parent)
    ├── OwnCondition         (@own(...); scoped to styled / sub-element)
    ├── SupportsCondition    (@supports(...))
    └── StartingCondition    (@starting-style wrapper)
```

### Key Operations

- `and(...conditions)`: Create AND with short-circuit and flattening
- `or(...conditions)`: Create OR with short-circuit and flattening
- `not(condition)`: Negate with De Morgan's law support
- `getConditionUniqueId(condition)`: Get canonical ID for comparison

---

## Simplification

**File:** `simplify.ts`

### What It Does

Applies boolean algebra rules to reduce condition complexity and detect impossible combinations.

### Rules Applied

1. **Identity Laws**:
   - `A & TRUE = A`
   - `A | FALSE = A`

2. **Annihilator Laws**:
   - `A & FALSE = FALSE`
   - `A | TRUE = TRUE`

3. **Contradiction Detection**:
   - `A & !A = FALSE`

4. **Tautology Detection**:
   - `A | !A = TRUE`

5. **Idempotent Laws** (via deduplication):
   - `A & A = A`
   - `A | A = A`

6. **Absorption Laws**:
   - `A & (A | B) = A`
   - `A | (A & B) = A`

7. **Range intersection**: For **media and container** dimension queries, impossible ranges simplify to `FALSE` (e.g. `@media(w > 400px) & @media(w < 300px)`). Ranges with compatible bounds are also merged in place (`w >= 400 & w <= 800` → a single bounded range); of two equal bounds, the exclusive one wins. Negated bounds stay as they are here: the exclusive pass and the boolean reductions find a term's complement by its unique id, and a merged range would hide it. Materialization merges them instead (`andToCSS`), where a negated single bound is the opposite bound: `not (w >= 640px) & w >= 480px` → `480px <= w < 640px`. A negated range with two bounds excludes a band and stays a term of its own. Only bounds in the same unit are compared: `600px` and `40em` are never merged or found contradictory, because a query `em` follows the user's default font size. A bound with no numeric value (`calc(…)`) and a range whose two bounds use different units are left as they are.

8. **Tests of one attribute** (`value-tests.ts` says which values pass each test):
   - Conflicts: `size=big & size=small = FALSE`, `size^=b & !size = FALSE`
   - Negations that say nothing new: `size=big & !size^=s = size=big`

9. **Style queries of one property and container**: the same rules, with one exception. `style(--size)` is false for a property that has its initial value, so it is independent of `style(--size: 0px)`.

10. **Complementary factoring** (OR context): `(A & B) | (A & !B) = A`. Also works on **compound complements** — if two AND-clauses differ only by a child that is a compound negation of the other (e.g. `X` vs `!X` where X is itself `(P & Q)`), the clauses factor correctly.

11. **Consensus / resolution** (AND context, dual of #10): `(A | B) & (A | !B) = A`. It removes overlapping selectors that come from the OR branches of compound states.

12. **Cross-level pruning** (AND context, `pruneContradictedOrBranches`): `A & (!A & X | Y) = A & Y`. Each branch of an OR is tested against the OR's siblings, but only the related ones: terms linked by a chain of shared relation keys (`relationKeys`: a modifier's attribute, what a `@root` or `@own` state wraps, the type of a media or container state, the state itself otherwise). Unrelated terms can't contradict a branch, and testing against them would re-simplify their ORs once per branch, which is exponential in the number of ORs. For related terms, `MAX_PRUNE_DEPTH` bounds how deep the tests nest. A check that compares two kinds of state must make them share a key.

### Why

It makes the CSS shorter, and finds impossible combinations before they become rules.

---

## Caching Strategy

The caches with a size are LRU:

| Cache             | Size | Key                                                                                                                                           | Purpose                                                    |
| ----------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `pipelineCache`   | 5000 | `pipelineCacheKey \|\| stringifyStyles(styles)`                                                                                               | Skip full pipeline for identical styles                    |
| `parseCache`      | 5000 | `trimmedStateKey + '\0' + (isSubElement ? '1' : '0') + '\0' + (localPredefinedStates non-empty ? JSON.stringify(localPredefinedStates) : '')` | Skip re-parsing identical state keys in context            |
| `simplifyCache`   | 5000 | `getConditionUniqueId(node)`                                                                                                                  | Skip re-simplifying identical conditions                   |
| `conditionCache`  | 3000 | `getConditionUniqueId(node)` in `conditionToCSS`                                                                                              | Skip re-materializing identical conditions                 |
| `variantKeyCache` | —    | `WeakMap<SelectorVariant, string>`                                                                                                            | Stable string keys for variants during materialization     |
| `declStringCache` | —    | `WeakMap<Record<string,string>, string>`                                                                                                      | Stable JSON keys for declaration objects in `mergeByValue` |

---

## Example Walkthrough

### Input

```typescript
const styles = {
  color: {
    _: '#white',
    '@media(prefers-color-scheme: dark)': '#dark',
    hovered: '#highlight',
  },
};
```

### Stage 1: Parse Conditions

```
_ → TrueCondition
'@media(prefers-color-scheme: dark)' → MediaCondition(subtype: 'feature', feature: 'prefers-color-scheme', featureValue: 'dark')
'hovered' → ModifierCondition(attribute: 'data-hovered')
```

### Stage 0 + 1b: Normalization

No compound AND keys, no same-value duplicates — the value map is unchanged.

### Stage 1 + 2a: Parse and expand user ORs

No user ORs — three entries pass through unchanged.

### Stage 2b + 3: Exclusive conditions + De Morgan expansion

Processing order (highest priority first): `hovered`, the media query, default. Below, `@dark` stands for the query.

```
hovered: [data-hovered]
@dark & !hovered: @dark & :not([data-hovered])
!hovered & !@dark: :not([data-hovered]) & not @dark
```

The default entry's exclusive is `!hovered & !@dark` — no top-level OR, so Stage 3 expansion does nothing. If a higher-priority entry had been `@dark & :has(foo)`, the default's exclusive would have expanded via De Morgan into two at-rule-aware branches (see Stage 3 for that scenario).

### Stages 4–5: Compute combinations and call handler

Single style, three snapshots; the `color` handler emits `color` plus a `--current-color` variable.

### Stage 6: Merge by value

Each snapshot yields distinct declarations; no merge.

### Stage 7: Materialize CSS

Using `renderStyles(styles, '.t1', { doubleSelector: true })`. The injector doubles the class the same way (`.t1.t1`) so Tasty owns specificity without `!important`, and every state is wrapped in `:where()` so it adds none. Rules come out in ascending priority:

```css
@media (not (prefers-color-scheme: dark)) {
  .t1.t1:where(:not([data-hovered])) {
    color: var(--white-color);
    --current-color: var(--white-color);
  }
}
@media (prefers-color-scheme: dark) {
  .t1.t1:where(:not([data-hovered])) {
    color: var(--dark-color);
    --current-color: var(--dark-color);
  }
}
.t1.t1:where([data-hovered]) {
  color: var(--highlight-color);
  --current-color: var(--highlight-color);
}
```

---

## Key Design Decisions

### 1. Exclusive Conditions Over CSS Specificity

The pipeline writes rules that never overlap, rather than rely on the cascade. The exceptions are the `__` floor and `@starting-style`, which other rules layer over, and [rules with one value](#container-queries-are-not-excluded).

### 2. OR Handling in Three Layers

An OR is handled where that is the simplest:

1. **An OR in a state key, with branches in different contexts** (Stage 2a, `expandOrConditions`): `'compact | @media(w < 768px)'` is split into exclusive entries **before** exclusive building, so the negations don't have nested ORs.
2. **An OR from a negation** (Stage 3, `expandExclusiveOrs`): `!(A & B)` is `!A | !B`. Branches with at-rules are split, with `sortOrBranches`, so that each keeps its at-rules.
3. **An OR of selectors only** (Stage 7): it stays whole until `conditionToCSS`, which writes `:is()` and `:not()` groups or a selector list.

### 3. Cache Keys Keep the Order of States

A state map resolves by key order, so `{ _: A, checked: B, disabled: C }` and `{ _: A, disabled: C, checked: B }` are different styles and must get different keys (and classes). So do the style names of a sub-element, because its rules follow their order: after `borderTopColor`, a `borderBlockColor` sets the same edge again. Only the names at the top level of a chunk are sorted before they are rendered. `stringifyStyles` (pipeline cache) and `generateChunkCacheKey` (class allocation) both follow this rule.

---

## Testing Priority

Every stage above is an optimization that must leave one thing unchanged: in any state, the value that applies is the value of the last authored key whose condition holds. `packages/core/src/test/state-oracle.ts` states that rule directly, with none of the pipeline's machinery, and two suites compare the pipeline against it:

- `packages/core/src/pipeline/exclusive.test.ts` (Node) evaluates the conditions after each of Stages 0–3 on thousands of generated maps, and names the stage that disagrees. It also checks that the `unset` entry of a map without a default applies exactly where no key holds.
- `packages/core/src/pipeline/state-priority*.test.ts` (browser, split by kind so that they run in parallel) renders hand-written, permuted, and generated maps to CSS, applies every combination of states (modifiers, value modifiers, `:has()`, `@root`, `@parent`, `@own`, media, supports), and compares what the browser computes against the oracle. It also checks that rules stay mutually exclusive, which a correct computed value alone can hide. It runs through the pipeline, the runtime injector, and the SSR collector, with all maps mounted at once so a cache-key collision shows up. It also renders two maps on styles one handler reads (`minWidth` and `maxWidth`) and checks that each resolves by its own map, whatever the other one is.

A change to any stage should keep both green. When a generated map fails, the message includes the map, the failing states, and the CSS; the map is usually worth adding to the hand-written cases once it is reduced.
