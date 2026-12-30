import type { ElementType } from 'react';

const DEFAULT_NAME = 'Anonymous';

interface NamedType {
  displayName?: string;
  name?: string;
  /** The component inside `forwardRef()`. */
  render?: unknown;
  /** The component inside `memo()`. */
  type?: unknown;
}

function nameOf(type: unknown): string | undefined {
  if (typeof type === 'string') return type;
  if (!type || (typeof type !== 'function' && typeof type !== 'object')) {
    return undefined;
  }

  const component = type as NamedType;
  if (component.displayName) return component.displayName;
  // In Server Components, a client component of a CommonJS file is a function
  // that throws when someone reads another property.
  if (typeof type === 'function') return component.name || undefined;

  // `forwardRef()` and `memo()` return objects; name them after what they wrap.
  return nameOf(component.render) ?? nameOf(component.type);
}

/**
 * A readable name for a component: its `displayName`, else its function name,
 * looking through `forwardRef()` and `memo()` to the component they wrap. A
 * tag name names itself. Falls back to `fallbackName` when there is none.
 */
export function getDisplayName<T>(
  Component: ElementType<T>,
  fallbackName = DEFAULT_NAME,
): string {
  return nameOf(Component) ?? fallbackName;
}
