import { useCallback, useEffect, useState } from 'react';
import { ActionBar } from './components/ActionBar';
import { PreviewStage } from './components/PreviewStage';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { useObsLive } from './state/useObsLive';
import { useStudioState } from './state/useStudioState';
import { useTwitchCount } from './state/useTwitchCount';
import { useYouTubeCount } from './state/useYouTubeCount';

export function App() {
  const studio = useStudioState();
  const live = useObsLive(studio.goal);
  const youtube = useYouTubeCount();
  const twitch = useTwitchCount();
  // Only one source can fill in Current: starting one stops the other.
  const startYouTube: typeof youtube.start = (settings) => {
    if (twitch.connected) twitch.disconnect();
    youtube.start(settings);
  };
  const connectTwitch = () => {
    youtube.stop();
    twitch.connect();
  };
  const { goal, setGoalCount } = studio;
  // Also re-applies after a reset or import replaces the value.
  useEffect(() => {
    if (twitch.count !== null) setGoalCount(twitch.count, 'followers');
    else if (youtube.count !== null) setGoalCount(youtube.count, 'subscribers');
  }, [twitch.count, youtube.count, goal.current, setGoalCount]);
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
        onImport={studio.setConfig}
        onReset={() => {
          studio.reset();
          notify('Defaults restored.');
        }}
        notify={notify}
      />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <Sidebar live={live} youtube={{ ...youtube, start: startYouTube }} twitch={{ ...twitch, connect: connectTwitch }} config={studio.config} onChange={studio.setConfig} onSelectType={studio.setActiveType} />
        <PreviewStage
          config={studio.config}
          viewport={studio.viewport}
          isCustomViewport={studio.isCustomViewport}
          onViewportChange={studio.setViewport}
        />
      </div>
      <Toast message={toast?.message ?? null} />
    </div>
  );
}
