import type { TSESTree } from '@typescript-eslint/utils';
import type { RuleContext } from '@typescript-eslint/utils/ts-eslint';

type Decision = () => boolean;

// The JSX attributes, and the values in them, each gated rule context waits to
// decide on.
const gates = new WeakMap<object, Map<TSESTree.Node, Decision>>();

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
  const decisions = new Map<TSESTree.Node, Decision>();
  const report: Context['report'] = (descriptor) => {
    const keep =
      'node' in descriptor
        ? nearestDecision(decisions, descriptor.node)
        : undefined;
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
 * Let reports inside `node`, a JSX attribute or a value in one, wait for `keep`,
 * which runs at most once. The decision of a value goes before that of its
 * attribute. Returns false when `context` has no gate, so the caller decides now.
 */
export function gateJSXReports(
  context: object,
  node: TSESTree.Node,
  keep: Decision,
): boolean {
  const decisions = gates.get(context);
  if (!decisions) return false;
  if (!decisions.has(node)) {
    let kept: boolean | undefined;
    decisions.set(node, () => (kept ??= keep()));
  }
  return true;
}

/** The decision for a node, up to its JSX attribute; a token has no parent. */
function nearestDecision(
  decisions: ReadonlyMap<TSESTree.Node, Decision>,
  node: TSESTree.Node | TSESTree.Token,
): Decision | undefined {
  let current = node as TSESTree.Node | undefined;
  for (; current; current = current.parent) {
    const decision = decisions.get(current);
    if (decision || current.type === 'JSXAttribute') return decision;
  }
  return undefined;
}
