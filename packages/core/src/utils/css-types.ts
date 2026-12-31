import type { Properties } from 'csstype';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- an interface keeps its short name in errors and declarations
export interface CSSProperties extends Properties<string | number> {}
