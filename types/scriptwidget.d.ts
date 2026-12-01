/**
 * Ambient types for the ScriptWidget runtime API used by this package.
 *
 * Only the surface this package touches is declared: no React, no DOM and no
 * third-party type packages, so the project keeps zero npm dependencies.
 */

type SWEnvKey =
  | 'timeline-date'
  | 'timeline-time-zone'
  | 'timeline-slot'
  | 'timeline-is-projection'
  | 'widget-size'
  | 'widget-param'
  | 'widget-rendering-mode'
  | 'live-activity-state'
  | 'live-activity-is-stale'
  | 'live-activity-surface'
  | 'action-id'
  | 'action-source'
  | 'action-value'
  | 'control-id'
  | 'control-value';

type SWFont =
  | 'largeTitle'
  | 'title'
  | 'title2'
  | 'title3'
  | 'headline'
  | 'subheadline'
  | 'body'
  | 'callout'
  | 'footnote'
  | 'caption'
  | 'caption2';

type SWFontWeight =
  | 'ultraLight'
  | 'thin'
  | 'light'
  | 'regular'
  | 'medium'
  | 'semibold'
  | 'bold'
  | 'heavy'
  | 'black';

type SWFontDesign = 'default' | 'rounded' | 'serif' | 'monospaced';

type SWAlignment =
  | 'center'
  | 'leading'
  | 'trailing'
  | 'top'
  | 'bottom'
  | 'topLeading'
  | 'topTrailing'
  | 'bottomLeading'
  | 'bottomTrailing'
  | 'firstTextBaseline'
  | 'lastTextBaseline';

/** Shared props documented for every native component. */
interface SWCommonProps {
  background?: string;
  color?: string;
  font?: SWFont;
  fontWeight?: SWFontWeight;
  fontDesign?: SWFontDesign;
  frame?: number | string;
  padding?: number | string;
  corner?: number;
  opacity?: number;
  alignment?: SWAlignment;
  clip?: 'circle' | 'rect' | 'capsule' | 'ellipse';
  widgetAccentable?: boolean;
  linkurl?: string;
}

type SWChildNode = JSX.Element | string | number;
type SWChildren = SWChildNode | SWChildNode[];

interface SWStackProps extends SWCommonProps {
  spacing?: number;
  children?: SWChildren;
}

interface SWTextProps extends SWCommonProps {
  text?: string;
  children?: SWChildren;
}

interface SWDateProps extends SWCommonProps {
  date: number;
  style?: 'time' | 'date' | 'relative' | 'offset' | 'timer';
  children?: SWChildren;
}

interface SWIconProps extends SWCommonProps {
  systemName: string;
  size?: number;
  children?: SWChildren;
}

interface SWButtonProps extends SWCommonProps {
  action?: 'reload';
  children?: SWChildren;
}

interface SWProgressProps extends SWCommonProps {
  value: number;
  total?: number;
  label?: string;
  style?: 'linear' | 'circular';
  trackColor?: string;
  thickness?: number;
  children?: SWChildren;
}

interface SWRingProps extends SWCommonProps {
  value: number;
  thickness?: number;
  trackColor?: string;
  children?: SWChildren;
}

interface SWRectProps extends SWCommonProps {
  rotation?: number;
  trim?: number | string;
  stroke?: string;
  children?: SWChildren;
}

interface SWRoundedRectProps extends SWRectProps {
  radius?: number;
}

interface SWCapsuleProps extends SWRectProps {}

declare function $render(element: JSX.Element): void;
declare function $import(path: string): void;
declare function $getenv(key: SWEnvKey): string;
declare const $device: {
  isdarkmode(): boolean;
};
declare const $file: {
  exists(path: string): boolean;
  read(path: string): string;
  readJSON(path: string): unknown;
};
declare const $system: {
  timeZone():
    | { identifier?: string; abbreviation?: string; offsetSeconds?: number }
    | null
    | undefined;
};

declare namespace JSX {
  /** Opaque branded element produced by the ScriptWidget compiler. */
  type Element = {
    readonly __swElement: 'JSX.Element';
  };

  interface ElementChildrenAttribute {
    children: {};
  }

  interface IntrinsicElements {
    vstack: SWStackProps;
    hstack: SWStackProps;
    zstack: SWCommonProps & { children?: SWChildren };
    spacer: SWCommonProps;
    text: SWTextProps;
    date: SWDateProps;
    icon: SWIconProps;
    button: SWButtonProps;
    divider: SWCommonProps;
    progress: SWProgressProps;
    ring: SWRingProps;
    rect: SWRectProps;
    roundedrect: SWRoundedRectProps;
    capsule: SWCapsuleProps;
  }
}
