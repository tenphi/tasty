/**
 * A name works only when the two places that write it agree, and CSS compares
 * most names with their case. Each pair is tried with capitals and in lower
 * case, in a browser: only the browser knows whether the two sides meet.
 */
import { computeStyles } from '../compute-styles';
import { destroy } from '../injector';
import type { Styles } from '../styles/types';

/** Render one element for each styles object, each inside the one before. */
function render(...chain: Styles[]): HTMLElement[] {
  let parent: HTMLElement = document.body;

  return chain.map((styles) => {
    const element = document.createElement('div');
    element.className = computeStyles(styles).className;
    parent.append(element);
    parent = element;
    return element;
  });
}

/** The width that the content of an element takes. */
function widthOf(styles: Styles): number {
  return render({ ...styles, width: 'max-content' })[0].offsetWidth;
}

/** Put plain CSS on the page, as an app does next to Tasty. */
function addCSS(css: string): void {
  const sheet = document.createElement('style');
  sheet.textContent = css;
  document.body.append(sheet);
}

const RED = 'rgb(255, 0, 0)';
const GREEN = 'rgb(0, 128, 0)';

afterEach(() => {
  destroy();
  document.body.replaceChildren();
});

describe.each([
  ['with capitals', (name: string) => name],
  ['in lower case', (name: string) => name.toLowerCase()],
])('names %s', (_, n) => {
  it('containerName and a container query', () => {
    addCSS(
      `@container ${n('CardBox')} (width < 400px) { div { caret-color: green; } }`,
    );
    const [, inner] = render(
      {
        containerName: n('CardBox'),
        containerType: 'inline-size',
        width: '300px',
      },
      { color: { _: 'red', [`@(${n('CardBox')}, w < 400px)`]: 'green' } },
    );

    expect(getComputedStyle(inner).color).toBe(GREEN);
    expect(getComputedStyle(inner).caretColor).toBe(GREEN);
  });

  it.each(['$kind', '$Kind', '$2XL'])(
    'a custom property %s and a style query',
    (token) => {
      const property = n(token);
      const [, inner] = render(
        { [property]: n('Primary') },
        {
          color: { _: 'red', [`@(${property}=${n('Primary')})`]: 'green' },
          caretColor: { _: 'red', [`@(${property})`]: 'green' },
        },
      );

      expect(getComputedStyle(inner).color).toBe(GREEN);
      expect(getComputedStyle(inner).caretColor).toBe(GREEN);
    },
  );

  it.each<[string, Styles, (name: string) => string]>([
    ['gridTemplateAreas', {}, (names) => names],
    ['gridAreas', {}, (names) => names],
    [
      'gridTemplate',
      { gridTemplateColumns: undefined },
      (names) => `${names} 10px / 100px 200px`,
    ],
  ])('%s and gridArea', (property, styles, write) => {
    // `Canvas` is also the name of a system color.
    const [, area] = render(
      {
        display: 'grid',
        gridTemplateColumns: '100px 200px',
        ...styles,
        [property]: write(`"${n('SideBar')} ${n('Canvas')}"`),
      } as Styles,
      { gridArea: n('Canvas') },
    );

    expect(area.offsetLeft - area.parentElement!.offsetLeft).toBe(100);
    expect(area.offsetWidth).toBe(200);
  });

  it('grid lines and gridColumn', () => {
    const [, column] = render(
      {
        display: 'grid',
        gridTemplateColumns: `[${n('Start')}] 100px [${n('MainStart')}] 200px [${n('End')}]`,
      },
      { gridColumn: `${n('MainStart')} / ${n('End')}` },
    );

    expect(column.offsetLeft - column.parentElement!.offsetLeft).toBe(100);
    expect(column.offsetWidth).toBe(200);
  });

  it('counterReset and counter()', () => {
    const content = {
      Before: { $: '&::before', content: `counter(${n('ItemNo')})` },
    };

    // Without a counter of that name, the text is `0`.
    const zero = widthOf(content);
    const counted = widthOf({
      ...content,
      counterReset: `${n('ItemNo')} 1000000000`,
    });

    expect(counted).toBeGreaterThan(zero * 5);
  });

  it.each<[string, (name: string) => Styles]>([
    [
      'listStyleType',
      (name) => ({
        display: 'list-item',
        listStylePosition: 'inside',
        listStyleType: name,
      }),
    ],
    [
      'counter()',
      (name) => ({
        Before: { $: '&::before', content: `counter(item, ${name})` },
      }),
    ],
  ])('@counter-style and %s', (_property, use) => {
    const styles = use(n('WideStar'));

    // A style that does not exist counts in decimal.
    const decimal = widthOf(styles);
    const starred = widthOf({
      ...styles,
      '@counter-style': {
        [n('WideStar')]: { system: 'cyclic', symbols: '"**********"' },
      },
    });

    expect(starred).toBeGreaterThan(decimal * 2);
  });

  it('viewTransitionName and ::view-transition-group()', async () => {
    addCSS(
      `::view-transition-group(${n('HeroImage')}) { animation-duration: 7s; }`,
    );
    render({ viewTransitionName: n('HeroImage'), width: '10px' });

    const transition = document.startViewTransition();
    await transition.ready;
    const durations = document
      .getAnimations()
      .map((animation) => animation.effect as KeyframeEffect)
      .filter(({ pseudoElement }) => pseudoElement?.includes('-group('))
      .map((effect) => [effect.pseudoElement, effect.getTiming().duration]);
    transition.skipTransition();
    await transition.finished;

    expect(durations).toContainEqual([
      `::view-transition-group(${n('HeroImage')})`,
      7000,
    ]);
  });

  it('viewTimelineName and animationTimeline', () => {
    addCSS('@keyframes appear { from { opacity: 0; } }');
    const [subject, animated] = render(
      { viewTimelineName: n('--CardView') },
      { animation: 'appear 1s', animationTimeline: n('--CardView') },
    );

    expect(animated.getAnimations()[0].timeline).toMatchObject({ subject });
  });

  it.each(['FadeIn', 'Stretch', 'Highlight'])(
    'animation and @keyframes %s',
    (name) => {
      addCSS(`@keyframes ${n(name)} { from { opacity: 0; } }`);
      const [global] = render({ animation: `${n(name)} 1s` });
      const [local] = render({
        animationName: n(name),
        animationDuration: '1s',
        '@keyframes': { [n(name)]: { from: { opacity: 0.5 } } },
      });

      for (const element of [global, local]) {
        const [animation] = element.getAnimations();
        const { effect } = animation;
        expect((effect as KeyframeEffect).getKeyframes()).toHaveLength(2);
      }
    },
  );

  it.each<[string, (family: string) => Styles]>([
    ['fontFamily', (family) => ({ fontFamily: family })],
    [
      'a token in fontFamily',
      (family) => ({ $face: family, fontFamily: '$face, serif' }),
    ],
  ])('@font-face and %s', async (_property, use) => {
    const family = n('CaseTest');
    const [element] = render({
      ...use(family),
      '@font-face': { [family]: { src: 'url("data:font/woff2,") ' } },
    });
    element.textContent = 'text';

    // A browser loads a face only when text uses it.
    await vi.waitFor(() => {
      void element.offsetWidth;
      const face = [...document.fonts].find((font) => font.family === family);
      expect(face?.status).toBe('error');
    });
    // Browsers match a family in any case, so the name is checked on its own.
    expect(getComputedStyle(element).fontFamily).toContain(family);
  });
});

it('a pair that differs in case does not meet', () => {
  const [, area] = render(
    {
      display: 'grid',
      gridTemplateAreas: '"side main"',
      gridAutoColumns: '100px',
    },
    { gridArea: 'Main' },
  );

  expect(area.offsetLeft - area.parentElement!.offsetLeft).not.toBe(100);
});

it('reads a keyword in any case', () => {
  const [element] = render({
    position: 'Absolute',
    caretColor: 'Red',
    animation: 'spin 1s INFINITE',
  });
  const computed = getComputedStyle(element);

  expect(computed.position).toBe('absolute');
  expect(computed.caretColor).toBe(RED);
  expect(computed.animationIterationCount).toBe('infinite');
});
