import type { CreditSection } from '../../types/widget';
import { LIMITS } from '../../utils/sanitize';
import { ListEditor } from '../controls/ListEditor';
import { TextField } from '../controls/TextField';
import type { PanelProps } from './types';

export function CreditsContent({ config, onChange }: PanelProps<'credits'>) {
  return (
    <>
      <TextField label="Title" value={config.title} onChange={(title) => onChange({ ...config, title })} />
      <ListEditor<CreditSection>
        items={config.sections}
        max={LIMITS.items}
        addLabel="Add section"
        createItem={() => ({ heading: 'New section', names: [] })}
        onChange={(sections) => onChange({ ...config, sections })}
        renderItem={(section, update, i) => (
          <>
            <input
              className="input"
              aria-label={`Section ${i + 1} heading`}
              value={section.heading}
              maxLength={LIMITS.shortText}
              onChange={(e) => update({ ...section, heading: e.target.value })}
            />
            <textarea
              className="input min-h-20"
              aria-label={`Section ${i + 1} names, one per line`}
              placeholder="One name per line"
              value={section.names.join('\n')}
              onChange={(e) => update({ ...section, names: e.target.value.split('\n').slice(0, LIMITS.creditNames) })}
            />
          </>
        )}
      />
      <p className="text-xs text-neutral-500">
        Type your own names. Nothing is fetched from YouTube or any other service. Up to {LIMITS.creditNames} names
        per section.
      </p>
    </>
  );
}
