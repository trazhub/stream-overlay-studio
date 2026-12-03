import { SOCIAL_LAYOUTS, SOCIAL_PLATFORMS, type SocialItem } from '../../types/widget';
import { LIMITS } from '../../utils/sanitize';
import { PLATFORM_NAMES, PlatformIcon } from '../../widget/components/PlatformIcon';
import { ListEditor } from '../controls/ListEditor';
import { Select } from '../controls/Select';
import type { PanelProps } from './types';

export function SocialContent({ config, onChange }: PanelProps<'social'>) {
  return (
    <>
      <Select label="Layout" value={config.layout} options={SOCIAL_LAYOUTS} onChange={(layout) => onChange({ ...config, layout })} />
      <ListEditor<SocialItem>
        items={config.items}
        max={LIMITS.items}
        addLabel="Add account"
        createItem={() => ({ platform: 'x', handle: '@handle' })}
        onChange={(items) => onChange({ ...config, items })}
        renderItem={(item, update, i) => (
          <>
            <div className="flex items-end gap-2">
              <span className="pb-2 text-neutral-400">
                <PlatformIcon platform={item.platform} />
              </span>
              <div className="flex-1">
                <Select
                  label={`Account ${i + 1}`}
                  value={item.platform}
                  options={SOCIAL_PLATFORMS}
                  format={(p) => PLATFORM_NAMES[p]}
                  onChange={(platform) => update({ ...item, platform })}
                />
              </div>
            </div>
            <input
              className="input"
              aria-label={`Handle ${i + 1}`}
              value={item.handle}
              maxLength={LIMITS.shortText}
              onChange={(e) => update({ ...item, handle: e.target.value })}
            />
          </>
        )}
      />
    </>
  );
}
