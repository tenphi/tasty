import type { ESLintUtils, TSESLint } from '@typescript-eslint/utils';
import { withJSXReportGate } from './jsx-report-gate.js';
import { isTypeAwareJSX } from './type-aware-jsx.js';
import { version } from './version.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeOption(defaultValue: unknown, value: unknown): unknown {
  if (!isRecord(defaultValue) || !isRecord(value)) return value;
  return Object.fromEntries(
    [...new Set([...Object.keys(defaultValue), ...Object.keys(value)])].map(
      (key) => [
        key,
        key in value
          ? mergeOption(defaultValue[key], value[key])
          : defaultValue[key],
      ],
    ),
  );
}

/**
 * The page of a rule on GitHub, as it was in a release: on `main` it can
 * describe the next major version. A snapshot has no tag, but its commit in the
 * version.
 */
export function rulePage(name: string, release = version): string {
  const [, commit] = release.split('-snapshot.');
  const ref = commit ?? `@tastyle/eslint-plugin@${release}`;
  return `https://github.com/tenphi/tasty/blob/${ref}/packages/eslint-plugin/docs/rules/${name}.md`;
}

export function createRule<
  Options extends readonly unknown[],
  MessageIds extends string,
>({
  name,
  meta,
  defaultOptions,
  create,
}: Readonly<
  ESLintUtils.RuleWithMetaAndName<Options, MessageIds>
>): TSESLint.RuleModule<MessageIds, Options> & { name: string } {
  const defaults = meta.defaultOptions ?? defaultOptions ?? [];
  return {
    name,
    meta: {
      ...meta,
      docs: {
        ...meta.docs,
        url: rulePage(name),
      },
    },
    defaultOptions,
    create(context) {
      // This runs for each rule in each file, and most rules have no options.
      const copy = defaults.length > 0 ? structuredClone(defaults) : [];
      const options = copy.map((value, index) => {
        const configured = context.options?.[index];
        return configured === undefined
          ? value
          : mergeOption(value, configured);
      });
      // With typeAwareJSX, JSX prop types are asked for only by a report.
      return create(
        isTypeAwareJSX(context) ? withJSXReportGate(context) : context,
        options as unknown as Options,
      );
    },
  };
}
