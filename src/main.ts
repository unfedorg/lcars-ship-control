import '@no42-org/lcars-47';
import '@no42-org/lcars-47/css';
import { setLcarsTheme } from '@no42-org/lcars-47';
import './style.css';
import { shipStore, type ShipState } from './store/shipStore';
import { bleManager } from './ble/bleManager';
import { playPhotonTorpedoSound, playUiPreset } from './audio/shipAudio';

interface ChannelTableRow {
  pin: string;
  system: string;
  role: string;
  mode: string;
  timing: string;
  brightness: number;
}

interface LcarsTableElement extends HTMLElement {
  columns: Array<{
    key: keyof ChannelTableRow;
    label: string;
    sortable?: boolean;
    align?: 'start' | 'center' | 'end';
    mono?: boolean;
  }>;
  rows: ChannelTableRow[];
}

const mainFrame = document.querySelector<HTMLElement>('#main-frame')!;
const elbowTop = document.querySelector<HTMLElement>('#elbow-top')!;
const elbowBottom = document.querySelector<HTMLElement>('#elbow-bottom')!;
const topBarText = document.querySelector<HTMLElement>('#top-bar-text')!;

const linkPill = document.querySelector<HTMLElement>('#link-pill')!;
const reactorPill = document.querySelector<HTMLElement>('#reactor-pill')!;
const alertPill = document.querySelector<HTMLElement>('#alert-pill')!;
const footerStatus = document.querySelector<HTMLElement>('#footer-status')!;
const errorText = document.querySelector<HTMLElement>('#error-text')!;

const btnConnect = document.querySelector<HTMLElement>('#btn-connect')!;
const btnDisconnect = document.querySelector<HTMLElement>('#btn-disconnect')!;
const btnSim = document.querySelector<HTMLElement>('#btn-sim')!;
const btnPowerOn = document.querySelector<HTMLElement>('#btn-power-on')!;
const btnPowerOff = document.querySelector<HTMLElement>('#btn-power-off')!;

const btnCondGreen = document.querySelector<HTMLElement>('#btn-cond-green')!;
const btnCondYellow = document.querySelector<HTMLElement>('#btn-cond-yellow')!;
const btnCondRed = document.querySelector<HTMLElement>('#btn-cond-red')!;

const readoutWarp = document.querySelector<HTMLElement>('#readout-warp')!;
const readoutPulse = document.querySelector<HTMLElement>('#readout-pulse')!;
const readoutTemp = document.querySelector<HTMLElement>('#readout-temp')!;
const gaugeEps = document.querySelector<HTMLElement>('#gauge-eps')!;
const gaugeField = document.querySelector<HTMLElement>('#gauge-field')!;

const warpSlider = document.querySelector<HTMLInputElement>('#warp-slider')!;
const btnImpulse = document.querySelector<HTMLElement>('#btn-impulse')!;
const throttleReadout = document.querySelector<HTMLElement>('#throttle-readout')!;

const btnWindows = document.querySelector<HTMLElement>('#btn-windows')!;
const btnStrobes = document.querySelector<HTMLElement>('#btn-strobes')!;
const btnTorpArm = document.querySelector<HTMLElement>('#btn-torp-arm')!;
const btnTorpFire = document.querySelector<HTMLElement>('#btn-torp-fire')!;

const channelTable = document.querySelector<LcarsTableElement>('#channel-table')!;

channelTable.columns = [
  { key: 'pin', label: 'CH (PIN)', sortable: true, mono: true },
  { key: 'system', label: 'SYSTEM', sortable: true },
  { key: 'role', label: 'EMITTER / ZONE', sortable: true },
  { key: 'mode', label: 'MODE', sortable: true, mono: true },
  { key: 'timing', label: 'ON / OFF / FADE (MS)', mono: true },
  { key: 'brightness', label: 'LEVEL', sortable: true, align: 'end', mono: true },
];

// Sidebar connection and main power events
btnConnect.addEventListener('click', () => bleManager.connect());

btnDisconnect.addEventListener('click', async () => {
  if (shipStore.getState().status === 'simulated') {
    shipStore.getState().setConnection('disconnected');
  } else {
    await shipStore.getState().powerDownSequence();
    bleManager.disconnect();
  }
});

btnSim.addEventListener('click', () => {
  shipStore.getState().setConnection('simulated', 'SIM-NCC-2795');
});

btnPowerOn.addEventListener('click', () => {
  shipStore.getState().powerUpSequence();
});

btnPowerOff.addEventListener('click', () => {
  shipStore.getState().powerDownSequence();
});

// Alert condition events
btnCondGreen.addEventListener('click', () => shipStore.getState().setAlertCondition('green'));
btnCondYellow.addEventListener('click', () => shipStore.getState().setAlertCondition('yellow'));
btnCondRed.addEventListener('click', () => shipStore.getState().setAlertCondition('red'));

// Continuous warp throttle slider & impulse reset
warpSlider.addEventListener('input', () => {
  const val = Number(warpSlider.value);
  void shipStore.getState().setWarpFactor(val);
});

warpSlider.addEventListener('change', () => {
  playUiPreset('chirp');
});

btnImpulse.addEventListener('click', () => {
  warpSlider.value = '0';
  void shipStore.getState().setWarpFactor(0);
});

// Auxiliary lighting & ordnance events
btnWindows.addEventListener('click', () => shipStore.getState().toggleCabinWindows());
btnStrobes.addEventListener('click', () => shipStore.getState().toggleNavStrobes());
btnTorpArm.addEventListener('click', () => shipStore.getState().toggleTorpedoArm());

btnTorpFire.addEventListener('click', () => {
  if (!shipStore.getState().mainPowerOn || !shipStore.getState().torpedoArmed) return;
  playPhotonTorpedoSound();
  void shipStore.getState().fireTorpedo();
});

function syncUi(state: ShipState): void {
  const isLinked = state.status === 'connected' || state.status === 'simulated';
  const isConnecting = state.status === 'connecting';
  const controlsEnabled = isLinked && state.mainPowerOn && !state.isPoweringUp;
  const { shipName, registry, eraTag } = state.ship;

  // Vessel identity display
  document.title = `${shipName} ${registry} // EPS Control`;
  topBarText.textContent = `${shipName} // ${registry} // EPS ILLUMINATION CONTROL`;
  elbowTop.setAttribute('label', eraTag);
  elbowBottom.setAttribute('label', registry);

  // Link status pill
  if (isLinked) {
    linkPill.setAttribute('status', 'nominal');
    linkPill.setAttribute('label', `ONLINE // ${state.deviceName ?? registry}`);
  } else if (isConnecting) {
    linkPill.setAttribute('status', 'standby');
    linkPill.setAttribute('label', 'LINKING...');
  } else {
    linkPill.setAttribute('status', 'offline');
    linkPill.setAttribute('label', 'LINK OFFLINE');
  }

  // Main power pill
  if (state.isPoweringUp) {
    reactorPill.setAttribute('status', 'warning');
    reactorPill.setAttribute('label', 'POWERING UP...');
  } else if (state.mainPowerOn) {
    reactorPill.setAttribute('status', 'nominal');
    reactorPill.setAttribute('label', 'MAIN POWER ON');
  } else {
    reactorPill.setAttribute('status', 'offline');
    reactorPill.setAttribute('label', 'MAIN POWER OFF');
  }

  // Alert condition & global theme
  if (state.alertCondition === 'red') {
    alertPill.setAttribute('status', 'alert');
    alertPill.setAttribute('label', 'RED ALERT // BATTLE STATIONS');
    alertPill.toggleAttribute('blink', true);
    mainFrame.setAttribute('theme', 'contrast');
    setLcarsTheme('contrast');
  } else if (state.alertCondition === 'yellow') {
    alertPill.setAttribute('status', 'warning');
    alertPill.setAttribute('label', 'YELLOW ALERT');
    alertPill.toggleAttribute('blink', false);
    mainFrame.setAttribute('theme', 'tng');
    setLcarsTheme('tng');
  } else {
    alertPill.setAttribute('status', 'nominal');
    alertPill.setAttribute('label', 'CONDITION GREEN');
    alertPill.toggleAttribute('blink', false);
    mainFrame.setAttribute('theme', 'nemesis');
    setLcarsTheme('nemesis');
  }

  // Error message
  if (state.errorMessage) {
    errorText.textContent = state.errorMessage;
    errorText.hidden = false;
  } else {
    errorText.hidden = true;
  }

  // Sidebar buttons
  btnConnect.toggleAttribute('disabled', isLinked || isConnecting);
  btnSim.toggleAttribute('disabled', isLinked || isConnecting);
  btnDisconnect.toggleAttribute('disabled', !isLinked);
  btnPowerOn.toggleAttribute('disabled', !isLinked || state.mainPowerOn || state.isPoweringUp);
  btnPowerOff.toggleAttribute('disabled', !isLinked || (!state.mainPowerOn && !state.isPoweringUp));

  // Alert buttons
  btnCondGreen.toggleAttribute('disabled', !controlsEnabled);
  btnCondYellow.toggleAttribute('disabled', !controlsEnabled);
  btnCondRed.toggleAttribute('disabled', !controlsEnabled);
  btnCondGreen.toggleAttribute('active', state.mainPowerOn && state.alertCondition === 'green');
  btnCondYellow.toggleAttribute('active', state.mainPowerOn && state.alertCondition === 'yellow');
  btnCondRed.toggleAttribute('active', state.mainPowerOn && state.alertCondition === 'red');

  // Continuous warp throttle & telemetry readouts
  warpSlider.disabled = !controlsEnabled;
  warpSlider.value = String(state.warpFactor);
  btnImpulse.toggleAttribute('disabled', !controlsEnabled);
  btnImpulse.toggleAttribute('active', state.mainPowerOn && state.warpFactor === 0);

  throttleReadout.textContent =
    state.warpFactor === 0
      ? 'DRIVE: IMPULSE (0.0)'
      : `DRIVE: WARP ${state.warpFactor.toFixed(1)}`;

  const stbdNacelle = state.channels[0];
  const cycleMs = stbdNacelle
    ? stbdNacelle.onMs + stbdNacelle.offMs + stbdNacelle.fadeMs * 2
    : 0;
  const epsOutput = !state.mainPowerOn
    ? 0
    : state.warpFactor === 0
      ? 24
      : Math.min(100, Math.round(32 + state.warpFactor * 8));
  const fieldIntegrity = !state.mainPowerOn
    ? 0
    : state.warpFactor === 0
      ? 18
      : Math.min(100, Math.round(40 + state.warpFactor * 7));
  const conduitTemp = !state.mainPowerOn ? 310 : Math.round(620 + state.warpFactor * 145);

  readoutWarp.setAttribute('value', state.warpFactor.toFixed(1));
  readoutPulse.setAttribute('value', String(cycleMs));
  readoutTemp.setAttribute('value', String(conduitTemp));
  gaugeEps.setAttribute('value', String(epsOutput));
  gaugeField.setAttribute('value', String(fieldIntegrity));

  // Auxiliary buttons
  btnWindows.toggleAttribute('disabled', !controlsEnabled);
  btnWindows.textContent = state.cabinWindowsOn ? 'HULL WINDOWS: ON' : 'HULL WINDOWS: OFF';
  btnWindows.toggleAttribute('active', state.cabinWindowsOn);

  btnStrobes.toggleAttribute('disabled', !controlsEnabled);
  btnStrobes.textContent = state.navStrobesOn ? 'NAV STROBES: ON' : 'NAV STROBES: OFF';
  btnStrobes.toggleAttribute('active', state.navStrobesOn);

  btnTorpArm.toggleAttribute('disabled', !controlsEnabled);
  btnTorpArm.textContent = state.torpedoArmed ? 'TORPEDO BAY: ARMED' : 'TORPEDO BAY: SAFE';
  btnTorpArm.toggleAttribute('active', state.torpedoArmed);

  btnTorpFire.toggleAttribute('disabled', !controlsEnabled || !state.torpedoArmed);

  // Footer status
  if (!isLinked) {
    footerStatus.textContent = `${shipName} // ${registry} // SUBSPACE LINK OFFLINE`;
  } else if (state.isPoweringUp) {
    footerStatus.textContent = `${shipName} // BRINGING MAIN POWER ONLINE...`;
  } else if (!state.mainPowerOn) {
    footerStatus.textContent = `${shipName} // ${registry} // MAIN POWER OFF`;
  } else {
    const driveLabel =
      state.warpFactor === 0
        ? 'IMPULSE DRIVE'
        : `WARP ${state.warpFactor.toFixed(1)}`;
    footerStatus.textContent = `${shipName} (${registry}) // ${driveLabel} // ${state.alertCondition.toUpperCase()} CONDITION`;
  }

  // Update table rows with ship-specific pins and common zone roles
  channelTable.rows = Object.values(state.channels)
    .sort((a, b) => a.ch - b.ch)
    .map((cfg) => ({
      pin: cfg.pin,
      system: cfg.system,
      role: cfg.role,
      mode: cfg.mode.toUpperCase(),
      timing: `${cfg.onMs} / ${cfg.offMs} / ${cfg.fadeMs}`,
      brightness: cfg.brightness,
    }));
}

syncUi(shipStore.getState());
shipStore.subscribe(syncUi);
