import { useEffect, useState } from 'react';
import { tLabel } from '../i18n';

/**
 * Which loading animation the app shows while data is being fetched.
 * Stored per-PC in localStorage and synced across open windows via a
 * BroadcastChannel, the same way the other Settings preferences are.
 */

export const LOADING_ANIMATIONS = [
  { id: 'spinner', name: 'Ring',  description: tLabel('A smooth spinning ring') },
  { id: 'dots',    name: 'Dots',  description: tLabel('Three softly bouncing dots') },
  { id: 'bar',     name: 'Bar',   description: tLabel('A thin gliding line') },
] as const;

export type LoadingAnimationId = typeof LOADING_ANIMATIONS[number]['id'];

export const LOADING_ANIMATION_KEY = 'lms-loading-animation';
export const LOADING_ANIMATION_CHANNEL = 'lms_loading_animation';
export const DEFAULT_LOADING_ANIMATION: LoadingAnimationId = 'spinner';

const isValid = (v: unknown): v is LoadingAnimationId =>
  LOADING_ANIMATIONS.some(a => a.id === v);

export const readLoadingAnimation = (): LoadingAnimationId => {
  try {
    const v = localStorage.getItem(LOADING_ANIMATION_KEY);
    return isValid(v) ? v : DEFAULT_LOADING_ANIMATION;
  } catch { return DEFAULT_LOADING_ANIMATION; }
};

const listeners = new Set<(id: LoadingAnimationId) => void>();

export const saveLoadingAnimation = (id: LoadingAnimationId) => {
  try { localStorage.setItem(LOADING_ANIMATION_KEY, id); } catch { /* storage unavailable */ }
  listeners.forEach(fn => fn(id));
  try {
    const bc = new BroadcastChannel(LOADING_ANIMATION_CHANNEL);
    bc.postMessage({ id });
    bc.close();
  } catch { /* BroadcastChannel unavailable */ }
};

/** Current choice, kept live across Settings changes in this and other windows. */
export const useLoadingAnimation = (): LoadingAnimationId => {
  const [id, setId] = useState<LoadingAnimationId>(readLoadingAnimation);

  useEffect(() => {
    listeners.add(setId);
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(LOADING_ANIMATION_CHANNEL);
      bc.onmessage = (e) => { if (isValid(e.data?.id)) setId(e.data.id); };
    } catch { /* BroadcastChannel unavailable */ }
    return () => { listeners.delete(setId); bc?.close(); };
  }, []);

  return id;
};
