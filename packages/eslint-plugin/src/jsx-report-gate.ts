import type { TSESTree } from '@typescript-eslint/utils';
import type { RuleContext } from '@typescript-eslint/utils/ts-eslint';

type Decision = () => boolean;

// The JSX attributes each gated rule context waits to decide on.
const gates = new WeakMap<object, Map<TSESTree.JSXAttribute, Decision>>();

/**
 * A rule context whose reports inside a gated JSX attribute wait for that
 * attribute's decision. Whether a prop is a style takes the compiler, and only
 * a value that would be reported needs the answer: deciding at the report keeps
 * a file whose values are valid from starting it. Reports from deferred checks,
 * made at `Program:exit`, wait the same way.
 */
export function withJSXReportGate<
  Context extends RuleContext<string, readonly unknown[]>,
>(context: Context): Context {
  const decisions = new Map<TSESTree.JSXAttribute, Decision>();
  const report: Context['report'] = (descriptor) => {
    const attribute =
      'node' in descriptor ? enclosingAttribute(descriptor.node) : undefined;
    const keep = attribute && decisions.get(attribute);
    if (keep && !keep()) return;
    context.report(descriptor);
  };
  // A frozen context cannot take another `report`, so forward to it instead.
  const gated = new Proxy({} as Context, {
    get(_, key) {
      if (key === 'report') return report;
      const value: unknown = Reflect.get(context, key, context);
      return typeof value === 'function' ? value.bind(context) : value;
    },
    has: (_, key) => key in context,
  });
  gates.set(gated, decisions);
  return gated;
}

/**
 * Let reports inside `attribute` wait for `keep`, which runs at most once.
 * Returns false when `context` has no gate, so the caller decides now.
 */
export function gateJSXAttribute(
  context: object,
  attribute: TSESTree.JSXAttribute,
  keep: Decision,
): boolean {
  const decisions = gates.get(context);
  if (!decisions) return false;
  if (!decisions.has(attribute)) {
    let kept: boolean | undefined;
    decisions.set(attribute, () => (kept ??= keep()));
  }
  return true;
}

/** The nearest JSX attribute around a node; a token has no parent. */
function enclosingAttribute(
  node: TSESTree.Node | TSESTree.Token,
): TSESTree.JSXAttribute | undefined {
  let current = node as TSESTree.Node | undefined;
  for (; current; current = current.parent) {
    if (current.type === 'JSXAttribute') return current;
  }
  return undefined;
}
