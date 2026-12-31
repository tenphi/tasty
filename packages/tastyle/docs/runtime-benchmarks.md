# Runtime Benchmarks

What Tasty costs, how it is measured, and how to repeat it. The numbers are from Tasty 3 on an Apple M3 Pro, with React 19.2.8, Chromium 151 and Node 24.18.0. Each range is from three runs in a row.

| Question | Answer |
| --- | --- |
| What does Tasty add to the first paint? | On Slow 4G about 260 ms, nearly all of it the transfer of the library. With a fast link and CPU, too little to measure: [Page-load cold start](#page-load-cold-start) |
| What does an element cost? | About 0.5 us for each `tasty()` element in a render: [Empty wrapper](#empty-wrapper-overhead) |
| What does a new style cost? | About 6 us for each rule when many are written together: [Generation and injection](#cold-generation-and-injection) |
| What does a state change cost? | About 1.2 us, and no new CSS: [Interaction](#steady-state-interaction) |

So on a slow link the size of the bundle matters most. After that, it is repeated work: keep styles outside of render, reuse them, and [extract CSS at build time](tasty-static.md) or [render it on the server](ssr.md) where nothing has to change in the browser.

Don't add these numbers up to estimate an app. Each describes one path, and the browser's own work (style resolution, layout, paint) depends on your page. Use a production profile to decide if a cost matters.

## Reproducing the Results

| Command | What it measures |
| --- | --- |
| `pnpm bench` | Parsing and generation, in Node |
| `pnpm bench:overhead` | The React cost of an empty `tasty({})` |
| `pnpm bench:injection` | New CSS, compared with the same CSS already on the page |
| `pnpm bench:interaction` | Mod changes, and small subtrees that open and close |
| `pnpm bench:tree` | An update of 1,000 elements that share 20 styles: with plain classes, with known styles and with new styles |
| `pnpm bench:cold-start` | A page load, with a throttled network and CPU. Run `pnpm build` first |

All of them run production code, and all but the first run it in headless Chromium. In a new checkout, `pnpm test:setup` downloads it.

- **Use an idle machine, and run one suite at a time.** Machine load moves the absolute times by several percent. The difference between the raw and the Tasty case stays, so read that.
- **On a laptop, use AC power and turn Low Power Mode off.** It caps the frequency of the CPU, which made every case slower, by 26% in the median, and looks like a slower library rather than noise. On a Mac:

  ```bash
  pmset -g ps | head -2             # want 'AC Power'
  pmset -g | grep -i lowpowermode   # want 0
  ```

- The timer of the browser has a resolution of 0.1 ms. So a sample repeats an operation many times, and the results divide the difference by that number.

## Comparing a Change

```bash
pnpm bench:compare
pnpm bench:compare --suites node,injection --rounds 4
```

`pnpm bench:compare` runs the benchmarks on the commit where the branch left `origin/main` and on the working tree, and prints the change of each case in ops/sec. The base has its own checkout and install in the system's temporary folder.

| Option | Default | Description |
| --- | --- | --- |
| `--suites` | All | `node` (`pnpm bench`), `overhead`, `injection`, `interaction` and `tree`. A change of the pipeline moves `node` and `injection` first. A change of `tasty()` moves `overhead`, `interaction` and `tree` |
| `--rounds` | `2` | How many times each side runs. Use an even number: the side that runs first is a few percent faster, and the rounds take turns. Each case keeps its median |
| `--threshold` | `10` | The slowdown, in percent, that counts |
| `--base` | Where the branch left `origin/main` | Another commit to compare with |
| `--chromium` | The one of `pnpm test:setup` | The path of another Chromium |

It exits with 1 when a case is slower than the threshold, when a run failed, or when no case ran on both sides. After a failed run, the report has the cases that finished, and marks those with fewer rounds.

**A slowdown is real only in a case that runs the code you changed.** On a shared or virtual machine, the same code moves by 5–10% between runs. The browser suites pair each Tasty case with a raw one: read the Tasty case against the raw case from the same run.

## Core Style Pipeline

One call, in Node:

| Operation | ops/sec | Latency (mean) |
| --- | ---: | ---: |
| `renderStyles` — 5 flat properties (cold) | 143,000–158,000 | 6.3–7.0 us |
| `renderStyles` — state map with media/hover/modifier (cold) | 31,000–36,000 | 28–32 us |
| `renderStyles` — OR state map across contexts (cold) | 13,000–14,000 | 71–76 us |
| `renderStyles` — same styles (cached) | > 9,830,000 | < 0.10 us |
| `parseStateKey` — simple key like `:hover` (cold) | 1,910,000–1,980,000 | ~0.50 us |
| `parseStateKey` — value modifier key (cold) | 1,120,000–1,160,000 | ~0.90 us |
| `parseStateKey` — complex OR/AND/NOT key (cold) | 341,000–357,000 | 2.8–2.9 us |
| `parseStateKey` — any key (cached) | > 4,900,000 | < 0.20 us |
| `parseStyle` — value tokens like `2x 4x` (cold) | 575,000–605,000 | ~1.7 us |
| `parseStyle` — color tokens (cold) | 1,160,000–1,240,000 | 0.80–0.90 us |
| `parseStyle` — layered functions (cold) | 175,000–184,000 | 5.4–5.7 us |
| `parseStyle` — any value (cached) | > 29,500,000 | < 0.03 us |

- A cold case has new input in each call, so no cache helps. A cached case repeats one input.
- The runs differ by 1–7% for most cases, and by 10–16% for the cold `renderStyles` cases.
- React, the DOM and the injection of the CSS are not in these numbers.
- A case that takes less than about a microsecond times 1,000 calls in each sample, and its group says so. Divide its mean by 1,000. The cached rows above timed one call, clock included, so they are upper bounds.

The benchmarks are next to the code that they run: [`pipeline.bench.ts`](https://github.com/tenphi/tasty/blob/main/packages/core/src/pipeline/pipeline.bench.ts), [`parseStateKey.bench.ts`](https://github.com/tenphi/tasty/blob/main/packages/core/src/pipeline/parseStateKey.bench.ts), and those in [`packages/core/src/parser`](https://github.com/tenphi/tasty/tree/main/packages/core/src/parser).

## Empty Wrapper Overhead

Even `tasty({})` is a component between its parent and the HTML element: React keeps one more fiber, and Tasty reads and passes on the props. This is the least that an element costs, without any styles.

[`tasty-overhead.bench.tsx`](https://github.com/tenphi/tasty/blob/main/packages/react/src/tasty-overhead.bench.tsx) compares 10,000 `<div className>` siblings with 10,000 elements of one `tasty({})` component, with the same props:

| Work on 10,000 siblings | Raw elements | `tasty({})` | Extra per element |
| --- | ---: | ---: | ---: |
| Mount + remove | 4.2–4.3 ms | 9.2–9.7 ms | 0.50–0.54 us |
| Rerender, same host props | 1.2–1.3 ms | 6.3–6.5 ms | 0.51–0.52 us |
| Rerender, change one host attribute | 2.5–2.7 ms | 11.2–11.6 ms | 0.86–0.91 us |

Read the last column, not the ratio of the two times: the raw elements do nearly nothing here. The elements are outside the page, so layout and paint are not included, and every commit is in `flushSync()`.

## Cold Generation and Injection

[`tasty-injection.bench.ts`](https://github.com/tenphi/tasty/blob/main/packages/core/src/tasty-injection.bench.ts) measures the extra work when Tasty generates and writes CSS that an equal page already has. Both sides add the same elements with their classes and read a computed color. React is not part of it.

| Workload | CSS already there | Tasty | Extra |
| --- | ---: | ---: | ---: |
| One new rule, then the browser resolves styles | 2.6–3.0 us | 102.8–107.0 us | 100.3–104.3 us |
| 1,000 new rules, then the browser resolves styles once | 1.69–1.79 ms | 7.42–7.67 ms | 5.73–5.94 ms |
| The same, for each rule | - | - | 5.7–5.9 us |

A rule alone costs 17–18 times more than a rule in a group, because the browser resolves styles after each write. That part doesn't depend on Tasty. The group shows the cost of Tasty itself, so a change of the engine is visible there.

A style that is already known costs none of this.

## Steady-State Interaction

After the page has loaded, an app mostly changes mods (hovered, pressed, selected) on one element at a time, and opens and closes small subtrees such as menus. [`tasty-interaction.bench.tsx`](https://github.com/tenphi/tasty/blob/main/packages/react/src/tasty-interaction.bench.tsx) compares both with raw elements and a hand-written stylesheet:

| Workload | Raw elements | Tasty | Extra |
| --- | ---: | ---: | ---: |
| 300 mod changes of single elements, in a tree of 100 | 1.7–1.8 ms | 2.0–2.1 ms | 1.2–1.3 us for each change |
| 20 times mount + unmount of 200 elements | 5.2–5.4 ms | 8.3–8.6 ms | 0.77–0.81 us for each element |

- **A mod change writes no CSS.** The rules for all states of an element are written when it first renders. What is left is the work on props and mods.
- **A menu that opens again costs only its components**, because its styles are known.

The tree is small, and the styles are resolved once for each sample. In a large tree, or with a style resolution after each change, React and the browser take about 70 us for a change on both sides, which hides the difference.

## Page-Load Cold Start

[`scripts/cold-start`](https://github.com/tenphi/tasty/tree/main/scripts/cold-start) measures what a visitor waits for, from the request to the first contentful paint, in Chromium with a throttled network and CPU. Three pages show the same 50 components:

- **baseline**: server-rendered, with a stylesheet and no Tasty in the browser.
- **runtime**: Tasty generates the CSS in the browser.
- **prewarm**: the same, after one `computeStyles()` call before the first component renders.

The files are compressed with Brotli, as a static host sends them. The bundle is 51.5 KB compressed and 180 KB decoded, and has only what the page imports. The same bundle of Tasty 4 is 54 KB compressed and 171 KB decoded, so its transfer takes a little longer than measured here. First contentful paint, the median of three full runs with 5 loads each:

| Link / CPU | baseline | runtime | prewarm | Cost of Tasty | Noise |
| --- | ---: | ---: | ---: | ---: | ---: |
| No throttling, 1x | 36 ms | 40 ms | 40 ms | +4 ms | 0 ms |
| Fast 4G, 1x | 628 ms | 672 ms | 688 ms | +44 ms | 20 ms |
| Slow 4G, 1x | 2044 ms | 2308 ms | 2308 ms | +264 ms | 24 ms |
| No throttling, 4x CPU | 112 ms | 144 ms | 144 ms | +32 ms | 16 ms |
| Fast 4G, 4x CPU | 656 ms | 728 ms | 736 ms | +72 ms | 4 ms |
| Slow 4G, 4x CPU | 2064 ms | 2360 ms | 2360 ms | +296 ms | 8 ms |

The noise is how much the baseline page, which has no Tasty, differs between the runs. A cost close to it says only "too small to measure this way". One run is not enough: the first of the three had +72 ms for Fast 4G, 1x.

**The cost is the transfer, not the work.** On Slow 4G, 263 of the 264 ms are the transfer:

| Phase (Slow 4G, 1x) | baseline | runtime | prewarm |
| --- | ---: | ---: | ---: |
| js+css transfer | 1423 ms | 1686 ms | 1690 ms |
| module compile (shared) | 3.5 ms | 3.3 ms | 3.0 ms |
| tasty top-level execute | - | 1.2 ms | 0.8 ms |
| `configure()` | - | 0.6 ms | 0.4 ms |
| prewarm | - | - | 3.3 ms |
| render 1st component | 3.0 ms | 7.3 ms | 1.9 ms |
| render 49 more | 1.3 ms | 5.2 ms | 3.8 ms |

- The baseline waits for its stylesheet before the first paint, and the other pages have none. That is a real difference between the two ways to deliver CSS, so the cost above is not only the work of Tasty.
- **Prewarming moves work, it doesn't remove it.** Without it, the first styled render takes about 5.4 ms more, because the browser compiles the engine then. A call of `computeStyles()` earlier takes that time instead. Do it only when the page is idle before a render that must be fast.
- With a 4x slower CPU, compiling the modules takes 19 ms instead of 2.6 ms.
- **Memory:** after a garbage collection, the runtime page holds about 985 KB more than the baseline (2,605 KB and 1,619 KB): caches, the injector's registry and the CSS.
