import { definePackage } from '../../tsdown.shared.ts';

export default definePackage(import.meta.dirname, {
  'runtime-state':
    /[\\/](?:config-resources|ssr[\\/](?:collect-at-rules|ssr-collector-ref)|utils[\\/]raw-css)\.ts$/,
  hydration:
    /[\\/](?:injector[\\/](?:global-state|types)|ssr[\\/]hydrate)\.ts$/,
  'config-engine':
    /[\\/](?:config-normalize|utils[\\/](?:lift-at-rules|resolve-recipes-core|typography))\.ts$/,
  'shared-utils':
    /[\\/]utils[\\/](?:check-token-key|empty-values|has-keys|is-dev-env|is-selector|merge-styles|read-state-map|state-map|warnings)\.ts$/,
  dsl: /[\\/](?:parser[\\/].+|plugins[\\/].+|utils[\\/](?:color-math|color-space|selector-transform|string|styles)\.ts)$/,
  'css-definitions':
    /[\\/](?:(?:functions|keyframes|properties|font-face|counter-style)[\\/].+|ssr[\\/](?:artifacts|format-global-rules|format-keyframes|format-property|format-rules)\.ts|utils[\\/](?:format-descriptors|hash|name-prefix)\.ts)$/,
  'style-engine':
    /[\\/](?:config-state\.ts|ssr[\\/](?:configured-styles|format-at-rules)\.ts|(?:styles|chunks|pipeline|states)[\\/].+|utils[\\/]case-converter\.ts)$/,
  // Hook-free computation and prop helpers belong with the core runtime.
  'runtime-engine':
    /[\\/](?:src[\\/](?:config|compute-styles|rsc-cache)\.ts|prop-handlers\.ts|injector[\\/].+|style-functions[\\/].+|utils[\\/](?:client-state|deps-equal|filter-base-props|mod-attrs|process-tokens|resolve-recipes)\.ts)$/,
});
