import { createStore } from 'zustand/vanilla';
import { bleManager } from '../ble/bleManager';
import {
  COMMON_LED_ZONES,
  DEFAULT_SHIP_IDENTITY,
  encodeLedCommand,
  parsePinToGpio,
  type LedChannelConfig,
  type ShipConfigPayload,
  type ShipIdentity,
} from '../ble/protocol';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'simulated';
export type AlertCondition = 'green' | 'yellow' | 'red';

export interface ShipState {
  status: ConnectionStatus;
  deviceName: string | null;
  ship: ShipIdentity;
  mainPowerOn: boolean;
  isPoweringUp: boolean;
  warpFactor: number; // 0 = Impulse, 0.5..8.0 = Warp speed
  alertCondition: AlertCondition;
  navStrobesOn: boolean;
  cabinWindowsOn: boolean;
  torpedoArmed: boolean;
  errorMessage: string | null;
  channels: Record<number, LedChannelConfig>;

  setConnection: (status: ConnectionStatus, deviceName?: string | null) => void;
  applyShipConfig: (config: ShipConfigPayload, bleDeviceName?: string | null) => void;
  setMainPowerOn: (on: boolean) => void;
  setAlertCondition: (condition: AlertCondition) => Promise<void>;
  setError: (msg: string | null) => void;
  powerUpSequence: () => Promise<void>;
  powerDownSequence: () => Promise<void>;
  setWarpFactor: (factor: number) => Promise<void>;
  toggleNavStrobes: () => Promise<void>;
  toggleCabinWindows: () => Promise<void>;
  toggleTorpedoArm: () => Promise<void>;
  fireTorpedo: () => Promise<void>;
}

interface NacelleTimingProfile {
  onMs: number;
  offMs: number;
  fadeMs: number;
  brightness: number;
  minBrightness: number;
}

export function computeWarpProfile(factor: number): NacelleTimingProfile {
  const clamped = Math.min(8, Math.max(0, factor));
  if (clamped <= 0) {
    return { onMs: 0, offMs: 0, fadeMs: 0, brightness: 115, minBrightness: 0 };
  }

  const t = clamped / 8;
  const onMs = Math.round(340 - t * 285);
  const offMs = Math.round(920 - t * 835);
  const fadeMs = Math.round(360 - t * 315);
  const brightness = Math.round(165 + t * 90);
  const minBrightness = Math.round(65 + t * 50);

  return { onMs, offMs, fadeMs, brightness, minBrightness };
}

function buildInitialChannels(
  pinOverrides?: Record<string, string>
): Record<number, LedChannelConfig> {
  const map: Record<number, LedChannelConfig> = {};
  for (const def of COMMON_LED_ZONES) {
    const rawPin = pinOverrides?.[String(def.ch)] ?? pinOverrides?.[def.role] ?? def.pin;
    const pinLabel = rawPin.trim().toUpperCase() || def.pin;
    const gpio = parsePinToGpio(pinLabel);

    map[def.ch] = {
      ch: def.ch,
      pin: pinLabel,
      gpio,
      role: def.role,
      system: def.system,
      mode: 'off',
      onMs: 0,
      offMs: 0,
      fadeMs: 0,
      brightness: 0,
      minBrightness: 0,
    };
  }
  return map;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const shipStore = createStore<ShipState>((set, get) => {
  let torpedoFireSeq = 0;

  const applyChannelPatches = async (
    patches: Array<Partial<LedChannelConfig> & { ch: number }>
  ): Promise<void> => {
    const current = get().channels;
    const updated: Record<number, LedChannelConfig> = { ...current };
    const changedList: LedChannelConfig[] = [];

    for (const patch of patches) {
      const base = updated[patch.ch];
      if (!base) continue;
      const merged: LedChannelConfig = {
        ch: base.ch,
        pin: patch.pin ?? base.pin,
        gpio: patch.gpio !== undefined ? patch.gpio : base.gpio,
        role: patch.role ?? base.role,
        system: patch.system ?? base.system,
        mode: patch.mode ?? base.mode,
        onMs: patch.onMs ?? base.onMs,
        offMs: patch.offMs ?? base.offMs,
        fadeMs: patch.fadeMs ?? base.fadeMs,
        brightness: patch.brightness ?? base.brightness,
        minBrightness:
          patch.minBrightness !== undefined
            ? patch.minBrightness
            : patch.mode !== undefined && patch.mode !== 'pulse'
              ? 0
              : (base.minBrightness ?? 0),
      };
      updated[patch.ch] = merged;
      changedList.push(merged);
    }

    set({ channels: updated });

    if (get().status === 'connected') {
      for (const cfg of changedList) {
        await bleManager.sendCommand(encodeLedCommand(cfg));
      }
    }
  };

  return {
    status: 'disconnected',
    deviceName: null,
    ship: { ...DEFAULT_SHIP_IDENTITY },
    mainPowerOn: false,
    isPoweringUp: false,
    warpFactor: 0,
    alertCondition: 'green',
    navStrobesOn: false,
    cabinWindowsOn: false,
    torpedoArmed: false,
    errorMessage: null,
    channels: buildInitialChannels(),

    setConnection: (status, deviceName = null) => {
      if (status === 'disconnected') {
        torpedoFireSeq += 1;
        set({
          status: 'disconnected',
          deviceName: null,
          ship: { ...DEFAULT_SHIP_IDENTITY },
          mainPowerOn: false,
          isPoweringUp: false,
          warpFactor: 0,
          alertCondition: 'green',
          navStrobesOn: false,
          cabinWindowsOn: false,
          torpedoArmed: false,
          errorMessage: null,
          channels: buildInitialChannels(),
        });
      } else if (status === 'simulated') {
        set({
          status: 'simulated',
          deviceName: deviceName ?? 'SIM-NCC-2795',
          ship: { ...DEFAULT_SHIP_IDENTITY },
          errorMessage: null,
          channels: buildInitialChannels(),
        });
      } else {
        set({
          status,
          deviceName,
          errorMessage: null,
        });
      }
    },

    applyShipConfig: (config, bleDeviceName = null) => {
      const shipName = (
        config.shipName ||
        bleDeviceName ||
        DEFAULT_SHIP_IDENTITY.shipName
      ).trim();
      const registry = (config.registry || DEFAULT_SHIP_IDENTITY.registry).trim();
      const eraTag = (config.eraTag || registry || DEFAULT_SHIP_IDENTITY.eraTag).trim();

      set({
        ship: { shipName, registry, eraTag },
        channels: buildInitialChannels(config.pins),
      });
    },

    setMainPowerOn: (mainPowerOn) => set({ mainPowerOn }),

    setError: (errorMessage) => set({ errorMessage }),

    powerUpSequence: async () => {
      if (get().isPoweringUp || get().mainPowerOn) return;
      set({ isPoweringUp: true, errorMessage: null });

      // Stage 1: Saucer inner windows (ch 0 / D33) & engine windows (ch 12 / D22)
      set({ cabinWindowsOn: true });
      await applyChannelPatches([
        { ch: 0, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 205 },
        { ch: 12, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 190 },
      ]);
      await wait(450);

      // Stage 2: Saucer upper center light (ch 1), shuttle bay (ch 9), deflectors (ch 2) & strobes (ch 3, 4, 6)
      set({ navStrobesOn: true });
      await applyChannelPatches([
        { ch: 1, mode: 'strobe', onMs: 55, offMs: 1445, fadeMs: 0, brightness: 255 },
        { ch: 9, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 185 },
        { ch: 2, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 180 },
        { ch: 3, mode: 'strobe', onMs: 55, offMs: 1445, fadeMs: 0, brightness: 255 },
        { ch: 4, mode: 'strobe', onMs: 55, offMs: 1445, fadeMs: 0, brightness: 255 },
        { ch: 6, mode: 'strobe', onMs: 70, offMs: 2000, fadeMs: 70, brightness: 255 },
      ]);
      await wait(450);

      // Stage 3: Impulse system (ch 5) & warp nacelles standby (ch 7, 11) + upper front (ch 8)
      set({
        mainPowerOn: true,
        isPoweringUp: false,
        warpFactor: 0,
        alertCondition: 'green',
      });
      await applyChannelPatches([
        { ch: 5, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 225 },
        { ch: 7, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 115 },
        { ch: 11, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 115 },
        { ch: 8, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 125 },
        { ch: 10, mode: 'off', onMs: 0, offMs: 0, fadeMs: 0, brightness: 0 },
      ]);
    },

    powerDownSequence: async () => {
      torpedoFireSeq += 1;
      const currentPins: Record<string, string> = {};
      for (const cfg of Object.values(get().channels)) {
        currentPins[String(cfg.ch)] = cfg.pin;
      }
      const resetChannels = buildInitialChannels(currentPins);

      set({
        mainPowerOn: false,
        isPoweringUp: false,
        warpFactor: 0,
        alertCondition: 'green',
        navStrobesOn: false,
        cabinWindowsOn: false,
        torpedoArmed: false,
        channels: resetChannels,
      });

      if (get().status === 'connected') {
        for (const cfg of Object.values(resetChannels)) {
          await bleManager.sendCommand(encodeLedCommand(cfg));
        }
      }
    },

    setWarpFactor: async (factor) => {
      if (!get().mainPowerOn) return;
      const clamped = Math.min(8, Math.max(0, Math.round(factor * 10) / 10));
      const profile = computeWarpProfile(clamped);
      const isWarp = clamped > 0;
      const alertMode =
        get().alertCondition === 'red'
          ? 'pulse'
          : get().alertCondition === 'yellow'
            ? 'blink'
            : 'solid';

      set({ warpFactor: clamped });

      await applyChannelPatches([
        {
          ch: 7,
          mode: isWarp ? 'pulse' : 'solid',
          onMs: profile.onMs,
          offMs: profile.offMs,
          fadeMs: profile.fadeMs,
          brightness: profile.brightness,
          minBrightness: profile.minBrightness,
        },
        {
          ch: 11,
          mode: isWarp ? 'pulse' : 'solid',
          onMs: profile.onMs,
          offMs: profile.offMs,
          fadeMs: profile.fadeMs,
          brightness: profile.brightness,
          minBrightness: profile.minBrightness,
        },
        {
          ch: 8,
          mode: 'solid',
          onMs: 0,
          offMs: 0,
          fadeMs: 0,
          brightness: isWarp ? Math.min(255, profile.brightness + 10) : 125,
          minBrightness: 0,
        },
        {
          ch: 2,
          mode: 'solid',
          onMs: 0,
          offMs: 0,
          fadeMs: 0,
          brightness: isWarp ? Math.min(255, Math.round(170 + clamped * 10)) : 180,
        },
        {
          ch: 5,
          mode: 'solid',
          onMs: 0,
          offMs: 0,
          fadeMs: 0,
          brightness: isWarp ? 70 : 225,
        },
        {
          ch: 12,
          mode: 'solid',
          onMs: 0,
          offMs: 0,
          fadeMs: 0,
          brightness: get().cabinWindowsOn ? (isWarp ? 240 : 190) : 0,
        },
        {
          ch: 9,
          mode: alertMode,
          onMs: alertMode === 'blink' ? 400 : alertMode === 'pulse' ? 160 : 0,
          offMs: alertMode === 'blink' ? 400 : alertMode === 'pulse' ? 180 : 0,
          fadeMs: alertMode === 'pulse' ? 120 : 0,
          brightness: alertMode === 'solid' ? 185 : 230,
        },
      ]);
    },

    setAlertCondition: async (condition) => {
      if (!get().mainPowerOn) return;
      set({ alertCondition: condition });

      if (condition === 'green') {
        await applyChannelPatches([
          { ch: 9, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 185 },
          { ch: 1, mode: 'strobe', onMs: 55, offMs: 1445, fadeMs: 0, brightness: 255 },
        ]);
      } else if (condition === 'yellow') {
        await applyChannelPatches([
          { ch: 9, mode: 'blink', onMs: 400, offMs: 400, fadeMs: 0, brightness: 220 },
          { ch: 1, mode: 'strobe', onMs: 55, offMs: 1445, fadeMs: 0, brightness: 255 },
        ]);
      } else {
        await applyChannelPatches([
          { ch: 9, mode: 'blink', onMs: 180, offMs: 180, fadeMs: 0, brightness: 255 },
          { ch: 1, mode: 'pulse', onMs: 140, offMs: 160, fadeMs: 110, brightness: 255 },
        ]);
      }
    },

    toggleNavStrobes: async () => {
      if (!get().mainPowerOn) return;
      const next = !get().navStrobesOn;
      set({ navStrobesOn: next });

      await applyChannelPatches([
        {
          ch: 3,
          mode: next ? 'strobe' : 'off',
          onMs: next ? 55 : 0,
          offMs: next ? 1445 : 0,
          fadeMs: 0,
          brightness: next ? 255 : 0,
        },
        {
          ch: 4,
          mode: next ? 'strobe' : 'off',
          onMs: next ? 55 : 0,
          offMs: next ? 1445 : 0,
          fadeMs: 0,
          brightness: next ? 255 : 0,
        },
        {
          ch: 6,
          mode: next ? 'strobe' : 'off',
          onMs: next ? 70 : 0,
          offMs: next ? 2000 : 0,
          fadeMs: next ? 70 : 0,
          brightness: next ? 255 : 0,
        },
      ]);
    },

    toggleCabinWindows: async () => {
      if (!get().mainPowerOn) return;
      const next = !get().cabinWindowsOn;
      const isWarp = get().warpFactor > 0;
      set({ cabinWindowsOn: next });

      await applyChannelPatches([
        {
          ch: 0,
          mode: next ? 'solid' : 'off',
          onMs: 0,
          offMs: 0,
          fadeMs: 0,
          brightness: next ? 205 : 0,
        },
        {
          ch: 12,
          mode: next ? 'solid' : 'off',
          onMs: 0,
          offMs: 0,
          fadeMs: 0,
          brightness: next ? (isWarp ? 240 : 190) : 0,
        },
      ]);
    },

    toggleTorpedoArm: async () => {
      if (!get().mainPowerOn) return;
      const next = !get().torpedoArmed;
      set({ torpedoArmed: next });

      if (!next && get().channels[10]?.mode !== 'off') {
        torpedoFireSeq += 1;
        await applyChannelPatches([
          { ch: 10, mode: 'off', onMs: 0, offMs: 0, fadeMs: 0, brightness: 0 },
        ]);
      }
    },

    fireTorpedo: async () => {
      if (!get().mainPowerOn || !get().torpedoArmed) return;

      const seq = ++torpedoFireSeq;
      await applyChannelPatches([
        { ch: 10, mode: 'solid', onMs: 0, offMs: 0, fadeMs: 0, brightness: 255 },
      ]);
      await wait(160);
      if (seq !== torpedoFireSeq) return;

      await applyChannelPatches([
        { ch: 10, mode: 'off', onMs: 0, offMs: 0, fadeMs: 0, brightness: 0 },
      ]);
    },
  };
});
