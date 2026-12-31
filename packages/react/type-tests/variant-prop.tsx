// A component of a library with a `variant` of its own, as buttons have it.
import { tasty } from '../src/index';

function BaseButton(props: {
  className?: string;
  variant?: 'text' | 'contained';
}) {
  return <button className={props.className} />;
}

const Button = tasty({ as: BaseButton, styles: { padding: '1x' } });
const Roomy = tasty(Button, { variants: { roomy: { padding: '4x' } } });
const Own = tasty({ as: BaseButton, variants: { big: { padding: '4x' } } });

export const buttons = [
  <Button key="a" variant="contained" />,
  <Roomy key="b" variant="contained" />,
  <Roomy key="c" variant="roomy" />,
  <Own key="d" variant="big" />,
  // @ts-expect-error The button has no such variant.
  <Button key="e" variant="roomy" />,
  // @ts-expect-error With `variants`, only their names.
  <Own key="f" variant="contained" />,
];
