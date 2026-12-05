import '@no42-org/lcars-47';
import { createStore } from 'zustand/vanilla';

interface ShipState {
  redAlert: boolean;
  toggleAlert: () => void;
}

const shipStore = createStore<ShipState>((set) => ({
  redAlert: false,
  toggleAlert: () => set((s) => ({ redAlert: !s.redAlert })),
}));

const btn = document.querySelector('#btn-alert')!;

btn.addEventListener('click', () => {
  shipStore.getState().toggleAlert();
});

shipStore.subscribe((state) => {
  if (state.redAlert) {
    btn.textContent = 'RED ALERT';
    btn.setAttribute('color', 'red');
  } else {
    btn.textContent = 'CONDITION: NORMAL';
    btn.setAttribute('color', 'orange');
  }
});

