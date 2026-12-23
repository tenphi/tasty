// Make this yours. Try changing color to '#success-accent-text'.
// Need a behavior? Import { useButton } from '@uniaria/react/button'.
import { tasty } from '@tenphi/tasty';

const Hello = tasty({
  as: 'h1',
  styles: {
    preset: 'display',
    color: '#accent-text',
    textAlign: 'center',
  },
});

export function App() {
  return <Hello>Hello, Tasty.</Hello>;
}
