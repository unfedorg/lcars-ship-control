import { shipStore } from '../store/shipStore';
import { parseShipConfigJson } from './protocol';

// UUIDs must match the ESP32 GATT server configuration
export const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const LED_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
export const CONFIG_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a9';
export const DEVICE_NAME_PREFIX = 'USS_';

class BleManager {
  private device: BluetoothDevice | null = null;
  private ledCharacteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  async connect(): Promise<void> {
    if (!navigator.bluetooth) {
      shipStore
        .getState()
        .setError('Web Bluetooth API is not supported or disabled in this browser.');
      return;
    }

    try {
      shipStore.getState().setConnection('connecting');

      const device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: DEVICE_NAME_PREFIX }],
        optionalServices: [SERVICE_UUID],
      });

      this.device = device;
      device.addEventListener('gattserverdisconnected', this.handleDisconnect);

      const server = await device.gatt?.connect();
      if (!server) {
        throw new Error('Failed to connect to GATT server.');
      }

      const service = await server.getPrimaryService(SERVICE_UUID);
      this.ledCharacteristic = await service.getCharacteristic(LED_CHAR_UUID);

      // Read ship metadata and pin assignments if exposed by the ESP32 firmware
      await this.loadShipConfig(service, device.name ?? null);

      shipStore.getState().setConnection('connected', device.name ?? 'U.S.S. HONG KONG');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bluetooth connection cancelled.';
      shipStore.getState().setConnection('disconnected');
      shipStore.getState().setError(message);
    }
  }

  private async loadShipConfig(
    service: BluetoothRemoteGATTService,
    bleDeviceName: string | null
  ): Promise<void> {
    try {
      const configChar = await service.getCharacteristic(CONFIG_CHAR_UUID);
      const dataView = await configChar.readValue();
      const decoder = new TextDecoder('utf-8');
      const rawJson = decoder.decode(dataView);
      const parsed = parseShipConfigJson(rawJson);

      if (parsed) {
        shipStore.getState().applyShipConfig(parsed, bleDeviceName);
        return;
      }
    } catch {
      // Fallback gracefully when firmware does not provide CONFIG_CHAR_UUID yet
    }

    shipStore.getState().applyShipConfig(
      {
        shipName: bleDeviceName ?? 'U.S.S. HONG KONG',
        registry: 'NCC-2795',
        eraTag: 'NCC-2795',
      },
      bleDeviceName
    );
  }

  disconnect(): void {
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
  }

  private handleDisconnect = (): void => {
    this.ledCharacteristic = null;
    shipStore.getState().setConnection('disconnected');
    shipStore.getState().setMainPowerOn(false);
    shipStore.getState().setAlertCondition('green');
  };

  /**
   * Queues GATT write operations to prevent "GATT operation already in progress" errors.
   */
  sendCommand(cmd: string): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      if (!this.ledCharacteristic) return;
      try {
        const encoder = new TextEncoder();
        await this.ledCharacteristic.writeValue(encoder.encode(cmd));
      } catch (err) {
        console.error('BLE Write Error:', err);
        shipStore.getState().setError('Failed to transmit command over BLE.');
      }
    });
    return this.writeQueue;
  }
}

export const bleManager = new BleManager();
