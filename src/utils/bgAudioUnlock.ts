const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let unlocked = false;
let primingInFlight = false;
let initialized = false;
let sharedAudioEl: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();

function notifyUnlocked() {
  if (unlocked) return;
  unlocked = true;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getSharedBgAudioElement(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedAudioEl) {
    const el = document.createElement('audio');
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.className = 'sr-only';
    el.style.position = 'fixed';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    sharedAudioEl = el;
  }
  return sharedAudioEl;
}

export function isBgAudioDocumentUnlocked(): boolean {
  return unlocked;
}

export function subscribeBgAudioUnlock(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function unlockBgAudioFromGesture(): void {
  if (unlocked || primingInFlight || typeof window === 'undefined') return;
  const el = getSharedBgAudioElement();
  if (!el) return;

  const previousSrc = el.getAttribute('src') || '';
  const hasRealPreloadedSrc = Boolean(
    previousSrc && !previousSrc.startsWith('data:audio/wav'),
  );

  // If the audio element already has an active playback stream (paused/playing), play/pause isn't safe to overwrite;
  // only prime when it's idle or using the silent primer.
  if (hasRealPreloadedSrc && !el.paused) {
    notifyUnlocked();
    return;
  }

  primingInFlight = true;
  try {
    el.src = SILENT_WAV_URI;
    el.muted = false;
    el.volume = 0.01;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        primingInFlight = false;
        el.pause();
        if (hasRealPreloadedSrc) {
          el.src = previousSrc;
          el.preload = 'auto';
          el.load();
        } else {
          el.removeAttribute('src');
        }
        notifyUnlocked();
      }).catch(() => {
        primingInFlight = false;
        if (hasRealPreloadedSrc) {
          el.src = previousSrc;
          el.preload = 'auto';
          el.load();
        }
      });
    } else {
      primingInFlight = false;
      if (hasRealPreloadedSrc) {
        el.src = previousSrc;
        el.preload = 'auto';
        el.load();
      }
      notifyUnlocked();
    }
  } catch {
    primingInFlight = false;
  }
}

export function initGlobalBgAudioUnlock(): () => void {
  if (typeof window === 'undefined' || initialized) {
    return () => {};
  }
  initialized = true;
  const onGesture = () => {
    if (unlocked) return;
    unlockBgAudioFromGesture();
  };
  // Chrome Android grants HTMLMediaElement user-activation on click/touchend/keydown (not pointerdown)
  window.addEventListener('click', onGesture, { capture: true, passive: true });
  window.addEventListener('touchend', onGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onGesture, { capture: true, passive: true });
  return () => {
    initialized = false;
    window.removeEventListener('click', onGesture, { capture: true });
    window.removeEventListener('touchend', onGesture, { capture: true });
    window.removeEventListener('keydown', onGesture, { capture: true });
  };
}
