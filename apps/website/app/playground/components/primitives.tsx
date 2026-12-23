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
    containerType: 'inline-size',
    border: { '': 0, '@mobile': '#border bottom' },
    fill: '#surface',
    width: 'min 0',
    height: 'min 0',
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
    padding: { '': '0 2x', '@tablet': '0 1.25x' },
    fill: { '': '#clear', hovered: '#surface-3', selected: '#surface' },
    color: {
      '': '#text-soft',
      hovered: '#text',
      selected: '#accent-text',
    },
    cursor: 'pointer',
    preset: 't3m',
    textDecoration: 'none',
    '$border-width': '2px',
    border: {
      '': '#clear bottom',
      selected: '#accent-text bottom',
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
    hide: { '': false, '@mobile | @(w < 400px)': true },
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
    Value: {
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
    },
    Trigger: {
      display: 'inline-flex',
      alignItems: 'center',
      height: { '': '4.5x', panel: '100%' },
      width: '100%',
      padding: '0 4x 0 1.5x',
      font: true,
      preset: 't3m',
      radius: { '': '1r', panel: 0 },
      border: { '': '#border', '@own(open)': '#accent-text', panel: 'none' },
      fill: {
        '': '#surface-2',
        panel: '#clear',
        '@own(hovered)': '#surface-3',
      },
      color: '#text',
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
        <IconChevronDown size={16} />
      </SelectChevron>
    </SelectWrap>
  );
}

export const Toolbar = tasty({
  styles: {
    display: 'flex',
    flow: 'row',
    placeItems: 'center',
    fill: '#surface',
    border: '#border bottom',
    flexShrink: 0,
    gap: '0.5x',
    padding: { '': '1x 2x', '@mobile': '0.75x 1x' },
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
    gap: '0.75x',
    padding: { '': '0.75x 1.5x', '@mobile': '1x' },
    height: 'min 4.5x',
    fill: { '': '#clear', hovered: '#surface-3', pressed: '#accent-text.12' },
    color: { '': '#text-soft', hovered: '#text' },
    border: 'none',
    cursor: 'pointer',
    radius: '1r',
    outline: { '': 'none', 'focus-visible': '1ow #accent-text / -1ow' },
    transition: 'theme',
    preset: 't3m',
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
        <IconChevronDown size={16} />
      </SelectChevron>
    </SelectWrap>
  );
}

export const ModifiedBadge = tasty({
  as: 'span',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    preset: 't4m',
    color: '#accent-text',
    hide: { '': true, visible: false },
  },
});

export const CopiedToast = tasty({
  as: 'span',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    preset: 't4m',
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
  element: 'PreviewFrame',
  styles: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    width: '100%',
    border: 'none',
    fill: '#surface',
  },
});
