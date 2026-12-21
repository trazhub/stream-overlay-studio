import { useCallback, useEffect, useState } from 'react';
import { ActionBar } from './components/ActionBar';
import { PreviewStage } from './components/PreviewStage';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { UpdateNotice, UpdateSettings } from './components/UpdatePanel';
import { useAppUpdate } from './state/useAppUpdate';
import { useObsLive } from './state/useObsLive';
import { useSubscriberAlerts } from './state/useSubscriberAlerts';
import { useRelayCount } from './state/useRelayCount';
import { useStudioState } from './state/useStudioState';
import { useTwitchCount } from './state/useTwitchCount';

export function App() {
  const studio = useStudioState();
  const live = useObsLive(studio.goals);
  const appUpdate = useAppUpdate();
  const alerts = useSubscriberAlerts(studio.alertLiveIds, live.emit);
  const youtube = useRelayCount('youtube');
  const kick = useRelayCount('kick');
  const twitch = useTwitchCount();
  const { goals, goalSources, goalKinds, setGoalCount } = studio;
  // Also re-applies after a reset or import replaces a value.
  useEffect(() => {
    goalSources.forEach((source, i) => {
      const slot = i as 0 | 1;
      const fromTwitch = goalKinds[slot] === 'followers' ? twitch.count : twitch.subscribers;
      if (source === 'twitch' && fromTwitch !== null) setGoalCount(slot, fromTwitch, goalKinds[slot]);
      if (source === 'youtube' && youtube.count !== null) setGoalCount(slot, youtube.count, 'subscribers');
      if (source === 'kick' && kick.count !== null) setGoalCount(slot, kick.count, 'subscribers');
    });
  }, [twitch.count, twitch.subscribers, youtube.count, kick.count, goalKinds, goalSources, goals, setGoalCount]);
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null);
  const notify = useCallback((message: string) => setToast({ message, id: Date.now() }), []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toast]);

  return (
    <div className="flex min-h-screen flex-col md:h-screen">
      <ActionBar
        config={studio.config}
        viewport={studio.viewport}
        obs={live}
        sourceSuffix={studio.config.type === 'goal' ? ` ${studio.goalSlot + 1}` : ''}
        onImport={studio.setConfig}
        onReset={() => {
          studio.reset();
          notify('Defaults restored.');
        }}
        notify={notify}
      />
      {appUpdate && (
        <UpdateNotice
          state={appUpdate.state}
          onInstall={appUpdate.install}
          onNotes={appUpdate.openNotes}
          onDismiss={appUpdate.dismiss}
        />
      )}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <Sidebar
          live={live}
          alerts={alerts}
          youtube={youtube}
          kick={kick}
          twitch={twitch}
          goal={{
            slot: studio.goalSlot,
            source: goalSources[studio.goalSlot],
            onSlot: studio.setGoalSlot,
            onSource: studio.setGoalSource,
            kind: goalKinds[studio.goalSlot],
            onKind: studio.setGoalKind,
          }}
          config={studio.config}
          onChange={studio.setConfig}
          onSelectType={studio.setActiveType}
        />
        <PreviewStage
          config={studio.config}
          viewport={studio.viewport}
          isCustomViewport={studio.isCustomViewport}
          onViewportChange={studio.setViewport}
        />
      </div>
      {appUpdate && (
        <UpdateSettings
          version={appUpdate.version}
          state={appUpdate.state}
          auto={appUpdate.auto}
          onAuto={appUpdate.setAuto}
          onCheck={appUpdate.check}
        />
      )}
      <Toast message={toast?.message ?? null} />
    </div>
  );
}
