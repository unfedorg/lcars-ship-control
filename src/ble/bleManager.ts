import { shipStore } from '../store/shipStore';
import { parseShipConfigJson } from './protocol';

// Entry point service UUID required by Web Bluetooth API
export const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const DEVICE_NAME_PREFIX = 'USS_';

class BleManager {
  private device: BluetoothDevice | null = null;
  private commandCharacteristic: BluetoothRemoteGATTCharacteristic | null = null;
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

      // Discover characteristics dynamically instead of hardcoding every UUID
      const characteristics = await service.getCharacteristics();
      const writableChar = characteristics.find(
        (c) => c.properties.write || c.properties.writeWithoutResponse
      );
      const readableChar = characteristics.find((c) => c.properties.read);

      if (!writableChar) {
        throw new Error('No writable LED control characteristic found on device.');
      }

      this.commandCharacteristic = writableChar;

      if (readableChar) {
        await this.loadShipConfigFromCharacteristic(readableChar, device.name ?? null);
      } else {
        shipStore.getState().applyShipConfig(
          {
            shipName: device.name ?? 'U.S.S. HONG KONG',
            registry: 'NCC-2795',
            eraTag: 'NCC-2795',
          },
          device.name ?? null
        );
      }

      shipStore.getState().setConnection('connected', device.name ?? 'U.S.S. HONG KONG');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bluetooth connection cancelled.';
      shipStore.getState().setConnection('disconnected');
      shipStore.getState().setError(message);
    }
  }

  private async loadShipConfigFromCharacteristic(
    configChar: BluetoothRemoteGATTCharacteristic,
    bleDeviceName: string | null
  ): Promise<void> {
    try {
      const dataView = await configChar.readValue();
      const decoder = new TextDecoder('utf-8');
      const rawJson = decoder.decode(dataView);
      const parsed = parseShipConfigJson(rawJson);

      if (parsed) {
        shipStore.getState().applyShipConfig(parsed, bleDeviceName);
        return;
      }
    } catch {
      // Fallback to default ship identity if reading/parsing fails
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
    this.commandCharacteristic = null;
    shipStore.getState().setConnection('disconnected');
    shipStore.getState().setMainPowerOn(false);
    shipStore.getState().setAlertCondition('green');
  };

  sendCommand(cmd: string): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      if (!this.commandCharacteristic) return;
      try {
        const encoder = new TextEncoder();
        await this.commandCharacteristic.writeValue(encoder.encode(cmd));
      } catch (err) {
        console.error('BLE Write Error:', err);
        shipStore.getState().setError('Failed to transmit command over BLE.');
      }
    });
    return this.writeQueue;
  }
}

export const bleManager = new BleManager();
