export type LedMode = 'off' | 'solid' | 'blink' | 'pulse' | 'strobe';

export interface LedChannelConfig {
  ch: number;
  pin: string;
  gpio: number | null;
  role: string;
  system: string;
  mode: LedMode;
  onMs: number;
  offMs: number;
  fadeMs: number;
  brightness: number; // 0 - 255
  minBrightness?: number; // 0 - 255 (floor for pulse mode)
}

export interface LedCommandPayload {
  ch: number;
  mode: LedMode;
  onMs: number;
  offMs: number;
  fadeMs: number;
  brightness: number;
  minBrightness?: number;
}

export interface ShipConfigPayload {
  shipName?: string;
  registry?: string;
  eraTag?: string;
  pins?: Record<string, string>;
}

export interface ShipIdentity {
  shipName: string;
  registry: string;
  eraTag: string;
}

export const DEFAULT_SHIP_IDENTITY: ShipIdentity = {
  shipName: 'U.S.S. HONG KONG',
  registry: 'NCC-2795',
  eraTag: 'NCC-2795',
};

/**
 * Usable output pins on the ESP32 board (excluding input-only pins D34/D35/VP/VN).
 */
export const USABLE_LED_PINS: ReadonlyArray<{ pin: string; gpio: number }> = [
  { pin: 'D2', gpio: 2 },
  { pin: 'D4', gpio: 4 },
  { pin: 'D5', gpio: 5 },
  { pin: 'D12', gpio: 12 },
  { pin: 'D13', gpio: 13 },
  { pin: 'D14', gpio: 14 },
  { pin: 'D15', gpio: 15 },
  { pin: 'D18', gpio: 18 },
  { pin: 'D19', gpio: 19 },
  { pin: 'D21', gpio: 21 },
  { pin: 'D22', gpio: 22 },
  { pin: 'D23', gpio: 23 },
  { pin: 'D25', gpio: 25 },
  { pin: 'D26', gpio: 26 },
  { pin: 'D27', gpio: 27 },
  { pin: 'D32', gpio: 32 },
  { pin: 'D33', gpio: 33 },
];

/**
 * 13-channel lighting assignment for U.S.S. Hong Kong NCC-2795.
 * Physical pin assignments can still be overridden dynamically from ESP32 on BLE connect.
 */
export const COMMON_LED_ZONES: ReadonlyArray<
  Pick<LedChannelConfig, 'ch' | 'pin' | 'gpio' | 'role' | 'system'>
> = [
  { ch: 0, pin: 'D33', gpio: 33, role: 'SAUCER INNER WINDOWS', system: 'HABITATION' },
  { ch: 1, pin: 'D32', gpio: 32, role: 'SAUCER UPPER CENTER LIGHT', system: 'HULL' },
  { ch: 2, pin: 'D27', gpio: 27, role: 'DEFLECTORS', system: 'DEFLECTOR' },
  { ch: 3, pin: 'D26', gpio: 26, role: 'SAUCER P STROBE', system: 'NAVIGATION' },
  { ch: 4, pin: 'D25', gpio: 25, role: 'SAUCER SB STROBE', system: 'NAVIGATION' },
  { ch: 5, pin: 'D14', gpio: 14, role: 'IMPULSE SYSTEM', system: 'SUBLIGHT' },
  { ch: 6, pin: 'D13', gpio: 13, role: 'FORWARD & REAR STROBES', system: 'NAVIGATION' },
  { ch: 7, pin: 'D21', gpio: 21, role: 'WARP NACELLE P', system: 'PROPULSION' },
  { ch: 8, pin: 'D19', gpio: 19, role: 'WARP NACELLE UPPER FRONT', system: 'PROPULSION' },
  { ch: 9, pin: 'D18', gpio: 18, role: 'SHUTTLE BAY', system: 'AUXILIARY' },
  { ch: 10, pin: 'D15', gpio: 15, role: 'PHOTON TORPEDOES', system: 'ORDNANCE' },
  { ch: 11, pin: 'D4', gpio: 4, role: 'WARP NACELLE SB', system: 'PROPULSION' },
  { ch: 12, pin: 'D22', gpio: 22, role: 'ENGINE WINDOWS', system: 'ENGINEERING' },
];

export function parsePinToGpio(pinLabel: string): number | null {
  const normalized = pinLabel.trim().toUpperCase();
  const known = USABLE_LED_PINS.find((p) => p.pin === normalized);
  if (known) return known.gpio;

  const match = /^D?(\d{1,2})\$/.exec(normalized);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 0 && num <= 39 ? num : null;
}

export function parseShipConfigJson(rawJson: string): ShipConfigPayload | null {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as ShipConfigPayload;
  } catch {
    return null;
  }
}

export function encodeLedCommand(cfg: LedChannelConfig): string {
  const minBrightness = Math.min(255, Math.max(0, Math.floor(cfg.minBrightness ?? 0)));
  const payload: LedCommandPayload = {
    ch: Math.max(0, Math.floor(cfg.ch)),
    mode: cfg.mode,
    onMs: Math.max(0, Math.floor(cfg.onMs)),
    offMs: Math.max(0, Math.floor(cfg.offMs)),
    fadeMs: Math.max(0, Math.floor(cfg.fadeMs)),
    brightness: Math.min(255, Math.max(0, Math.floor(cfg.brightness))),
    ...(minBrightness > 0 ? { minBrightness } : {}),
  };
  return JSON.stringify(payload);
}
