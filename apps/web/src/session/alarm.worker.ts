/// <reference lib="webworker" />
// Dedicated-worker timers are not subject to the background-tab timer throttling of the page, so the
// arrival alarm fires on time while the tab is hidden (spec §2, §8). The page still derives all state
// from timestamps; this only wakes it up.
let timer: ReturnType<typeof setTimeout> | undefined;

self.onmessage = ({ data }: MessageEvent<{ dueAt: number | null }>) => {
  clearTimeout(timer);
  if (data.dueAt === null) return;
  timer = setTimeout(() => self.postMessage('due'), Math.max(0, data.dueAt - Date.now()));
};
