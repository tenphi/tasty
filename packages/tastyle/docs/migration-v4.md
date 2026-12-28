# Migrate from Tasty 3 to Tasty 4

Tasty 4 has new package names, clearer state keys and fewer old forms. A command changes most of your code. It also lists most of what you have to change by hand.

- **On Tasty 2?** [Go to Tasty 3](migration-v3.md) first.
- **The docs of Tasty 3** are in [`docs/` at the tag `v3.27.1`](https://github.com/tenphi/tasty/tree/v3.27.1/docs).

## Who has to do what

| You maintain                                                                                      | What to do                                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| An app                                                                                            | [The steps](#the-steps), in order.                                                                                                            |
| A UI library built on Tasty                                                                       | The same steps. Release the library [before its apps](#a-ui-library-and-its-apps).                                                            |
| An app that gets Tasty only from a UI library                                                     | Nothing until the library has a version for Tasty 4. **Before you install it**, read [A UI library and its apps](#a-ui-library-and-its-apps). |
| A project with server rendering, `tastyStatic()`, custom handlers, or tools that read Tasty's CSS | The steps, and the matching parts of [Special cases](#special-cases).                                                                         |

**What gets better:** state keys are easier to read, URLs and names keep their capitals, Server Components in Next.js keep their styles in a Suspense fallback and after a navigation, and `@starting` works in `tastyStatic()`. Most of the generated CSS is the same as before, so do not expect a faster or a smaller app. Only pages in Next.js that use Tasty in Server Components alone [load much less JavaScript](ssr.md#pages-without-tasty-in-the-browser). Both versions can run on one page, so a large project can move in parts.

## The steps

### 1. Prepare on Tasty 3

1. If your app uses a UI library built on Tasty, look for its version for Tasty 4. If there is none, read [A UI library and its apps](#a-ui-library-and-its-apps) before you go on.
2. Update React, Node.js, Next.js and ESLint to the [new minimum versions](#minimum-versions). Tasty 3 works with them too.
3. Update `@tenphi/tasty` to the latest 3.x, and `@tenphi/eslint-plugin-tasty` to its latest version.
4. Run the linter with its fixes: `npx eslint . --fix` or `npx oxlint --fix`. The rule `tasty/prefer-fill-mix` rewrites most of the fills that Tasty 4 does not accept.
5. Check that the app works, and commit.

### 2. Run the command

Keep Tasty 3 installed for this step, because the command also looks at the installed packages. Run it in the root folder of the package or the repository.

First save the report. This changes no files:

```sh
npx tastyle migrate --dry-run | tee ../tasty-4-report.txt
```

Then change the files. With Yarn Plug'n'Play, write `yarn dlx` in place of `npx`:

```sh
npx tastyle migrate
```

- **Commit first.** The command refuses to run with uncommitted changes.
- **Run it once.** `_` is valid in both versions, but it means something else in each. A second run would break your styles, so the command refuses it.
- **Run it on the whole package**, not on one folder of it. Git submodules need their own run.
- **Commit the result on its own**, before you change anything else. This makes the review easier, and [open branches](#branches-with-tasty-3-code) need this commit.
- **Do not use `--force`**, with one exception: the command says that your code looks like Tasty 4, and you are sure that it never ran on this code. Commit first then too, because `--force` turns off all checks.

See also [what the command does for you](#what-the-command-does-for-you).

### 3. Install

1. If the report has the heading "Upgrade these in the same change", update what it lists. Glaze has to be 3.6 or later: an older version writes the old state keys.
2. Install the packages. The command has already put the new names in `package.json`. pnpm and Yarn can refuse a release that is only hours old. Then add `'@tastyle/*'` and `tastyle` to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, or to `npmPreapprovedPackages` in `.yarnrc.yml`.
3. Run your formatter, and commit. The new names have another length, so some lines break in another place.

### 4. Fix the rest

1. **Work through the report**, one heading after the other. It gives the file and the line of each place.
2. **Run the type check, then the linter with its fixes.** Do not skip the linter: the report leaves out the [keys and values that Tasty can't read](#keys-and-values-that-tasty-cant-read). The new linter also finds [problems that the old one missed](#the-eslint-plugin).
3. **Run these searches.** They show what the report, the types and the linter can miss. Not each result is a problem. Each comment is a heading in [Changes that need a person](#changes-that-need-a-person), which says what to change.

   ```sh
   # State keys: code that tests or sorts them
   rg "[!=]==? ?(''|\"\")|\b(key|state)(Key|Name)? (\?|&&|\|\|) |if \(!?(key|state)(Key|Name)?\)|\.sort\(" .
   # State keys: helpers that go through a map, whatever they call its keys
   rg "Object\.(keys|entries)\(" .
   # Operators in a state: states that your code joins
   rg "\} & | & \\$\{|['\"\`] & | & ['\"\`]" .
   rg "\\$\{[^}]*\} [|^] | [|^] \\$\{|\+ ['\"\`] ?[|,^] |join\(['\"\`] ?[|,^] ?['\"\`]\)" .
   # fill takes one color: colors in a constant
   rg "['\"\`]#[^'\"\`+]*[ ,] *(#|\\$\{)|\},? #" .
   # Components are functions
   rg "\b(useState|set[A-Z]\w*)(<.*>)?\([^)'\"]*\b[A-Z]\w*[a-z]" .
   rg "typeof [\w.]+ [!=]=+ .function|isFunction\(" .
   # Styles that mean something else: a time after an easing, a side or a limit
   rg "transition.*(ease|ease-in|ease-out|linear|\)) \(?[\d.$]" .
   rg "([pP]adding|[mM]argin)(Top|Right|Bottom|Left)\b|\b(min|max)(Width|Height|BlockSize|InlineSize)\b" .
   # Styles that mean something else: borders and corners, then selectors, empty values and scroll sides
   rg "\bborder(Top|Right|Bottom|Left)['\"]?: |[bB]order['\"]?: .*['\"\`][^'\"\`]+,|radius['\"]?: .*/|outline.*\b(thin|medium|thick)\b" .
   rg "\\$['\"]?: ?['\"\`](:|.*\w [.:\[])|\w['\"]?: ?(''|\"\")[, ]|scroll\w+['\"]?: ?['\"\`](top|right|bottom|left)" .
   # Backgrounds and transitions
   rg "\bbackground['\"]?\]?[:=]" .
   rg "transition.*(fill|image)" .
   # Names keep their case
   rg "(container(Name)?|grid\w+|counter\w*|viewTransitionName|listStyleType|preset|content)(: |=)(\{ ?.*?: )?['\"\`]+[^'\"\`]*[A-Z]" .
   rg "url\([^)]*[A-Z]" .
   # A number in lineHeight is a ratio
   rg "lineHeight['\"]?(: |=\{)(\{ ?.*?: )?[\d.]" .
   ```

4. **Read the headings in [Special cases](#special-cases)**, and the sections that are about your project.

`rg` is [ripgrep](https://github.com/BurntSushi/ripgrep). Run it in the root folder. If a generated file fills your terminal, add `-M 200`.

### 5. Test

1. Run your tests. [Class names in snapshots change](#tests).
2. Start the app in development and read the console. Messages from Tasty start with `[Tasty]`. In Vite you can see messages about old problems, because Tasty 3 showed few of them there.
3. Compare the pages with the old version: backgrounds, hover and disabled states, animations and dark mode. Do it with a production build too.

Something fails? See [Errors and what to do](#errors-and-what-to-do).

### Branches with Tasty 3 code

Do not merge Tasty 3 code into Tasty 4 code: the command refuses mixed code. Move each open branch first:

1. Merge the last commit of `main` before the migration into the branch.
2. Install, so that the branch has Tasty 3. Run `npx tastyle migrate` and commit.
3. Run `git merge -s ours <commit>` with the commit of `main` that has only the result of the command. This tells Git that the branch has these changes already. Without it, you get conflicts in files that the branch never changed.
4. Merge `main`, and install.

Step 3 works only if that commit is in `main`, so do not squash it. If Tasty 3 code gets into `main` anyway, change its maps by hand: `_` to `__` first, then `''` to `_`. The lint rule `tasty/valid-state-key` finds only the `''`. Then [add the parentheses](#operators-in-a-state) to states such as `a | b & c`, and look for [styles that mean something else](#styles-that-mean-something-else).

### A UI library and its apps

**Move the library first**, and release it as a new major version. In its peer dependencies, the command changes the name of Tasty. Change the rest yourself:

```diff
  "peerDependencies": {
-   "@tenphi/tasty": "^3.27.0",
-   "react": "^18.0.0 || ^19.0.0"
+   "@tastyle/react": "^4.0.0",
+   "@tastyle/core": "^4.0.0",
+   "react": "^19.0.0"
  }
```

You need `@tastyle/core` here if you publish types that use Tasty, such as the types of `tasty()` components. TypeScript can write its name into them.

**Every app of the library** needs the [new minimum versions](#minimum-versions) when it takes the new library. Read [Components are functions](#components-are-functions) and [Tests](#tests) too: the components of the library change in the same way.

**An app that passes styles to the library**, in `styles` or in props such as `padding`, needs the new state keys at the same time. Follow [the steps](#the-steps), even if its `package.json` does not name Tasty. Run the command while the old version of the library is installed: with the new one, it refuses. Then update the library in the same change.

**An app that passes no styles** can take the new library first and move its own code later. Until then it needs both `@tastyle/react` and `@tenphi/tasty` in its `package.json`. Each version has its own `configure()`. They share the tokens on `:root` and every `@property`, `@counter-style`, `@font-face` and `@function` with the same name.

**If the library has no version for Tasty 4**, wait with the app. Or move the app, and keep `''` and `_` in the maps that you pass to the library:

- Tasty 3 reads `padding={{ _: '2x' }}` as the floor, so the component keeps its own padding, and no message tells you. Values without states work as before.
- The report lists the maps that go straight to the library, but not a map in a variable.
- Where `tasty()` extends a component of the library, keep importing it from `@tenphi/tasty`. The types and the linter of Tasty 4 report `''`.
- To change a map that the library exports, use `mergeStyles()`, not a spread: next to a `''`, your `_` is the floor.

If the library and its apps are in one repository, run the command once, at the root.

## Changes that need a person

The most common and most dangerous changes come first. Most of the new forms also work in the latest Tasty 3, but the new state keys do not. So in a large project you can make many of these changes before the upgrade, in small steps. "The searches" are those of [step 4](#4-fix-the-rest).

### State keys

In a state map, the default state is `_` now. The key that applies under every state is `__`. The command renames them:

```diff
  const Card = tasty({
    styles: {
-     fill: { '': '#surface', hovered: '#hover' },
-     display: { _: 'none', '@open': 'block' },
+     fill: { _: '#surface', hovered: '#hover' },
+     display: { __: 'none', '@open': 'block' },
    },
  });
```

Five things are left to you.

**1. Check the maps in the report.** The command is not sure about all of them:

- **Renamed.** An object of your own can look like a state map, such as a table that your code reads by `''`. Change it back:

  ```diff
  - const links = { _: '#top', about: '#about' };
  + const links = { '': '#top', about: '#about' };
  ```

- **"This may be a state map".** The command did not change these. If the keys are states of one style, such as `hovered` or `@mobile`, rename `_` to `__` first, then `''` to `_`. If your code looks something up by `''`, such as the styles for a status, leave the object as it is.

**2. Change code that reads the keys.** The report lists it:

```diff
- const base = map[''];
- const order = ['', '@dark'];
+ const base = map._;
+ const order = ['_', '@dark'];
```

**3. Find code that tests or sorts the keys.** `key === ''` is never true now, and `if (key)` always is. The report lists the forms below, but not `if (key)`, and no sorted keys:

```diff
- const isDefault = key === '';
- const label = state || 'default';
- const selector = key ? `${parent} & ${key}` : parent;
+ const isDefault = key === '_';
+ const label = state === '_' ? 'default' : state;
+ const selector = key === '_' ? parent : `${parent} & ${key}`;
```

Sorted keys get another order: `''` comes before `'@dark'`, and `'_'` comes after it. If the default has to stay first, say so:

```diff
- keys.sort();
+ keys.sort((a, b) => (a === '_' ? -1 : b === '_' ? 1 : a < b ? -1 : 1));
```

**4. Finish the files that the command reads only in part**, such as MDX, Astro, Vue and JSON files. The report lists lines with old keys under "Not read". If a line is part of a state map, rename `_` to `__` first, then `''` to `_`. Change only these lines: the rest of the file can have the new keys already.

**5. Check the states without a value.** `false` is a state without a value, as before. `undefined` was the same, and is now as if you did not write it. `null` removes a state from the styles below it, such as those of `Card` in `<Card styles={…} />`. This is new only in the first styles of an element, where it was the same as `false`. The command writes `false` where the old CSS needs it, and lists what it can't decide:

```diff
- const Box = tasty({ styles: { width: { _: '10x', open: isWide ? '20x' : undefined } } });
- <Card styles={{ order: { _: undefined, first: -1 } }} />
+ const Box = tasty({ styles: { width: { _: '10x', open: isWide ? '20x' : false } } });
+ <Card styles={{ order: { _: null, first: -1 } }} />
```

The second map replaced the one of `Card`. With `undefined`, it extends it now. [All values](dsl.md#resetting-properties-with-null-and-false) are in the reference.

**6. Check the maps in sub-elements.** They follow the same rules as those of the element itself now:

- In a sub-element of a sub-element, such as `Row: { Icon: { … } }`, a map without a default extends the one below it, and a `recipe` works. Before, the map replaced the other one, and the recipe did nothing. The command adds `_: false` to such a map, and lists the recipes.
- In a sub-element, a map without a default in `styles` [applies over a variant](react-api.md#extending-variants-with-base-state-maps). Before, the variant applied over the map. The report lists these maps when the variants are in the same object.

- **Find it:** the report, the type error "The default state is `_`, not an empty string" (not in a `Record<string, string>`), and the lint rule `tasty/valid-state-key`. For the third kind, the first two searches. Also read your helpers that work with state maps. For the fifth, the report misses a variable that can be `undefined`.
- **If you miss it:** an old `''` still works in Tasty 4. In development, a warning names the first one. An old `_` in a map without `''` is dangerous, because the types, the linter and the console say nothing. Tasty 4 reads it as the default, so a state with an empty value has no value at all. In an extended component, the map also [replaces the inherited one](dsl.md#extending-vs-replacing-state-maps). So never use search and replace on whole files.

### Operators in a state

`&` is read before `^`, `|` and the comma now, as in JavaScript and in most languages. In Tasty 3 it came last. The command adds parentheses, so a state keeps its meaning:

```diff
- 'hovered | focused & !disabled': '#purple',
+ '(hovered | focused) & !disabled': '#purple',
```

Three things are left to you.

- **Read the states in the report**, under "Parentheses added". If you wrote one for the usual order, it was wrong until now: remove the parentheses.
- **Add the parentheses yourself where the command only asks.** A string in a variable or in a call can be a state or a text. The report lists those that can be a state, such as `const active = 'hovered | focused & open'`.
- **Check the states that your code joins.** The report lists the keys where the command can't see the parts. When a part can have an `|`, put it in parentheses:

  ```diff
  - const key = `${state} & selected`;
  + const key = `(${state}) & selected`;
  ```

  A part with an `&` that is joined with `|` changes too. With `a & b` in `state`, `` `${state} | c` `` was `a & (b | c)`, and it is `(a & b) | c` now. Decide which one you need.

- **Find it:** the report, and the two searches. In MDX, Astro, Vue and JSON files, the report lists such keys under "Not read".
- **If you miss it:** nothing warns. `a | b & c` applies whenever `a` does, also without `c`.

### `fill` takes one color

Two colors in `fill` give no background now. Write one color:

```diff
- fill: '#surface #dark.04',
+ fill: '#surface+#dark.04',
```

| Tasty 3                                                       | Tasty 4                                                                                                                                                                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'#surface #dark.04'`                                         | `'#surface+#dark.04'`                                                                                                                                                                                                        |
| `'#dark 4%, #surface'`                                        | `'#surface+#dark.04'`                                                                                                                                                                                                        |
| `'#dark, #surface'`                                           | `'color-mix(in srgb, #dark, #surface)'`                                                                                                                                                                                      |
| `'#dark $weight, #surface'`                                   | `'color-mix(in srgb, #dark $weight, #surface)'`                                                                                                                                                                              |
| `'#surface #clear'`                                           | `'#surface'`                                                                                                                                                                                                                 |
| `'#surface #accent'`, where `#accent` is solid                | `'#accent'`                                                                                                                                                                                                                  |
| `'#surface #overlay'`, where `#overlay` is partly transparent | `'#surface'`, with `image: 'linear-gradient(#overlay, #overlay)'` next to `fill`. Or `'#surface+#overlay.$overlay-alpha'`, if you can make `#overlay` solid everywhere and put its opacity in `$overlay-alpha`, as a number. |
| `'#dark.04, #surface'`                                        | `'#surface+#dark.04'` if you wanted a light layer. This is another color than before. To keep the old one, write `'color-mix(in srgb, #dark.04, #surface)'`.                                                                 |

An overlay with an opacity suffix is right only if its token is solid. The linter can't see that: it changes `'#surface #overlay.5'` to `'#surface+#overlay.5'`, and if `#overlay` is partly transparent, the page shows through now. Write `fill: '#surface'` with `image: 'linear-gradient(#overlay.5, #overlay.5)'` instead.

`backgroundColor` with two colors has the same problem. Use `fill` with one color.

- **Find it:** the report, and the lint rule `tasty/prefer-fill-mix`, which fixes most of them. Neither sees colors in a constant: use the searches. In development, the console says `[Tasty] fill="…" is ignored: a background is one color.`
- **If you miss it:** the element has no background in that state.

### Components are functions

A component from `tasty()` is a plain function now. Before, it was an object. Refs work as before, and so do your own `forwardRef()` wrappers. Three patterns need a change.

**A component in React state.** React calls a function that it gets here, so wrap the component:

```diff
- const [Icon, setIcon] = useState(StarIcon);
- setIcon(HeartIcon);
+ const [Icon, setIcon] = useState(() => StarIcon);
+ setIcon(() => HeartIcon);
```

**A prop that can be a component or a render function.** `typeof StarIcon` is `'function'` now, so a check such as `typeof icon === 'function' ? icon(state) : createElement(icon)` calls the component. Pass a function that renders it:

```diff
- <Row icon={StarIcon} />
+ <Row icon={() => <StarIcon />} />
```

An element, `icon={<StarIcon />}`, works only if the other branch returns `icon` as it is.

**Types that name `forwardRef`:**

```diff
- type Props = { icon: ForwardRefExoticComponent<IconProps> };
+ type Props = { icon: ComponentType<IconProps> };
```

The type of the component itself is `TastyFunctionComponent<Props>`. In React DevTools, `tasty({ as: Link })` is `TastyComponent(Link)` now. `Button.render` does not exist anymore: render the component instead.

- **Find it:** TypeScript reports the types. It misses the second pattern, and the first one when the state has a type, such as `useState<ComponentType>(StarIcon)`. Use the searches.
- **If you miss it:** the page fails with `Cannot destructure property 'as'`, or a component gets the wrong props.

### Styles that mean something else

These styles are valid in both versions, but they mean something else now. The command writes the old meaning in the new form, so your CSS stays:

| You wrote                                                             | Tasty 3                                    | Tasty 4                       | The command writes                                 |
| --------------------------------------------------------------------- | ------------------------------------------ | ----------------------------- | -------------------------------------------------- |
| `transition: 'fill ease 0.2s'`                                        | `0.2s` is the delay                        | `0.2s` is the duration        | `'fill ($fill-transition, $transition) ease 0.2s'` |
| `border: '2bw dashed #a, 1bw top'`                                    | The top is solid, in `#border`             | The top is dashed, in `#a`    | `'2bw dashed #a, 1bw solid #border top'`           |
| `borderTop: '1bw #a'`                                                 | No line                                    | A solid line                  | `'1bw #a none'`                                    |
| `paddingTop: '1x'` or `maxWidth: '40x'`, without `padding` or `width` | The other sides are 0, the width is `auto` | Only this side or this limit  | `padding: 0` or `width: 'auto'` before it          |
| `$: 'h1 .active'`                                                     | The `h1` has the class                     | An element in the `h1` has it | `'h1.active'`                                      |
| `radius: '1r / 2r'`                                                   | Two different corners                      | Elliptical corners            | `'1r 2r'`                                          |

Four things are left to you.

**1. Read what the command wrote.** If the old CSS can be a mistake, the report has the place under "Rewritten, so that the CSS stays". Did you mean the new one? Then write it again:

```diff
- transition: 'fill ($fill-transition, $transition) ease 0.2s',
+ transition: 'fill ease 0.2s',
```

**2. Check a side or a limit that goes over other styles**, in a `styles` prop, a variant, a recipe or `tasty(Base, …)`. The command can't see if the other styles set `padding` or `width` in every state. If they do, nothing changed. If not, and the other sides have to be 0, say so:

```diff
- <Card styles={{ paddingTop: '1x' }} />
+ <Card styles={{ padding: '1x top' }} />
```

**3. Check the values from another place**, such as `transition: SLOW`. The report lists them for transitions and borders, and says what to look for. It also lists `'& h1'` in `$`, a value of Tasty in a style query, such as `@($size=2x)`, and two recipes that have states for the same style.

**4. Move the states out of selector keys.** A key such as `'&:hover'` still works, but it is a type error, and Tasty warns. Write the state in the value. For a pseudo-element, the command makes a sub-element. Its name has the whole selector in it, such as `HoverBefore: { $: '&:hover::before', … }`. Do the same by hand: two selectors with one name replace each other when styles go over others.

```diff
- fill: '#surface',
- '&:hover': { fill: '#hover' },
+ fill: { _: '#surface', ':hover': '#hover' },
```

- **Find it:** the report. The command does not see these styles in Vue and JSON files, in the markup of MDX and Astro files, and in an object that another file uses as styles, when its name and type don't say so: use the searches.
- **If you miss it:** a transition has another time, a border another line, or an element another size. No message tells you.

### Backgrounds and transitions

`background`, `backgroundColor`, `backgroundSize` and the other `background*` styles are plain CSS now.

**Styles next to `background` work now**, in every state. Before, `background` removed them. Delete the ones that you don't want:

```diff
- { background: 'url(a.png)', backgroundSize: 'cover' }
+ { background: 'url(a.png)' }
```

**`transition: 'fill'` is only the background color.** If the image changes too, add it:

```diff
- transition: 'fill 0.2s',
+ transition: 'fill 0.2s, image 0.2s',
```

In a list such as `'fill 0.2s, theme 0.5s'`, `fill` keeps its own time now. Before, `theme` replaced it.

- **Find it:** the report lists `background` next to other `background*` styles in one object. For styles that come together from props, a spread or an extended component, and for transitions, use the searches.
- **If you miss it:** a background has another size or color, or an image changes without a transition. No message tells you.

### A longhand wins over its shorthand

`overflowX` wins over `overflow` now, in every state and in any order. This is so for every style whose name starts with the name of another style on the element, such as `borderTopColor` next to `borderTop` or `border`. Before, the winner could depend on which component the page rendered first.

**An extension that sets only the shorthand keeps the longhand of its base.** To drop the longhand, set it to `null`:

```diff
  const Panel = tasty(Card, {
-   styles: { overflow: 'hidden' },
+   styles: { overflow: 'hidden', overflowX: null },
  });
```

**In a sub-element and in global styles, the order no longer matters.** Before, the last style won. If you wrote a shorthand after its longhand to reset it, delete the longhand.

**A plain CSS property wins over a style of Tasty that writes it too**, in every state: `borderRadius` over `radius`, `borderColor` over `borderTop`, `marginInline` over `marginTop`. On most pages it won before too.

**A logical style of Tasty wins over the physical ones**: `inlineMargin` over `margin` and `marginTop`, `blockPadding` over `padding`. Before, `margin` and `padding` won on the element itself, and the logical style did nothing. So an extension that sets only `padding` keeps the `inlinePadding` of its base. Set `inlinePadding: null` to drop it. Sizes are the exception: `width` wins over `inlineSize`, and `height` over `blockSize`.

**Every style wins over `all`**, so `{ all: 'unset', padding: '1x' }` has a padding. Before, `all` reset most of the other styles.

**Some pairs have no fixed winner**, because their names don't show that they set the same thing. `borderColor` and `borderTopColor` are one, `gap` and `gridRowGap` another. Write one style for both, such as `borderColor: '#accent #border #border'`.

- **Find it:** the report lists two such styles in one object, when the other one wins now. For styles that come together from two places, such as a component and its `styles` prop, compare screenshots. It is rare, because most elements have only one style of such a pair.
- **If you miss it:** an element has the overflow, border or animation of the longhand where the shorthand won before. Tasty gives no message.

### Names keep their case

Tasty 3 changed most values to lower case. Tasty 4 keeps URLs, strings and names as you write them. CSS compares names with their case, so write a name the same way everywhere:

```diff
  gridTemplateAreas: '"header main"',
- gridArea: 'Header',
+ gridArea: 'header',
```

This is about grid areas and lines, containers, counters, view transitions, and the `$name` values that a style query compares. Your own CSS and JavaScript must use the real name too. For `containerName: 'Card'`, write `@container Card`, not `@container card`.

**A URL must match the file exactly.** With `url(/img/Hero.PNG)`, the browser loaded `hero.png` before. Now it loads `Hero.PNG`. The same is true for the `id` in `url(#mask)`.

`preset: 'myHeading'` reads `--myHeading-font-size` now. If the name of a preset or a token starts with a digit, its properties are in lower case: your own CSS must read `--2xl-font-size`, not `--2XL-font-size`. Text in `content` shows its capitals, and a `/* … */` in it stays.

- **Find it:** the report lists each `url()` with capitals in your styles. For the rest, use the searches. They miss the values in style queries, and in a state map with several lines.
- **If you miss it:** an image does not load, an element is in the wrong grid area, or a container query does not match. Tasty gives no message.

### A number in `lineHeight` is a ratio

This is what a number means in CSS and in the `style` of React. Before, it was in pixels:

```diff
- lineHeight: 20,
+ lineHeight: '20px',
```

In `presets`, a number in `lineHeight` was a ratio before too.

- **Find it:** the report. It misses style props, such as `<Text lineHeight={20} />`: use the search. Both miss a number in a variable.
- **If you miss it:** the lines are far apart. Tasty gives no message.

### Keyframes steps are objects

```diff
  '@keyframes': {
-   fade: { from: 'opacity: 0', to: 'opacity: 1' },
+   fade: { from: { opacity: 0 }, to: { opacity: 1 } },
  },
```

The same is true for `useKeyframes()`, `keyframes()` and `configure({ keyframes })`.

A step has no states. A state map in it gave no value or a wrong one before. Now Tasty leaves that style out, and warns in development.

- **Find it:** the report, a type error, the lint rule `tasty/valid-styles-structure`, and a warning in development.
- **If you miss it:** Tasty ignores the step, so the animation does nothing. Production gives no message.

### Custom properties are `$name` and `#name`

Name a property the way you use it in styles. The CSS name stays the same: `$box-size` is `--box-size`, and `#accent` is `--accent-color`.

```diff
- useProperty('--box-size', { syntax: '<length>', initialValue: '0px' });
- useProperty('--accent-color', { syntax: '<color>', initialValue: 'red' });
+ useProperty('$box-size', { syntax: '<length>', initialValue: '0px' });
+ useProperty('#accent', { syntax: '<color>', initialValue: 'red' });
```

The same is true for `property()`, `isPropertyDefined()`, the `'@property'` style and `configure({ properties })`.

If `configure({ properties })` and a style define the same property, the one in `configure()` wins now, also on the server. A warning in development names it.

- **Find it:** the report, also for names without a prefix, such as `'box-size'`. A name in a variable is only in the warning in development. TypeScript reports nothing.
- **If you miss it:** the property is not registered, and its `initialValue` is gone. A style that reads it can have no value, and a transition of it can jump.

### Keys and values that Tasty can't read

Tasty 3 guessed what they mean. Tasty 4 does not, so they do less than before. The command leaves them as they are, because the linter and a warning in development name each one:

| You wrote                                                            | Tasty 3                         | Tasty 4                                                 |
| -------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------- |
| A state such as `'open \|\| big'`, `'@unknown'`, `'@media(w < 600)'` | Its value could apply elsewhere | The key is ignored                                      |
| A map in a state: `hovered: { focused: '#a' }`                       | No value when hovered           | The key is ignored. Write `'hovered & focused': '#a'`   |
| A word that the style doesn't know: `radius: 'none'`                 | The default, `1r`               | `border-radius: none`, which browsers ignore. Write `0` |
| `padding: '-$gap'`, `width: '(1x + 2x) / 2'`                         | Another value                   | No value. Write `'(-1 * $gap)'`, `'((1x + 2x) / 2)'`    |
| A state alias with a name of CSS or Tasty, such as `@layer`          | It worked                       | The alias is ignored. Choose another name               |

- **Find it:** the linter, and the console in development.
- **If you miss it:** the default applies in place of the state, or the style has no value. Production gives no message.

### Smaller changes

The report and TypeScript name every [export and option that is gone](#removed-exports-and-options). One change gives no message: `gc.touchInterval` counts renders now. If you set it, use a lower number to clean up as often as before.

`configure()` does nothing after `useGlobalStyles()` or `injectGlobal()`, as after any other style. Call it first. A warning in development tells you. The rules of these two functions now come after the `globalStyles` of `configure()`, so they win. Before, they lost if they were the first styles of the page.

A token that refers to another one, as in `$a: '$b'`, gets its [type](dsl.md#properties-property) only from the styles and the keyframes of the same element. In Tasty 3, the names of the tokens and the order of the components decided. If such a token has to animate, define it with `@property`.

Browsers ignored some values that work now, so a style that did nothing can change the page:

- A number is in pixels in every style that needs a length, such as `border: 1`, `outline: 2` and `flexBasis: 200`, and also `fontSize: 16` in a preset.
- `transition` takes names in camelCase, and a zero without a unit: `maxHeight 200ms`, `fill 0`.
- `inherit`, `initial`, `unset`, `revert` and `revert-layer` work in every style, such as `paddingTop: 'inherit'`. In `border: 'inherit top'`, only the top inherits. Before, all four sides did.
- `fill: 'none'` is a transparent background, and `outline: 'auto'` is the focus ring of the browser.
- Keywords can have capitals in every style, such as `gap: 'Normal'`. So can your own functions and units, such as `toRem(24)`.
- `radius: '1r 2r 3r 4r / 1r'` has elliptical corners, and `maxWidth: 'none'` removes the limit of `width: 'max 20x'`.
- An attribute state can have a quote in its value: `[title='a"b']`.
- `'@property'` in a style and `useProperty()` win over the type that Tasty guesses from a value, also when the value came to the page first. So `inherits: false` or another `initialValue` can start to work.

## What the command does for you

| What                                                   | Tasty 3                       | Tasty 4                                                    |
| ------------------------------------------------------ | ----------------------------- | ---------------------------------------------------------- |
| Default state                                          | `''`                          | `_`                                                        |
| Key that applies under every state                     | `_`                           | `__`                                                       |
| A state with `&` next to `\|`, `,` or `^`              | `a \| b & c`                  | `(a \| b) & c`                                             |
| A map with only the floor and the default              | `{ _: '1x', '': '2x' }`       | `{ _: '1x' }`, the one that Tasty 3 used                   |
| A state without a value                                | `open: undefined`             | `open: false`                                              |
| A style that means something else                      | `borderTop: '1bw #a'`         | [A form with that CSS](#styles-that-mean-something-else)   |
| The key of a pseudo-element                            | `'&::before': { … }`          | `Before: { $: '&::before', … }`                            |
| A `$` that starts with a pseudo-element or a state     | `$: '::before'`               | `$: '*::before'`                                           |
| An empty or a `false` value that gave CSS              | `padding: ''`                 | `padding: '0'`                                             |
| A side without a size, in the scroll styles            | `scrollMargin: 'top'`         | `scrollMargin: '0 top'`                                    |
| A word that is gone, or had no meaning                 | `scrollbar: 'styled'`         | `scrollbar: 'thin'`                                        |
| `import`, `require()`, `vi.mock()`, `declare module`   | `@tenphi/tasty`               | `@tastyle/react` and [the others](#packages-and-imports)   |
| `package.json`, pnpm and Yarn catalogs, pnpm overrides | `@tenphi/tasty`               | The packages that your code imports                        |
| Scripts in `package.json`                              | `tasty config-sync`           | `tastyle config-sync`, with `tastyle` in `devDependencies` |
| ESLint and Oxlint config                               | `@tenphi/eslint-plugin-tasty` | `@tastyle/eslint-plugin`                                   |
| `extends` in `tasty.config`                            | `@tenphi/tasty`               | `@tastyle/react`                                           |
| `requires` and `funcs` in `tasty.config`               | `'^1.20.0'`, `funcs`          | `'>=4.0.0'`, `functions`                                   |
| `trust` in `harnesspm.json`                            | `"@tenphi/tasty": true`       | `"tastyle": true`                                          |

It does not install packages, change lockfiles or format code. The ESLint plugin always gets the range `^4.0.0`, also in the place of an exact version. In a catalog or an override, it keeps an old entry that something still needs: delete it when the last package is on Tasty 4.

It only lists CI files, other scripts, paths and patterns that still have the old name. Change these by hand: `/@tenphi\/tasty/` in a test config is `/@tastyle\//`, and `npx tasty config-sync` is `npx tastyle config-sync`. With pnpm, first run `pnpm add -D tastyle`: the command does that only if a script in `package.json` uses it.

## Special cases

Read only the sections that are about your project.

### Server rendering and Next.js

**HTML that you write yourself.** The guide for Tasty 3 had a mistake in the script, so the browser made every style again. Add the three dots, and rename the attribute. With the old attribute, the browser adds all global styles a second time.

```diff
- <style data-tasty-ssr>${css}</style>
- <script>(window.__TASTY__=window.__TASTY__||[]).push(${JSON.stringify(classNames)})</script>
+ <style data-tastyle-ssr>${css}</style>
+ <script>(window.__TASTY__=window.__TASTY__||[]).push(...${JSON.stringify(classNames)})</script>
```

If you have code that removes the server style tags after hydration, delete that code. The page needs these tags.

**More `@property` rules.** The server writes all the rules that the browser writes. So its CSS has one more short rule for each color token of `configure()`, and for each token with a value such as `10px`. A type that Tasty guesses is in a [cascade layer](dsl.md#properties-property): `@layer { @property … }`.

**Next.js.** Take the newest patch of your version, because 15.1.0 has a known vulnerability. Call style functions such as `useGlobalStyles()` only while a component renders. After an `await`, in an event handler or at the top of a module they do nothing on the server. If a component calls `renderToString()` itself, [give that call its own collector](ssr.md#generic-framework-integration).

**Values from data in Server Components.** Pass them in `tokens`, not in `styles`. Each new value in `styles` adds a style tag that stays, so a page that refreshes often gets slower:

```diff
- const Bar = tasty({ styles: { height: '1x' } });
- <Bar styles={{ width: `${percent}%` }} />
+ const Bar = tasty({ styles: { height: '1x', width: '$progress' } });
+ <Bar tokens={{ $progress: `${percent}%` }} />
```

**Other changes in Server Components:**

- Styles are in the `<head>` now, except with a `nonce`. So a rule of yours with two classes, such as `.box.box`, can win over them: put its value in `styles` instead. And `:first-child`, `:nth-child()` and `+` do not count their tags anymore, so such a rule can match another element.
- An element can get a style that was missing before. In Tasty 3 it had none if `computeStyles()` had returned the same style first, and nothing rendered that `css`.
- A page that has styles only in Server Components gets the tokens and the global styles of `configure()`. In Tasty 3 they were missing until a client component rendered a style.
- A `@property`, `@counter-style` or `@function` has one definition for the whole app. Give another definition another name.
- A client component can't clone an element that is `as` a Server Component, such as `Link` of Next.js, for an `asChild` prop. Render it in a client component of your own, and pass that one.
- Import `computeStyles()` from `@tastyle/react`, not from `@tastyle/core`.

Details are in [Using Tasty in Server Components](ssr.md#using-tasty-in-server-components).

### Build-time extraction

- Build the CSS again, and release it together with the app. All class names are new.
- If you wrote a workaround for `@starting` in `tastyStatic()`, remove it.
- In `tastyStatic()`, the build stops when a key is a variable, such as `{ [size]: '2x' }`. Tasty 3 used the name of the variable, `size`, as the key. Write the key itself.
- The file in `configFile` needs a default export, `export default { … }`. The build stops without one. Tasty 3 took named exports such as `export const tokens`.
- In Vite, replace the Babel plugin with [`tastyVite()`](tasty-static-setup.md#vite), and remove `output` and your import or `<link>` of the CSS file. With the Babel plugin, Vite, Rollup and webpack can lose rules. Tasty 3 lost them without a message, and now the build warns. [What to do in other bundlers](tasty-static-setup.md#the-css-file-in-a-bundler).
- If two calls have the same selector, such as `tastyStatic('body', …)`, the rules of both apply. Before, only the last call stayed in the CSS file. In inject mode, both applied.
- An Astro project needs `@tastyle/astro` and `@tastyle/react`.

**Next.js with `withTastyZero()`** gives the CSS to Next.js now, and writes no `public/tasty.css`:

- Remove the option `output`. Delete `public/tasty.css`, its line in `.gitignore`, and each link to it or import of it. A file that stays has old rules.
- A page gets only the rules of the files that it uses. Import a file with rules for every page, such as `tastyStatic('.heading', …)`, in the root layout. If a page has no `tastyStatic()` and needs your tokens and global styles, add `import '@tastyle/compiler/static'` to the root layout.
- Start a path in `url()` from the root: `url(/hero.png)`. A relative path stops the build.

### Custom handlers and plugins

**A handler for several styles** uses `defineHandler()`. The old list makes `configure()` throw. A handler for one style can stay a function:

```diff
  configure({
    handlers: {
-     stack: [['stack', 'stackGap'], stackHandler],
+     stack: defineHandler(['stack', 'stackGap'], stackHandler),
    },
  });
```

**A handler for `fill`, `image` or a `background*` style** replaces only the names it lists. Before, it replaced this whole group, so styles that it hid can appear now. In a handler for `fill`, remove the other names from the list, and add `reads`:

```diff
- fill: defineHandler(styleHandlers.fill.handles, (props) => styleHandlers.fill(props)),
+ fill: defineHandler(['fill'], (props) => styleHandlers.fill(props), {
+   reads: styleHandlers.fill.reads,
+ }),
```

If your handler made CSS for `image`, register a second one for `image`. The `background*` styles need no handler. The report lists these handlers. If you miss one, a background disappears or has the wrong color, and nothing else reports it.

**Handlers and custom functions that read parsed values:** `group.all` and `group.output` keep capitals now. To look for a keyword, use `group.mods.includes('none')`.

**Prop handlers** get `ref` with the other props. If you leave it out of the result, the original ref stays.

### Shadow DOM

- States of the host work: `renderStyles(styles, ':host')` writes `:host([disabled])`. Remove your workarounds, and look at the styles that apply now.
- `@property` and `@font-face` go to the document, because not every browser reads them in a shadow root. They can [change the page around it](injector.md#shadow-dom).
- An element in a shadow root has its styles also when the server wrote the same styles for the page. Before, it had none.

### Tests

- Class names and generated names of keyframes are different. Look through the diff of the snapshots, and update them if only names changed. In snapshots of Server Components, and of server rendering without a collector, the style tags changed too.
- A test that looks for `data-tasty` in the HTML of `renderToString()` or `renderToStaticMarkup()` can fail: [the attributes of the style tags changed](#tools-that-read-tastys-css-or-attributes).
- In snapshots of CSS, a keyword can keep its capitals, such as `currentColor`.
- A component in `as` gets no `ref` prop when none is set. It was `null`, which a test of its props can see.
- A class name can have no digit now, such as `tzpaoq`. Change patterns such as `/^t\d+/`.
- Tasty gives no warnings when `NODE_ENV` is `test`. If a test expects one, call `vi.stubEnv('NODE_ENV', 'development')` before the code runs. Each warning comes once, until you call `resetConfig()`.
- `resetConfig()` also drops your state aliases and units, and styles that `batchInjection` has not written yet. Call `configure()` again after it. If the test needs the styles, call `flushStyles()` first.
- Change patterns with the old package name in the Vitest or Jest config, such as those in `server.deps.inline` or `transformIgnorePatterns`. The report lists them.

### The ESLint plugin

- The new plugin does not check a file that still imports from `@tenphi/tasty`.
- Rules are still called `tasty/<rule>`, so your settings and disable comments stay. Oxlint has one exception: if its config lists the plugin as a plain string, the prefix of the rules is the package name, `@tastyle/<rule>` now. The command changes the config. Change the disable comments by hand: the report lists them.
- You can get new errors. The plugin also checks `configure({ recipes, globalStyles })`, `computeStyles()`, `renderStyles()`, the steps of keyframes and objects marked `as Styles` now. It also reports styles that Tasty always ignored:

  ```diff
  - '@media(w < 600px)': { padding: '1x' },
  + padding: { _: '2x', '@media(w < 600px)': '1x' },

  - preset: 'h1 strong',
  + preset: 'h1 / strong',
  ```

### Tools that read Tasty's CSS or attributes

Look for these in browser tests, CSP tools and scripts. The report lists only `data-tasty-ssr`, `--tasty-second-fill-color` and `TASTY_NEXT_SHARED_CSS_HREF`.

| Tasty 3                                         | Tasty 4                                                                                              |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `style[data-tasty-ssr]`                         | `style[data-tastyle-ssr]`                                                                            |
| `style[data-tasty-rsc]`                         | `style[data-precedence="tasty"]`. Global rules, and all rules with a `nonce`, keep `data-tasty-rsc`. |
| Generated class names                           | Other names. Use `data-qa` or `data-element` in selectors.                                           |
| Generated keyframes, `tk…`                      | `tkf…`                                                                                               |
| Generated counter styles, `tc…`                 | `tcs…`                                                                                               |
| `--tasty-second-fill-color`                     | Gone                                                                                                 |
| `TASTY_NEXT_SHARED_CSS_HREF` in the environment | `TASTYLE_NEXT_SHARED_CSS_HREF`                                                                       |

### Errors and what to do

| You see                                                                                                                      | What to do                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `Module '"@tastyle/react"' has no exported member 'CONTAINER_STYLES'`, with pnpm and `preserveSymlinks` in a `tsconfig.json` | List `@tastyle/core` in `package.json`, in the version of `@tastyle/react`.                                            |
| A library's types can't find `@tastyle/core`                                                                                 | The library has to [list it](#a-ui-library-and-its-apps).                                                              |
| `[Tasty] The style "…" has the state key "" of Tasty 3`                                                                      | Rename the key. If the style comes from a package, update the package.                                                 |
| `[Tasty] Two copies of Tasty run on this page`                                                                               | Find them with `npm ls @tastyle/core`, and use one version.                                                            |
| `[Tasty] Invalid handler definition`                                                                                         | Use [`defineHandler()`](#custom-handlers-and-plugins).                                                                 |
| `Invalid typography preset name "normal"`                                                                                    | Rename the preset. `preset: 'normal'` has always been the modifier.                                                    |
| `Cannot destructure property 'as'`                                                                                           | [Wrap the component](#components-are-functions) in a function.                                                         |
| `requires @tastyle/eslint-plugin ^1.20.0, but 4.0.0 is installed`                                                            | Write `requires: '>=4.0.0'` in the config that it names.                                                               |
| Two harnesses with the name `tasty` in harnesspm                                                                             | A package still brings Tasty 3. Add `"exclude": ["@tenphi/eslint-plugin-tasty", "@tenphi/tasty"]` to `harnesspm.json`. |

## Reference

### Packages and imports

| Tasty 3                                         | Tasty 4                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `@tenphi/tasty`                                 | `@tastyle/react`                                                                                      |
| `@tenphi/tasty/core`                            | `@tastyle/core`. It works without React. A React app can import the same names from `@tastyle/react`. |
| `@tenphi/tasty/ssr`, `/ssr/client`, `/ssr/next` | `@tastyle/react/ssr`, `/ssr/client`, `/ssr/next`                                                      |
| `@tenphi/tasty/tasty.config`                    | `@tastyle/react/tasty.config`                                                                         |
| `@tenphi/tasty/static`, `/static/inject`        | `@tastyle/compiler/static`, `/static/inject`                                                          |
| `@tenphi/tasty/babel-plugin`                    | `@tastyle/compiler/babel-plugin`                                                                      |
| `@tenphi/tasty/zero`, `/zero/next`              | `@tastyle/compiler/zero`, `/zero/next`                                                                |
| `@tenphi/tasty/ssr/next-config`                 | `@tastyle/compiler/ssr/next-config`                                                                   |
| `@tenphi/tasty/ssr/astro`                       | `@tastyle/astro`                                                                                      |
| `@tenphi/tasty/ssr/astro-client`                | `@tastyle/astro/client`                                                                               |
| `@tenphi/tasty/ssr/astro-middleware`            | `@tastyle/astro/middleware`. The endings `-static`, `-extract` and `-extract-static` stay.            |
| `@tenphi/eslint-plugin-tasty`                   | `@tastyle/eslint-plugin`                                                                              |
| The command `tasty`                             | `tastyle`, from the package `tastyle`                                                                 |

`@tastyle/compiler` belongs in `devDependencies`, except in a Next.js app and in a library that uses [inject mode](tasty-static-setup.md#inject-mode). Move it if the command put it in another list. The types `BaseProps`, `AllBaseProps` and `BasePropsWithoutChildren` are only in `@tastyle/react`.

### Removed exports and options

| Removed                                                                                                                      | Use instead                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `setGlobalPredefinedStates()`                                                                                                | `configure({ states })`, before the first style                                                                                |
| `getGlobalPredefinedStates()`                                                                                                | `inspectConfig().states`                                                                                                       |
| `getGlobalPredefinedTokens()`                                                                                                | `inspectConfig().replaceTokens`                                                                                                |
| `getGlobalRecipes()`, `getGlobalKeyframes()`, `getGlobalFontFaces()`, `getGlobalCounterStyles()`                             | `inspectConfig().recipes`, `.keyframes`, `.fontFaces`, `.counterStyles`. They are `{}` where the old function returned `null`. |
| `getGlobalFunctions()`                                                                                                       | `inspectConfig().cssFunctions`, also `{}` and not `null`. In Tasty 3, `cssFunctions` was a list of names.                      |
| `hasGlobalRecipes()`, `hasGlobalKeyframes()`                                                                                 | `Object.keys(inspectConfig().recipes).length > 0`, and the same with `.keyframes`                                              |
| `CUSTOM_UNITS`                                                                                                               | `inspectConfig().units`                                                                                                        |
| `getNamePrefix()`                                                                                                            | `inspectConfig().namePrefix`                                                                                                   |
| `DEFAULT_NAME_PREFIX`                                                                                                        | `'t'`                                                                                                                          |
| `StyleParser`, `getGlobalParser()`                                                                                           | `parseStyle()`, with the units and functions in `configure()`                                                                  |
| `color('name', 0.5)`, `resolveFunctionColor(value)`                                                                          | `parseColor('#name.5').color`, `parseColor(value).color`. For a color such as `'red'` it gives `'red'`, not `null`.            |
| `processTokens()`                                                                                                            | The `tokens` prop                                                                                                              |
| `okhslFunction`, `okhstFunction`                                                                                             | `configure({ plugins: [okhslPlugin()] })`, or `okhstPlugin()`                                                                  |
| `injector`                                                                                                                   | Functions such as `inject()` and `cleanup()`. To look at styles, [`tastyDebug`](debug.md).                                     |
| `new StyleInjector()`                                                                                                        | `createInjector()`. The type `StyleInjector` is still there.                                                                   |
| `touch()`                                                                                                                    | `computeStyles()` in every render                                                                                              |
| `resetStyleBatch()`                                                                                                          | `resetConfig()`                                                                                                                |
| `isTestEnvironment()`                                                                                                        | `process.env.NODE_ENV === 'test'`                                                                                              |
| `getDisplayName()`                                                                                                           | `Component.displayName \|\| Component.name`                                                                                    |
| `colorSpace` in `configure()` with the type `ColorSpace`, `states` in `createInjector()`, `labelable` in `filterBaseProps()` | Nothing. These options had no effect.                                                                                          |
| `ssrCollector` in `computeStyles()`                                                                                          | `runWithCollector(collector, () => computeStyles(styles))` from `@tastyle/react/ssr`                                           |
| `stableStyles` in `computeStyles()`                                                                                          | Nothing. It only saved time.                                                                                                   |
| `output` in `withTastyZero()`                                                                                                | Nothing. See [Build-time extraction](#build-time-extraction).                                                                  |
| `mergeStyles()` from `/static`                                                                                               | `tastyStatic(base, styles)`                                                                                                    |
| The types `UseFunctionOptions`, `UsePropertyOptions`                                                                         | `FunctionOptions`, `PropertyOptions`                                                                                           |
| The type `AnyStyleHandler`                                                                                                   | `ReturnType<typeof defineHandler>`                                                                                             |
| The types `InnerStyleProps`, `BlockInnerStyleProps`, `BlockOuterStyleProps`                                                  | `Pick<Styles, (typeof INNER_STYLES)[number]>`, and the same with `BLOCK_INNER_STYLES` and `BLOCK_OUTER_STYLES`                 |
| The type `DisposeFunction`                                                                                                   | `() => void`                                                                                                                   |

Other exports were internal and have no replacement, such as `SheetManager`, `hexToRgb()`, `stringifyStyles()`, `filterMods()`, `CHUNK_NAMES` and the type `StyleRule`. The report names each one that your code imports. `allocateKeyframeName()` and `allocateCounterStyleName()` of `ServerStyleCollector` are gone too.

### Minimum versions

|                                  | Tasty 3 | Tasty 4                                                |
| -------------------------------- | ------- | ------------------------------------------------------ |
| React, React DOM, `@types/react` | 18      | 19                                                     |
| Node.js                          | 20      | 22                                                     |
| Next.js                          | 14      | 15.1, or 15.3 for build-time extraction with Turbopack |
| ESLint                           | 8       | 9, or Oxlint                                           |
| Glaze, if you use it             |         | 3.6                                                    |

`preact/compat` in place of React does not work anymore.

## What did not change

- The rest of the style language: tokens, units, presets, variants, and every style, state and selector that this guide does not name.
- The props and options of components: `styles`, `mods`, `tokens`, `styleProps`, `modProps` and `tokenProps`.
- `configure()`, how its calls merge, and the file name `tasty.config`.
- `background` still wins over `fill` and `image`.
- Refs, and types such as `ComponentProps` and `ComponentRef`.
- `data-tasty` on the style tags in the browser, `data-element`, `window.__TASTY__`, `localStorage.TASTY_DEBUG` and `tastyDebug`.
- The names that you give to keyframes, counter styles and properties.
