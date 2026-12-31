/**
 * Which handlers run for the styles of one element, and in which order.
 */

import { getStyleHandlers } from '../styles';
import { handlerInputs } from '../styles/create-handler';
import type { Styles } from '../styles/types';
import { getWeakerNames } from '../styles/weaker-names';
import { dropEmptyValue } from '../utils/empty-values';
import { isLostInherit, isStateMap } from '../utils/read-state-map';
import { dropVendorPrefix } from '../utils/string';
import type {
  AnyStyleHandler,
  StyleMap,
  StyleValue,
  StyleValueStateMap,
} from '../utils/styles';

import type { ConditionNode } from './conditions';
import type { CSSRule } from './materialize-types';

/** A rule with its condition, to compare it with the rules of another handler. */
export type OrderedRule = [ConditionNode, CSSRule];

/** A handler that has styles to handle on a selector. */
export interface QueuedHandler {
  handler: AnyStyleHandler;
  /** Every style name the handler receives. */
  inputs: readonly string[];
  styleMap: StyleMap;
  /** How many of the handler's styles are state maps. */
  stateMaps: number;
  /** More than the level of its shorthands, or 0 without one. */
  level: number;
  /** Its rules, when it is the shorthand or the longhand of another handler. */
  rules?: OrderedRule[];
  /** The rules of the handlers whose styles it wins over. */
  shorthands?: Set<OrderedRule[]>;
}

/** The handlers of some styles, each with the styles that it reads. */
export function buildHandlerQueue(
  styleKeys: string[],
  styles: Styles,
): QueuedHandler[] {
  const queue: QueuedHandler[] = [];
  const seenHandlers = new Set<AnyStyleHandler>();
  /** By the names of the styles in camelCase, without a vendor prefix. */
  const queueByInput = new Map<string, QueuedHandler[]>();

  for (const styleName of styleKeys) {
    for (const handler of getStyleHandlers(styleName)) {
      if (seenHandlers.has(handler)) continue;
      seenHandlers.add(handler);

      const inputs = handlerInputs(handler);
      const styleMap: StyleMap = {};
      const queued = { handler, inputs, styleMap, stateMaps: 0, level: 0 };
      queue.push(queued);

      for (const name of inputs) {
        const val = styles[name];
        if (val !== undefined && !isLostInherit(val, name)) {
          const key = name.includes('-') ? dropVendorPrefix(name) : name;
          const others = queueByInput.get(key);
          if (others) others.push(queued);
          else queueByInput.set(key, [queued]);

          styleMap[name] = dropEmptyValue(
            name,
            val as StyleValue | StyleValueStateMap,
          );
          if (isStateMap(val)) queued.stateMaps++;
        }
      }
    }
  }

  return queue.length > 1 ? sortLonghands(queue, queueByInput) : queue;
}

/**
 * Put each shorthand before its longhands, and note which rules a longhand has
 * to win over: see `getWeakerNames()`. The other handlers keep their order.
 *
 * `queueByInput` counts a style that a handler only reads, because the handler
 * can write its property too: `overflow` is `hidden` for a `textOverflow`.
 */
function sortLonghands(
  queue: QueuedHandler[],
  queueByInput: Map<string, QueuedHandler[]>,
): QueuedHandler[] {
  const sorted: QueuedHandler[] = [];

  const visit = (queued: QueuedHandler): void => {
    if (queued.shorthands) return;
    queued.shorthands = new Set();

    for (const name of queued.handler.handles) {
      if (queued.styleMap[name] === undefined) continue;

      for (const weakerName of getWeakerNames(name)) {
        for (const shorthand of queueByInput.get(weakerName) ?? []) {
          if (shorthand === queued) continue;

          visit(shorthand);
          queued.rules ??= [];
          queued.shorthands.add((shorthand.rules ??= []));
          queued.level = Math.max(queued.level, shorthand.level + 1);
        }
      }
    }

    sorted.push(queued);
  };
  queue.forEach(visit);

  return sorted;
}
