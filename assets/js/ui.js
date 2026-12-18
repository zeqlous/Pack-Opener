import { ECONOMY, PITY_LIMITS } from './config.js';
import { SETTINGS, updateSettings, onSettingsChange } from './settings.js';
import { SFX } from './sounds.js';

const $ = (id) => document.getElementById(id);

const DOM = {
    openButton: $('open-btn'),
    resetButton: $('core-reset-btn'),
    lastPull: $('core-last-pull'),
    totalPacks: $('total-packs'),
    heirloomCount: $('heirloom-count'),
    totalMoneyMain: $('total-money-main'),
    blurToggle: $('blur-toggle'),
    packStage: $('pack-stage'),
    strips: [$('strip-1'), $('strip-2'), $('strip-3')],
    counters: {
        common: $('count-common'),
        rare: $('count-rare'),
        epic: $('count-epic'),
        legendary: $('count-legendary')
    },
    legendaryPity: { text: $('legendary-pity-text'), bar: $('legendary-pity-bar') },
    heirloomPity: { text: $('heirloom-pity-text'), bar: $('heirloom-pity-bar') },
    rewardDialog: $('reward-dialog'),
    modalIcon: $('modal-icon'),
    modalTitle: $('modal-title'),
    modalPacksLabel: $('modal-packs-label'),
    modalPacks: $('modal-packs'),
    modalMoneyLabel: $('modal-money-label'),
    modalMoney: $('modal-money'),
    modalCloseBtn: $('modal-close-btn'),
    announcer: $('sr-announcer')
};

export const SVG_MAP = {
    common: 'assets/images/Metals_Common.svg',
    rare: 'assets/images/Metals_Rare.svg',
    epic: 'assets/images/Metals_Epic.svg',
    legendary: 'assets/images/Metals_Legendary.svg',
    iconic: 'assets/images/Metals_Iconic.svg',
    mythic: 'assets/images/Metals_Mythic.svg',
    heirloom: 'assets/images/Metals_Shards.svg',
    reward: 'assets/images/Reward_Dagger.svg'
};

const RARITY_WEIGHTS = { common: 1, rare: 2, epic: 3, legendary: 4, iconic: 5, mythic: 6, heirloom: 7, reward: 7 };

export function getHighestRarity(items) {
    return items.reduce((highest, current) => {
        return (RARITY_WEIGHTS[current] || 0) > (RARITY_WEIGHTS[highest] || 0) ? current : highest;
    }, 'common');
}

// The pack holding the rarest item
export function bestPack(packs) {
    const rank = (items) => RARITY_WEIGHTS[getHighestRarity(items)];
    return packs.reduce((best, pack) => rank(pack) > rank(best) ? pack : best);
}

// Rarity chips: running totals, plus what the latest pull added
export function updateRarityChips(counters, totals, gained = {}) {
    Object.entries(counters).forEach(([tier, el]) => {
        el.textContent = (totals[tier] || 0).toLocaleString();
        const gain = el.parentElement.querySelector('.chip-gain');
        gain.textContent = gained[tier] ? `+${gained[tier].toLocaleString()}` : '';
        el.parentElement.classList.toggle('gained', !!gained[tier]);
    });
}

export const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Screen reader announcement for results that otherwise only show visually
export function announce(message) {
    DOM.announcer.textContent = '';
    setTimeout(() => { DOM.announcer.textContent = message; }, 50);
}

export function setMeter(bar, value, max) {
    bar.setAttribute('aria-valuenow', String(value));
    bar.querySelector('.meter-fill').style.width = `${max ? Math.min(100, (value / max) * 100) : 0}%`;
}

// ---------- Settings: header quick toggles + dialog ----------
const soundToggle = $('sound-toggle');
const hyperToggle = $('hyper-toggle');
const settingsDialog = $('settings-dialog');
const switches = { soundEnabled: $('set-sound'), animationsEnabled: $('set-anim'), hyperMode: $('set-hyper') };
const volumeSlider = $('set-volume');

onSettingsChange(s => {
    soundToggle.setAttribute('aria-pressed', String(s.soundEnabled));
    soundToggle.querySelector('use').setAttribute('href', s.soundEnabled ? '#i-sound-on' : '#i-sound-off');
    hyperToggle.setAttribute('aria-pressed', String(s.hyperMode));
    document.body.classList.toggle('hyper', s.hyperMode);
    Object.entries(switches).forEach(([key, el]) => el.setAttribute('aria-checked', String(s[key])));
    volumeSlider.value = Math.round(s.volume * 100);
});

soundToggle.addEventListener('click', () => updateSettings({ soundEnabled: !SETTINGS.soundEnabled }));
hyperToggle.addEventListener('click', () => {
    updateSettings({ hyperMode: !SETTINGS.hyperMode });
    if (SETTINGS.hyperMode) SFX.preview();
});
Object.entries(switches).forEach(([key, el]) => {
    el.addEventListener('click', () => updateSettings({ [key]: !SETTINGS[key] }));
});
volumeSlider.addEventListener('input', () => updateSettings({ volume: volumeSlider.value / 100 }));
volumeSlider.addEventListener('change', () => SFX.click());
$('set-preview').addEventListener('click', () => SFX.preview());
$('settings-btn').addEventListener('click', () => settingsDialog.showModal());
$('settings-close').addEventListener('click', () => settingsDialog.close());
[settingsDialog, DOM.rewardDialog].forEach(dialog => {
    // click on the backdrop closes
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
});

// Browsers only allow audio after a user gesture
document.addEventListener('pointerdown', () => SFX.unlock(), { once: true });

// ---------- Mode tabs (WAI-ARIA tabs pattern + #hash routing) ----------
const tabs = [...document.querySelectorAll('.mode-tabs [role="tab"]')];

function selectMode(mode, { focus = false, updateHash = true } = {}) {
    const tab = tabs.find(t => t.dataset.mode === mode) || tabs[0];
    tabs.forEach(t => {
        const active = t === tab;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-mode-panel]').forEach(panel => {
        panel.hidden = panel.dataset.modePanel !== tab.dataset.mode;
    });
    if (focus) tab.focus();
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // keep the active tab visible on narrow screens
    if (updateHash && location.hash !== `#${tab.dataset.mode}`) {
        history.replaceState(null, '', `#${tab.dataset.mode}`);
    }
}

tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => { selectMode(tab.dataset.mode); SFX.click(); });
    tab.addEventListener('keydown', (e) => {
        const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
        if (!(e.key in keys)) return;
        e.preventDefault();
        const next = tabs[(keys[e.key] + tabs.length) % tabs.length];
        selectMode(next.dataset.mode, { focus: true });
    });
});
window.addEventListener('hashchange', () => selectMode(location.hash.slice(1), { updateHash: false }));
document.querySelector('.brand').addEventListener('click', (e) => { e.preventDefault(); selectMode('core'); });
selectMode(location.hash.slice(1) || 'core', { updateHash: false });

// ---------- Core pack readouts ----------
DOM.blurToggle.addEventListener('click', () => {
    const revealed = DOM.blurToggle.getAttribute('aria-pressed') !== 'true';
    DOM.blurToggle.setAttribute('aria-pressed', String(revealed));
    DOM.totalMoneyMain.classList.toggle('blurred', !revealed);
    DOM.blurToggle.textContent = revealed ? 'Hide it again' : 'Reveal the damage';
});

export function updateMainCounters(state, gained) {
    DOM.totalPacks.textContent = state.totalPacksOpened.toLocaleString();
    DOM.heirloomCount.textContent = state.heirloomsEarned;
    DOM.totalMoneyMain.textContent = `$${(state.totalPacksOpened * ECONOMY.PACK_COST_USD).toFixed(2)}`;

    updateRarityChips(DOM.counters, state.itemCounters, gained);

    DOM.legendaryPity.text.textContent = `${state.packsSinceLastLegendary} / ${PITY_LIMITS.LEGENDARY_PITY}`;
    setMeter(DOM.legendaryPity.bar, state.packsSinceLastLegendary, PITY_LIMITS.LEGENDARY_PITY);
    DOM.heirloomPity.text.textContent = `${state.packsSinceLastHeirloom} / ${PITY_LIMITS.HEIRLOOM_PITY}`;
    setMeter(DOM.heirloomPity.bar, state.packsSinceLastHeirloom, PITY_LIMITS.HEIRLOOM_PITY);
}

// ---------- Reels ----------
const SPIN_POOL = ['common', 'rare', 'epic', 'legendary'];

function createSlotNode(rarity) {
    const node = document.createElement('div');
    node.className = `slot-node ${rarity}`;
    const matIcon = document.createElement('div');
    matIcon.className = 'material-icon';
    matIcon.style.backgroundImage = `url('${SVG_MAP[rarity] || SVG_MAP.common}')`;
    node.appendChild(matIcon);
    return node;
}

export function buildSlotStrips(finalItems, strips = DOM.strips, pool = SPIN_POOL) {
    strips.forEach((strip, index) => {
        strip.innerHTML = '';
        strip.classList.remove('rolling');
        strip.parentElement.classList.remove('landed');
        strip.parentElement.dataset.tier = '';
        void strip.offsetWidth;

        // The real result sits at index 0; the strip scrolls down to land on it
        strip.appendChild(createSlotNode(finalItems[index]));

        if (SETTINGS.animationsEnabled) {
            const totalItemsInStrip = 15 + (index * 4);
            for (let i = 0; i < totalItemsInStrip - 1; i++) {
                strip.appendChild(createSlotNode(pool[Math.floor(Math.random() * pool.length)]));
            }
        }
    });
}

function markLanded(strip, tier) {
    const win = strip.parentElement;
    win.dataset.tier = tier;
    win.classList.add('landed');
}

// options: { strips, button, pool } - defaults to the Apex Pack stage
export function triggerSlotRoll(finalItems, callback, options = {}) {
    const strips = options.strips || DOM.strips;
    const button = options.button || DOM.openButton;
    const hyper = SETTINGS.hyperMode;

    button.disabled = true;
    buildSlotStrips(finalItems, strips, options.pool);

    if (!SETTINGS.animationsEnabled) {
        strips.forEach((strip, i) => markLanded(strip, finalItems[i]));
        SFX.land();
        button.disabled = false;
        callback();
        return;
    }

    // Hyper mode spins faster: more pulls per minute
    const base = hyper ? 0.8 : 1.0;
    const step = hyper ? 0.3 : 0.4;
    const durations = strips.map((_, i) => base + i * step);
    SFX.spin(durations);

    strips.forEach((strip, index) => {
        strip.style.animationDuration = `${durations[index]}s`;
        strip.classList.add('rolling');
        setTimeout(() => {
            SFX.land();
            markLanded(strip, finalItems[index]);
        }, durations[index] * 1000);
    });

    setTimeout(() => {
        button.disabled = false;
        callback();
    }, Math.max(...durations) * 1000);
}

// ---------- Reward dialog ----------
export function displayRewardModal({ title, packsLabel, packs, moneyLabel, money, buttonText, icon = SVG_MAP.heirloom }) {
    DOM.modalIcon.src = icon;
    DOM.modalTitle.textContent = title;
    DOM.modalPacksLabel.textContent = packsLabel;
    DOM.modalPacks.textContent = packs;
    DOM.modalMoneyLabel.textContent = moneyLabel;
    DOM.modalMoney.textContent = money;
    DOM.modalCloseBtn.textContent = buttonText;
    if (!DOM.rewardDialog.open) DOM.rewardDialog.showModal();
}

// heirloomPacks: how many packs each heirloom in the batch took
export function displayHeirloomModal(heirloomPacks) {
    const packsCount = heirloomPacks.reduce((sum, n) => sum + n, 0);
    const many = heirloomPacks.length > 1;
    displayRewardModal({
        title: many ? `${heirloomPacks.length}x Heirloom Shards earned!` : 'Heirloom Shards earned!',
        packsLabel: many ? 'Packs they took' : 'Packs it took',
        packs: packsCount.toLocaleString(),
        moneyLabel: 'Estimated cash spent',
        money: `$${(packsCount * ECONOMY.PACK_COST_USD).toFixed(2)}`,
        buttonText: 'Claim Shards & Continue',
        icon: SVG_MAP.heirloom
    });
}

DOM.modalCloseBtn.addEventListener('click', () => DOM.rewardDialog.close());

export { DOM };
