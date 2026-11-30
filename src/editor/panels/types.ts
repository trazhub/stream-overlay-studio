import type { ConfigOf, WidgetConfig, WidgetType } from '../../types/widget';

export interface PanelProps<T extends WidgetType = WidgetType> {
  config: T extends WidgetType ? ConfigOf<T> : WidgetConfig;
  onChange: (config: WidgetConfig) => void;
}
