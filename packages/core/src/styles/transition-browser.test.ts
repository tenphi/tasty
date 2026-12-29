import { predefine } from './predefined';
import { transitionName, transitionProperties } from './transition';

describe('a transition of a style', () => {
  const names = Object.keys(predefine());

  it.each([...names, 'theme', 'text'])(
    'names only properties that the browser knows: %s',
    (name) => {
      const unknown = transitionProperties(transitionName(name)).filter(
        (property) => !CSS.supports(property, 'inherit'),
      );
      expect(unknown).toEqual([]);
    },
  );
});
