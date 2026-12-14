import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_RIGS_PRESETS } from '../data/hardwareTiers';
import {
  decodeRigFromSearch,
  loadActiveRigId,
  loadGlitchMode,
  loadPlaylistIds,
  loadSavedRigs,
  saveActiveRigId,
  saveGlitchMode,
  savePlaylistIds,
  saveRigs,
} from '../lib/compatibility/rigStorage';
import type { BrowserHardwareHints } from '../lib/compatibility/browserDetect';
import type { GlitchMode, UserRigProfile } from '../types/catalog';

const CONFIGURED_KEY = 'spidyspec_configured_v2';

interface ToastMessage {
  id: number;
  tag: string;
  text: string;
}

interface RigContextValue {
  rigs: UserRigProfile[];
  activeRig: UserRigProfile;
  hasConfiguredDevice: boolean;
  markDeviceConfigured: () => void;
  clearConfiguredDevice: () => void;
  setActiveRigId: (id: string) => void;
  scan: BrowserHardwareHints | null;
  updateRig: (rig: UserRigProfile, scan?: BrowserHardwareHints) => void;
  addRig: (rig: UserRigProfile) => void;
  deleteRig: (id: string) => void;
  playlistIds: string[];
  togglePlaylistGame: (id: string, title?: string) => void;
  clearPlaylist: () => void;
  glitchMode: GlitchMode;
  setGlitchMode: (mode: GlitchMode) => void;
  toast: ToastMessage | null;
  triggerToast: (tag: string, text: string) => void;
  sharedIncomingRig: UserRigProfile | null;
  acceptSharedRig: () => void;
  dismissSharedRig: () => void;
}

const RigContext = createContext<RigContextValue | null>(null);

export function RigProvider({ children }: { children: React.ReactNode }) {
  const [lastScan, setLastScan] = useState<{ id: string; hints: BrowserHardwareHints } | null>(null);
  const [rigs, setRigs] = useState<UserRigProfile[]>(() => loadSavedRigs());
  const [activeRigId, setActiveRigIdState] = useState<string>(() => loadActiveRigId(loadSavedRigs()));
  const [hasConfiguredDevice, setHasConfiguredDevice] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CONFIGURED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [playlistIds, setPlaylistIds] = useState<string[]>(() => loadPlaylistIds());
  const [glitchMode, setGlitchModeState] = useState<GlitchMode>(() => loadGlitchMode());
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [sharedIncomingRig, setSharedIncomingRig] = useState<UserRigProfile | null>(() =>
    typeof window !== 'undefined' ? decodeRigFromSearch(window.location.search) : null
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-glitch-mode', glitchMode);
    saveGlitchMode(glitchMode);
  }, [glitchMode]);

  const markDeviceConfigured = useCallback(() => {
    setHasConfiguredDevice(true);
    try {
      localStorage.setItem(CONFIGURED_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const clearConfiguredDevice = useCallback(() => {
    const defaults = DEFAULT_RIGS_PRESETS.slice(0, 2);
    setLastScan(null);
    setHasConfiguredDevice(false);
    setRigs(defaults);
    setActiveRigIdState(defaults[0].id);
    saveRigs(defaults);
    saveActiveRigId(defaults[0].id);
    try {
      localStorage.removeItem(CONFIGURED_KEY);
    } catch {
      // ignore
    }
  }, []);

  const triggerToast = useCallback((tag: string, text: string) => {
    const id = Date.now();
    setToast({ id, tag, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2600);
  }, []);

  const activeRig = useMemo(
    () => rigs.find((r) => r.id === activeRigId) ?? rigs[0] ?? DEFAULT_RIGS_PRESETS[0],
    [rigs, activeRigId]
  );

  const setActiveRigId = useCallback(
    (id: string) => {
      setActiveRigIdState(id);
      saveActiveRigId(id);
      markDeviceConfigured();
    },
    [markDeviceConfigured]
  );

  const updateRig = useCallback(
    (updated: UserRigProfile, scan?: BrowserHardwareHints) => {
      setLastScan(scan ? { id: updated.id, hints: scan } : null);
      setRigs((prev) => {
        const next = prev.map((r) => (r.id === updated.id ? updated : r));
        saveRigs(next);
        return next;
      });
      // A partial browser scan must not turn a sample profile into the user's PC.
      if (!scan || (scan.cpuConfidence === 'exact' && scan.gpuConfidence === 'exact' &&
          scan.deviceMemoryHintGB && !scan.ramIsCapped && scan.freeStorageGB !== null)) {
        markDeviceConfigured();
      }
    },
    [markDeviceConfigured]
  );

  const addRig = useCallback(
    (newRig: UserRigProfile) => {
      setRigs((prev) => {
        const next = [...prev, newRig];
        saveRigs(next);
        return next;
      });
      setActiveRigIdState(newRig.id);
      saveActiveRigId(newRig.id);
      markDeviceConfigured();
    },
    [markDeviceConfigured]
  );

  const deleteRig = useCallback(
    (id: string) => {
      setRigs((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((r) => r.id !== id);
        saveRigs(next);
        if (activeRigId === id && next[0]) {
          setActiveRigIdState(next[0].id);
          saveActiveRigId(next[0].id);
        }
        return next;
      });
    },
    [activeRigId]
  );

  const togglePlaylistGame = useCallback(
    (id: string, title?: string) => {
      setPlaylistIds((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
        savePlaylistIds(next);
        triggerToast(
          exists ? 'REMOVED' : 'QUEUED',
          exists
            ? `Removed ${title ?? 'game'} from storage queue`
            : `Added ${title ?? 'game'} to storage queue`
        );
        return next;
      });
    },
    [triggerToast]
  );

  const clearPlaylist = useCallback(() => {
    setPlaylistIds([]);
    savePlaylistIds([]);
  }, []);

  const setGlitchMode = useCallback((mode: GlitchMode) => {
    setGlitchModeState(mode);
  }, []);

  const acceptSharedRig = useCallback(() => {
    if (!sharedIncomingRig) return;
    setRigs((prev) => {
      const exists = prev.some((r) => r.id === sharedIncomingRig.id);
      const next = exists ? prev : [sharedIncomingRig, ...prev];
      saveRigs(next);
      return next;
    });
    setActiveRigIdState(sharedIncomingRig.id);
    saveActiveRigId(sharedIncomingRig.id);
    markDeviceConfigured();
    triggerToast('RIG LOADED', `Loaded shared profile: ${sharedIncomingRig.name}`);
    setSharedIncomingRig(null);
    if (window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [sharedIncomingRig, triggerToast, markDeviceConfigured]);

  const dismissSharedRig = useCallback(() => {
    setSharedIncomingRig(null);
    if (window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const value = useMemo<RigContextValue>(
    () => ({
      scan: lastScan?.id === activeRig.id ? lastScan.hints : null,
      rigs,
      activeRig,
      hasConfiguredDevice,
      markDeviceConfigured,
      clearConfiguredDevice,
      setActiveRigId,
      updateRig,
      addRig,
      deleteRig,
      playlistIds,
      togglePlaylistGame,
      clearPlaylist,
      glitchMode,
      setGlitchMode,
      toast,
      triggerToast,
      sharedIncomingRig,
      acceptSharedRig,
      dismissSharedRig,
    }),
    [
      lastScan,
      rigs,
      activeRig,
      hasConfiguredDevice,
      markDeviceConfigured,
      clearConfiguredDevice,
      setActiveRigId,
      updateRig,
      addRig,
      deleteRig,
      playlistIds,
      togglePlaylistGame,
      clearPlaylist,
      glitchMode,
      setGlitchMode,
      toast,
      triggerToast,
      sharedIncomingRig,
      acceptSharedRig,
      dismissSharedRig,
    ]
  );

  return <RigContext.Provider value={value}>{children}</RigContext.Provider>;
}

export function useRig(): RigContextValue {
  const ctx = useContext(RigContext);
  if (!ctx) throw new Error('useRig must be used inside RigProvider');
  return ctx;
}
