import type { WidgetConfig, WidgetType } from '../../types/widget';
import { RELAY_URL } from '../../config/relay';
import { TWITCH_CLIENT_ID } from '../../config/twitch';
import { AlertContent } from '../panels/AlertContent';
import { CreditsContent } from '../panels/CreditsContent';
import { EventsContent } from '../panels/EventsContent';
import { AnimationPanel } from '../panels/Animation';
import { CountdownContent } from '../panels/CountdownContent';
import { GoalContent } from '../panels/GoalContent';
import { SocialContent } from '../panels/SocialContent';
import { ThemePanel } from '../panels/Theme';
import { TickerContent } from '../panels/TickerContent';
import { TypographyPanel } from '../panels/Typography';
import type { ObsLive } from '../state/useObsLive';
import type { SubscriberAlerts } from '../state/useSubscriberAlerts';
import type { TwitchCount } from '../state/useTwitchCount';
import type { RelayCount } from '../state/useRelayCount';
import { AlertPanel } from './AlertPanel';
import { CollapsibleSection } from './CollapsibleSection';
import { GoalPicker, type GoalChoice } from './GoalPicker';
import { ObsLivePanel } from './ObsLivePanel';
import { PresetPicker } from './PresetPicker';
import { RelayPanel } from './RelayPanel';
import { TwitchPanel } from './TwitchPanel';
import { WidgetTabs } from './WidgetTabs';

interface Props {
  config: WidgetConfig;
  onChange: (config: WidgetConfig) => void;
  onSelectType: (type: WidgetType) => void;
  live: ObsLive;
  alerts: SubscriberAlerts;
  youtube: RelayCount;
  kick: RelayCount;
  twitch: TwitchCount;
  goal: GoalChoice;
}

function ContentPanel({ config, onChange }: Pick<Props, 'config' | 'onChange'>) {
  switch (config.type) {
    case 'countdown':
      return <CountdownContent config={config} onChange={onChange} />;
    case 'social':
      return <SocialContent config={config} onChange={onChange} />;
    case 'goal':
      return <GoalContent config={config} onChange={onChange} />;
    case 'ticker':
      return <TickerContent config={config} onChange={onChange} />;
    case 'alert':
      return <AlertContent config={config} onChange={onChange} />;
    case 'events':
      return <EventsContent config={config} onChange={onChange} />;
    case 'credits':
      return <CreditsContent config={config} onChange={onChange} />;
  }
}

export function Sidebar({ config, onChange, onSelectType, live, alerts, youtube, kick, twitch, goal }: Props) {
  return (
    <aside className="order-2 w-full shrink-0 border-neutral-800 md:order-1 md:w-80 bg-neutral-900 md:overflow-y-auto md:border-r">
      <WidgetTabs active={config.type} onSelect={onSelectType} />
      {config.type === 'goal' && (
        <>
          <GoalPicker {...goal} />
          {goal.source === 'twitch' && TWITCH_CLIENT_ID && <TwitchPanel twitch={twitch} kind={goal.kind} />}
          {goal.source === 'youtube' && RELAY_URL && <RelayPanel key="youtube" platform="youtube" relay={youtube} />}
          {goal.source === 'kick' && RELAY_URL && <RelayPanel key="kick" platform="kick" relay={kick} />}
          <ObsLivePanel live={live} />
        </>
      )}
      {(config.type === 'alert' || config.type === 'events') && (
        <>
          <AlertPanel alerts={alerts} obs={live} feedsList={config.type === 'events'} />
          <ObsLivePanel live={live} />
        </>
      )}
      <PresetPicker config={config} onChange={onChange} />
      {/* Keyed so half-typed drafts never carry over between widgets. */}
      <div key={config.type === 'goal' ? `goal-${goal.slot}` : config.type}>
        <CollapsibleSection title="Content" defaultOpen>
          <ContentPanel config={config} onChange={onChange} />
        </CollapsibleSection>
        <CollapsibleSection title="Typography">
          <TypographyPanel config={config} onChange={onChange} />
        </CollapsibleSection>
        <CollapsibleSection title="Colors & Theme">
          <ThemePanel config={config} onChange={onChange} />
        </CollapsibleSection>
        <CollapsibleSection title="Animation / Timing">
          <AnimationPanel config={config} onChange={onChange} />
        </CollapsibleSection>
      </div>
    </aside>
  );
}
