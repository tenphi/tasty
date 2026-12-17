'use client';

import type { Ref } from 'react';
import { mergeProps } from '@uniaria/react';
import { useTabs } from '@uniaria/react/tabs';
import { tasty } from '@tenphi/tasty';
import { IconChevronDown } from '@tabler/icons-react';
import Select, { type SelectOption } from '../../ui/Select';

export const Panel = tasty({
  styles: {
    display: 'flex',
    hide: {
      '': false,
      'mobileHidden & @mobile': true,
    },
    flow: 'column',
    overflow: 'hidden',
    position: 'relative',
    border: '#border right bottom',
    fill: '#surface',
    flexGrow: {
      '': 0,
      '@mobile': 1,
    },
    flexShrink: {
      '': 0,
      '@mobile': 1,
    },
    flexBasis: {
      '': 'auto',
      '@mobile': 0,
    },
    height: {
      '': 'min auto',
      '@mobile': 'min 0',
    },
  },
});

export const PanelHeaderBar = tasty({
  styles: {
    display: 'flex',
    hide: { '': false, 'mobile ^ @mobile': true },
    flow: 'row',
    padding: { '': '0 2x', '@mobile': '1x right' },
    height: '$panel-header-height',
    fill: '#surface-2',
    color: '#text-soft',
    preset: 'label',
    border: '#border bottom',
    flexShrink: 0,
    gap: '1x',
  },
});

export const HeaderLabel = tasty({
  as: 'span',
  styles: {
    display: 'inline-flex',
    hide: {
      '': false,
      '@mobile': true,
    },
    placeItems: 'center',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
  },
});

const TabBar = tasty({
  styles: {
    display: 'flex',
    flow: 'row',
    fill: '#surface-2',
    border: '#border bottom',
    flexShrink: 0,
    height: '$panel-header-height',
  },
});

const Tab = tasty({
  as: 'button',
  styles: {
    display: 'flex',
    placeItems: 'center',
    padding: '0 2x',
    fill: {
      '': '#clear',
      selected: '#surface-3',
    },
    color: {
      '': '#text-soft',
      selected: '#text',
    },
    cursor: 'pointer',
    preset: {
      '': 'label-soft',
      selected: 'label-soft / strong',
    },
    font: 'monospace',
    '$border-width': '2px',
    border: {
      '': '#clear bottom',
      selected: '#accent-surface bottom',
    },
    outline: { '': 'none', 'focus-visible': '1ow #accent-text / -1ow' },
    transition: 'theme',
  },
});

export const EditorWrap = tasty({
  styles: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    height: 'min 0',
    overflow: 'hidden',
  },
});

const PanelLabel = tasty(HeaderLabel, {
  styles: {
    padding: '0 2x',
    border: '#border right',
    flexGrow: 0,
    flexShrink: 0,
    color: '#text-soft',
    preset: 'label',
  },
});

const TabRoot = tasty({
  styles: { display: 'contents' },
});
const TabList = tasty({
  styles: { display: 'flex', overflow: 'auto hidden', scrollbar: 'none' },
});

interface EditorTab {
  key: string;
  label: string;
  container: Ref<HTMLDivElement>;
}

export function EditorTabs({
  label,
  items,
  showLabel,
}: {
  label: string;
  items: EditorTab[];
  showLabel?: boolean;
}) {
  const tabs = useTabs({ items });

  return (
    <TabRoot {...tabs.parts.root}>
      <TabBar>
        {showLabel && <PanelLabel>{label}</PanelLabel>}
        <TabList {...tabs.parts.list} aria-label={label}>
          {items.map(({ key, label }) => (
            <Tab key={key} {...tabs.getItemProps('tab', key)}>
              {label}
            </Tab>
          ))}
        </TabList>
      </TabBar>
      {items.map(({ key, container }) => (
        <EditorWrap
          key={key}
          {...mergeProps(tabs.getItemProps('panel', key), { ref: container })}
        />
      ))}
    </TabRoot>
  );
}

const SelectWrap = tasty({
  styles: {
    position: 'relative',
    display: 'inline-flex',
    placeItems: 'center',
    flexGrow: { '': 0, panel: 1 },
    width: 'min 0',
    Value: { textOverflow: 'ellipsis' },
    Trigger: {
      display: 'inline-flex',
      alignItems: 'center',
      height: '100%',
      width: '100%',
      padding: { '': '0.5x 3x 0.5x 1.5x', panel: '0 3x 0 1.5x' },
      font: true,
      preset: 'label',
      radius: { '': '0.5r', panel: 0 },
      border: 'none',
      fill: { '': '#clear', '@own(hovered)': '#surface-3' },
      color: { '': '#text', panel: '#text-soft' },
      cursor: 'pointer',
      outline: { '': 'none', '@own(focus-visible)': '1ow #accent-text / -1ow' },
    },
  },
});

const SelectChevron = tasty({
  as: 'span',
  styles: {
    position: 'absolute',
    inset: '1x right, 50% top',
    transform: 'translateY(-50%)',
    display: 'inline-flex',
    placeItems: 'center',
    color: '#text-soft',
    pointerEvents: 'none',
  },
});

const MOBILE_PANEL_OPTIONS = [
  { value: 'preview', label: 'Preview' },
  { value: 'css', label: 'Generated CSS' },
  { value: 'html', label: 'HTML Output' },
];

interface PickerProps {
  value: string;
  onChange: (value: string) => void;
}

export function MobilePanelSelect(props: PickerProps) {
  return (
    <SelectWrap mods={{ panel: true }}>
      <Select
        {...props}
        options={MOBILE_PANEL_OPTIONS}
        label="Output panel"
        playground
      />
      <SelectChevron aria-hidden>
        <IconChevronDown size={12} />
      </SelectChevron>
    </SelectWrap>
  );
}

export const Toolbar = tasty({
  styles: {
    display: 'flex',
    flow: 'row',
    placeItems: 'center',
    fill: '#surface-2',
    border: '#border bottom',
    flexShrink: 0,
    gap: '0.5x',
    padding: '0.5x 1x',
  },
});

export const ToolbarSpacer = tasty({
  styles: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
  },
});

export const ToolbarButton = tasty({
  as: 'button',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    placeContent: 'center',
    gap: '0.5x',
    padding: '0.5x 1.5x',
    fill: {
      '': '#clear',
      ':hover': '#surface-3',
    },
    color: {
      '': '#text-soft',
      ':hover': '#text',
    },
    border: 'none',
    cursor: 'pointer',
    radius: '$button-radius',
    transition: 'theme',
    preset: 'label',
    flexShrink: 0,
    whiteSpace: 'nowrap',
    Text: { hide: { '': false, '@mobile': true } },
  },
  elements: { Text: 'span' },
});

export function ExampleSelect(
  props: PickerProps & { options: SelectOption[] },
) {
  return (
    <SelectWrap>
      <Select {...props} label="Playground example" playground />
      <SelectChevron aria-hidden>
        <IconChevronDown size={12} />
      </SelectChevron>
    </SelectWrap>
  );
}

export const ModifiedBadge = tasty({
  as: 'span',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    preset: 'label',
    color: '#accent-text',
    hide: { '': false, '!visible & @mobile': true },
    opacity: {
      '': 0,
      visible: 1,
    },
    $transition: { '': '0.2s', '@reduce-motion': '0s' },
    transition: 'opacity',
  },
});

export const CopiedToast = tasty({
  as: 'span',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    preset: 'label',
    color: '#accent-text',
    hide: { '': false, '!visible & @mobile': true },
    opacity: {
      '': 0,
      visible: 1,
    },
    $transition: { '': '0.3s', '@reduce-motion': '0s' },
    transition: 'opacity',
    pointerEvents: 'none',
  },
});

export const PreviewFrame = tasty({
  as: 'iframe',
  styles: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    width: '100%',
    border: 'none',
    fill: '#surface',
  },
});

export const OutputSection = tasty({
  styles: {
    display: {
      '': 'contents',
      '@mobile': 'flex',
    },
    flow: 'column',
    overflow: 'hidden',
    height: 'min 0',
  },
});
