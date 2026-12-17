// User preferences, persisted in localStorage and shared across modes
const STORAGE_KEY = 'apexPackSim.settings.v1';

const prefersReducedMotion = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS = {
    animationsEnabled: !prefersReducedMotion,
    soundEnabled: true,
    volume: 0.6,          // 0..1
    hyperMode: false      // louder sounds, screen flashes, shakes, jackpot banners
};

function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        return { ...DEFAULTS, ...saved };
    } catch {
        return { ...DEFAULTS };
    }
}

export const SETTINGS = load();

const listeners = new Set();

export function updateSettings(patch) {
    Object.assign(SETTINGS, patch);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(SETTINGS)); } catch { /* storage unavailable */ }
    listeners.forEach(fn => fn(SETTINGS));
}

export function onSettingsChange(fn) {
    listeners.add(fn);
    fn(SETTINGS);
}
