export type LedMode = 'off' | 'solid' | 'blink' | 'pulse' | 'strobe';

export interface LedChannelConfig {
  ch: number;
  pin: string; // ESP32 pin label assigned for this ship model
  gpio: number | null; // Parsed numeric GPIO when pin matches D<num>
  role: string; // Common logical location across ships
  system: string;
  mode: LedMode;
  onMs: number;
  offMs: number;
  fadeMs: number;
  brightness: number; // 0 - 255
}

export interface LedCommandPayload {
  ch: number;
  mode: LedMode;
  onMs: number;
  offMs: number;
  fadeMs: number;
  brightness: number;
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
 * Available output-capable pins on the reference ESP32 board:
 * D2, D4, D5, D12, D13, D14, D15, D18, D19, D21, D22, D23, D25, D26, D27, D32, D33
 * Excluded: D34, D35, VP, VN (input-only), EN (reset/enable), RX0, TX0 (UART0/flash).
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
 * Common logical LED locations shared across multiple ship models.
 * Physical pin assignments are overridden on BLE connect from the ESP32 config characteristic.
 */
export const COMMON_LED_ZONES: ReadonlyArray<
  Pick<LedChannelConfig, 'ch' | 'pin' | 'gpio' | 'role' | 'system'>
> = [
  { ch: 0, pin: 'D2', gpio: 2, role: 'STBD NACELLE GRILLE', system: 'PROPULSION' },
  { ch: 1, pin: 'D4', gpio: 4, role: 'PORT NACELLE GRILLE', system: 'PROPULSION' },
  { ch: 2, pin: 'D5', gpio: 5, role: 'BUSSARD COLLECTORS', system: 'PROPULSION' },
  { ch: 3, pin: 'D12', gpio: 12, role: 'IMPULSE DEFLECTION CRYSTAL', system: 'SUBLIGHT' },
  { ch: 4, pin: 'D13', gpio: 13, role: 'DEFLECTOR (AMBER)', system: 'DEFLECTOR' },
  { ch: 5, pin: 'D14', gpio: 14, role: 'DEFLECTOR (BLUE)', system: 'DEFLECTOR' },
  { ch: 6, pin: 'D15', gpio: 15, role: 'PRIMARY HULL WINDOWS', system: 'HABITATION' },
  { ch: 7, pin: 'D18', gpio: 18, role: 'SECONDARY HULL & LOUNGE', system: 'HABITATION' },
  { ch: 8, pin: 'D19', gpio: 19, role: 'PORT / STBD NAV BEACONS', system: 'NAVIGATION' },
  { ch: 9, pin: 'D21', gpio: 21, role: 'ANTI-COLLISION STROBES', system: 'NAVIGATION' },
  { ch: 10, pin: 'D22', gpio: 22, role: 'TACTICAL ALERT BEACONS', system: 'TACTICAL' },
  { ch: 11, pin: 'D23', gpio: 23, role: 'PHOTON TORPEDO LAUNCHER', system: 'ORDNANCE' },
];

export function parsePinToGpio(pinLabel: string): number | null {
  const normalized = pinLabel.trim().toUpperCase();
  const known = USABLE_LED_PINS.find((p) => p.pin === normalized);
  if (known) return known.gpio;

  const match = /^D?(\d{1,2})$/.exec(normalized);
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

/**
 * Serialize a single channel configuration into a compact JSON command for BLE GATT write.
 */
export function encodeLedCommand(cfg: LedChannelConfig): string {
  const payload: LedCommandPayload = {
    ch: Math.max(0, Math.floor(cfg.ch)),
    mode: cfg.mode,
    onMs: Math.max(0, Math.floor(cfg.onMs)),
    offMs: Math.max(0, Math.floor(cfg.offMs)),
    fadeMs: Math.max(0, Math.floor(cfg.fadeMs)),
    brightness: Math.min(255, Math.max(0, Math.floor(cfg.brightness))),
  };
  return JSON.stringify(payload);
}
