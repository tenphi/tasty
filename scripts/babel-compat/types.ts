import type { PluginItem } from '@babel/core';
import tastyZero from '@tastyle/compiler/babel-plugin';
import type { TastyZeroBabelOptions } from '@tastyle/compiler/babel-plugin';

const options: TastyZeroBabelOptions = {
  mode: 'inject',
  resolve: (source, importer) =>
    source.startsWith('~/') ? `${importer}/../${source.slice(2)}` : null,
};

export const plugins: PluginItem[] = [tastyZero, [tastyZero, options]];
