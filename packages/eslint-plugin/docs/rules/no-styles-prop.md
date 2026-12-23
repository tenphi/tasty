# tasty/no-styles-prop

Warn about instance `styles` props on recognized Tasty components.

**Presets:** warning in recommended and strict. **Fix:** none.

Choose the replacement according to the override:

- Dynamic values: declare token references and pass `tokens`.
- State changes: define state maps and pass `mods` or exposed modifier props.
- Supported customization: use exposed style props or variants.
- Structural or reusable overrides: create a `tasty(Component, { styles })` wrapper.

```tsx
import { tasty } from '@tastyle/react';

const Box = tasty({ styles: { padding: '1x' } });

// ❌ Prefer a named, reusable extension.
<Box styles={{ padding: '2x' }} />;

// ✅ Preferred.
const RoomyBox = tasty(Box, { styles: { padding: '2x' } });
<RoomyBox />;
```

Variables, function results, conditional values, TypeScript wrappers, null, and
visible `styles` keys in inline JSX object spreads are checked too. The rule is
report-only: choosing a token, state, variant, or wrapper requires the component's
contract.

Recognition uses local `const` Tasty/configured-options factory results, their
`const` aliases/sub-elements, and imports from `importSources`. Exports of relative modules (`import { Panel } from './styled'`) count when they
resolve to one of these, through re-exports too; following them needs the
`typescript` package. Native elements,
unrelated components, type-only imports, shadowed bindings, mutable aliases, and
opaque spread bindings are excluded. Factory definition options (`tasty({ styles })`
or `tasty(Component, { styles })`) are allowed.

## Passing on a styles prop

A component may pass a `styles` or `*Styles` prop it received to a Tasty
component. That is how a part with its own states, such as an input box or a
popover, takes its styles: the parent receives them as a `<part>Styles` prop,
and `tasty(Component, …)` merges every option whose name ends in `Styles`, as
it merges `styles`. The override is then written once, in that wrapper. See
Tasty's [Sub-element or its own component](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/methodology.md#sub-element-or-its-own-component).

```tsx
import { tasty } from '@tastyle/react';
import type { BaseProps, Styles } from '@tastyle/react';

const TextFieldElement = tasty({ styles: { display: 'flex', flow: 'column' } });
const InputBox = tasty({ styles: { radius: '1r', fill: '#surface' } });

interface TextFieldProps extends BaseProps {
  inputBoxStyles?: Styles;
}

// ✅ Passes on the prop it received.
function TextField({ inputBoxStyles, ...props }: TextFieldProps) {
  return (
    <TextFieldElement {...props}>
      <InputBox styles={inputBoxStyles} />
    </TextFieldElement>
  );
}

// ✅ The override, in a wrapper.
const PillTextField = tasty(TextField, { inputBoxStyles: { radius: 'round' } });
```

The value passes on a prop when it is:

- a property of the component's destructured props parameter, renamed or with
  a default: `({ inputBoxStyles }) => …`, `({ inputBoxStyles: boxStyles }) => …`;
- or a member of its props parameter: `props.styles`, `props.inputBoxStyles`.

The prop's name is `styles` or ends in `Styles`, the names `tasty(Component, …)`
merges. A component is a capitalized function, a function assigned to a
capitalized `const`, or one passed to `forwardRef()` or `memo()`. Everything
else stays reported: other prop names, local variables, a prop the component
reassigns, a nested or rest binding, a callback's parameter, and an expression
such as `mergeStyles(base, inputBoxStyles)` or `active ? inputBoxStyles : undefined`.

## Edge cases

An edge case may need an instance style object, for example an adapter that
builds overrides from a third-party theme. Keep the override and acknowledge
the exception with an explicit local ignore and a reason:

```tsx
const adapted = (
  // eslint-disable-next-line tasty/no-styles-prop -- adapter maps the vendor theme to instance overrides
  <Box styles={fromVendorTheme(theme)} />
);
```

With Oxlint, `// oxlint-disable-next-line` works the same way.

Place the directive immediately before the reported attribute line. It suppresses
only this rule for that line. The warning message includes this exception path;
the plugin does not silently exempt edge cases or enforce comment reasons.

## Options

None.
