/**
 * The warnings of the pipeline. Each has a code, by which a test can tell them
 * apart in a handler of its own.
 */

import { warnOnceDev } from '../utils/warnings';

type TastyWarningCode =
  | 'INVALID_SELECTOR_AFFIX'
  | 'XOR_CHAIN_TOO_LONG'
  | 'INTERNAL_PSEUDO_USED'
  | 'SELECTOR_KEY'
  | 'RECIPE_NOT_APPLIED'
  | 'INVALID_FALLBACK_KEY'
  | 'MISPLACED_DEFAULT_STATE'
  | 'REDUNDANT_DEFAULT_STATE'
  | 'HANDLER_CAMEL_CASE_KEY'
  | 'INVALID_STATE_KEY'
  | 'PSEUDO_ELEMENT_STATE_IGNORED'
  | 'CIRCULAR_STATE_ALIAS'
  | 'INVALID_KEYFRAMES_STEP';

interface TastyWarning {
  code: TastyWarningCode;
  message: string;
}

type TastyWarningHandler = (warning: TastyWarning) => void;

const defaultWarningHandler: TastyWarningHandler = ({ message }) => {
  warnOnceDev(message, message);
};

let warningHandler: TastyWarningHandler = defaultWarningHandler;

/**
 * Sets another handler, for tests. Returns a function that restores the
 * previous one.
 */
export function setWarningHandler(handler: TastyWarningHandler): () => void {
  const previous = warningHandler;
  warningHandler = handler;
  return () => {
    warningHandler = previous;
  };
}

/**
 * Warns once about each message. The body is empty in a production bundle, for
 * the reason that `warnOnceInDevBuild()` gives.
 */
export function emitWarning(code: TastyWarningCode, message: string): void {
  try {
    if (process.env.NODE_ENV !== 'production') {
      warningHandler({ code, message });
    }
  } catch {
    // A page without a bundler has no `process`.
    warningHandler({ code, message });
  }
}
