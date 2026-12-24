/** Each recorded configuration on its own, with styles that read from it. */

export async function renderCorpus({ entries }, corpus, add) {
  const { computeStyles, configure, resetConfig } = await import(entries.react);
  const { createServerStyleCollector, runWithCollector } = await import(
    entries.ssr
  );

  for (const [index, config] of corpus.configs.entries()) {
    const name = `${corpus.name} config #${index} ${JSON.stringify(config)}`;

    await add('configuration', name, () => {
      resetConfig();
      configure(config);

      const [recipe] = Object.keys(config.recipes ?? {});
      const [keyframes] = Object.keys(config.keyframes ?? {});
      const styles = {
        padding: '2x',
        border: true,
        fill: { '': '#purple.1', '@mobile | hovered': '#surface' },
        preset: 't3',
        recipe,
        animation: keyframes && `${keyframes} 1s`,
      };

      const collector = createServerStyleCollector();
      const { className } = runWithCollector(collector, () =>
        computeStyles(styles),
      );
      return `${className}\n${collector.getCSS()}`;
    });
  }
}
