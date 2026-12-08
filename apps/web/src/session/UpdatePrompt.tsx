import { useRegisterSW } from 'virtual:pwa-register/react';
import { useT } from '../i18n';

/**
 * "New version ready" banner. The app never reloads on its own: `hidden` is set while flying,
 * so the update waits for the terminal, an arrival or a layover.
 */
export function UpdatePrompt({ hidden }: { hidden: boolean }) {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const d = useT().update;
  if (!needRefresh || hidden) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 mx-auto flex w-fit items-center gap-3 rounded bg-[#0b1220] px-4 py-2 text-sm shadow-lg ring-1 ring-[var(--sf-amber)]"
    >
      {d.ready}
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="rounded bg-[var(--sf-amber)] px-3 py-1 font-medium text-black"
      >
        {d.reload}
      </button>
    </div>
  );
}
