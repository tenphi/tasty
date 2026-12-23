// The base component of extension.tsx. `Tone` is not exported on purpose.
import type { ComponentType } from 'react';

interface Tone {
  name: 'light' | 'dark';
}
export interface KitProps {
  label: string;
  tone?: Tone;
}
export declare const Kit: ComponentType<KitProps>;
