import { SEPARATOR_ICONS } from '../../types/widget';
import { LIMITS } from '../../utils/sanitize';
import { ListEditor } from '../controls/ListEditor';
import { Select } from '../controls/Select';
import { TextField } from '../controls/TextField';
import { Toggle } from '../controls/Toggle';
import type { PanelProps } from './types';

export function TickerContent({ config, onChange }: PanelProps<'ticker'>) {
  const { separator, badge } = config;
  return (
    <>
      <ListEditor<string>
        items={config.messages}
        max={LIMITS.messages}
        addLabel="Add announcement"
        createItem={() => 'New announcement'}
        onChange={(messages) => onChange({ ...config, messages })}
        renderItem={(message, update, i) => (
          <input
            className="input"
            aria-label={`Announcement ${i + 1}`}
            value={message}
            maxLength={LIMITS.longText}
            onChange={(e) => update(e.target.value)}
          />
        )}
      />
      <Select
        label="Separator"
        value={separator.kind === 'icon' ? separator.icon : 'text'}
        options={[...SEPARATOR_ICONS, 'text'] as const}
        format={(o) => (o === 'text' ? 'Custom text' : o.replace(/^./, (c) => c.toUpperCase()))}
        onChange={(o) =>
          onChange({ ...config, separator: o === 'text' ? { kind: 'text', value: '//' } : { kind: 'icon', icon: o } })
        }
      />
      {separator.kind === 'text' && (
        <TextField
          label="Separator text"
          value={separator.value}
          maxLength={12}
          onChange={(value) => onChange({ ...config, separator: { kind: 'text', value } })}
        />
      )}
      <Toggle label="Show badge" checked={badge.enabled} onChange={(enabled) => onChange({ ...config, badge: { ...badge, enabled } })} />
      {badge.enabled && (
        <TextField label="Badge text" value={badge.text} maxLength={24} onChange={(text) => onChange({ ...config, badge: { ...badge, text } })} />
      )}
    </>
  );
}
