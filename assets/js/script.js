import { openPackBatch } from './pitySystem.js';
import { updateMainCounters, triggerSlotRoll, displayHeirloomModal, getHighestRarity, bestPack, announce, capitalize, DOM } from './ui.js';
import { celebrate } from './effects.js';
import { SFX } from './sounds.js';
import './godzillaMode.js';
import './calculator.js';

function freshState() {
    return {
        totalPacksOpened: 0,
        heirloomsEarned: 0,
        packsSinceLastHeirloom: 0,
        packsSinceLastLegendary: 0,
        itemCounters: { common: 0, rare: 0, epic: 0, legendary: 0, heirloom: 0 }
    };
}

let state = freshState();

const MAX_BATCH = 500;
const batchInput = document.getElementById('core-batch-input');

function getBatch() {
    return Math.min(MAX_BATCH, Math.max(1, Math.floor(Number(batchInput.value)) || 1));
}

function updateOpenLabel() {
    const n = getBatch();
    DOM.openButton.textContent = n === 1 ? 'Open Apex Pack' : `Open ${n} Packs`;
}

function setBatch(n) {
    batchInput.value = Math.min(MAX_BATCH, Math.max(1, n));
    updateOpenLabel();
}

function describeItems(counts, format = (tier, text) => text) {
    return ['legendary', 'epic', 'rare', 'common']
        .filter(tier => counts[tier])
        .map(tier => format(tier, `${counts[tier].toLocaleString()} ${capitalize(tier)}`))
        .join(', ');
}

const inTierColor = (tier, text) => `<strong class="${tier}-text">${text}</strong>`;

function executePackOpening() {
    const count = getBatch();
    setBatch(count);
    const firstPack = state.totalPacksOpened + 1;
    const { packs, gained, heirloomPacks } = openPackBatch(state, count);

    // The reels show the best pack of the batch
    const bestItems = bestPack(packs.map(pack => pack.items));
    const peak = getHighestRarity(bestItems);
    DOM.resetButton.disabled = true;

    triggerSlotRoll(bestItems, () => {
        DOM.resetButton.disabled = false;
        SFX.reveal(peak);
        celebrate(peak, DOM.packStage);
        updateMainCounters(state, gained);

        const summary = describeItems(gained);
        const summaryHTML = describeItems(gained, inTierColor);
        const range = count === 1
            ? `Pack #${firstPack.toLocaleString()}`
            : `Packs #${firstPack.toLocaleString()}–${state.totalPacksOpened.toLocaleString()}`;

        if (heirloomPacks.length) {
            displayHeirloomModal(heirloomPacks);
            DOM.lastPull.innerHTML = `<strong class="heirloom-text">Heirloom Shards!</strong> ${count === 1 ? 'Go touch grass, you earned it.' : `${range}: ${summaryHTML}`}`;
            announce(`Heirloom Shards earned! ${summary}`);
            return;
        }

        DOM.lastPull.innerHTML = `${range}: ${summaryHTML}${count > 1 ? '<span class="pull-note">Showing the best pack</span>' : ''}`;
        announce(`${range}: ${summary}`);
    });
}

function resetCore() {
    state = freshState();
    DOM.strips.forEach(strip => {
        strip.innerHTML = '';
        strip.classList.remove('rolling');
        strip.parentElement.classList.remove('landed');
    });
    DOM.lastPull.textContent = 'Hit open and pray.';
    updateMainCounters(state);
}

DOM.openButton.addEventListener('click', executePackOpening);
DOM.resetButton.addEventListener('click', resetCore);
batchInput.addEventListener('input', updateOpenLabel);
batchInput.addEventListener('change', () => setBatch(getBatch()));
document.getElementById('core-batch').addEventListener('click', (e) => {
    const step = Number(e.target.closest('[data-step]')?.dataset.step);
    if (!step) return;
    const n = getBatch();
    setBatch(n === 1 && step > 1 ? step : n + step); // from the default 1, +5 and +50 land on 5 and 50
    SFX.click();
});
setBatch(1);
updateMainCounters(state);
