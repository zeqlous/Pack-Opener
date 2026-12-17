import { generatePackResults } from './pitySystem.js';
import { updateMainCounters, triggerSlotRoll, displayHeirloomModal, getHighestRarity, announce, capitalize, DOM } from './ui.js';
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

function describePack(items) {
    const counts = {};
    items.forEach(tier => { counts[tier] = (counts[tier] || 0) + 1; });
    return ['legendary', 'epic', 'rare', 'common']
        .filter(tier => counts[tier])
        .map(tier => `${counts[tier]} ${capitalize(tier)}`)
        .join(', ');
}

function executePackOpening() {
    state.totalPacksOpened++;
    state.packsSinceLastHeirloom++;
    state.packsSinceLastLegendary++;

    const results = generatePackResults(state);
    DOM.resetButton.disabled = true;

    triggerSlotRoll(results.items, () => {
        DOM.resetButton.disabled = false;

        if (results.isHeirloom) {
            state.heirloomsEarned++;
            state.itemCounters.heirloom += 3;
            SFX.reveal('heirloom');
            celebrate('heirloom', DOM.packStage);
            displayHeirloomModal(state.packsSinceLastHeirloom);
            state.packsSinceLastHeirloom = 0;
            DOM.lastPull.innerHTML = '<strong class="heirloom-text">Heirloom Shards!</strong> Go touch grass, you earned it.';
            announce('Heirloom Shards earned!');
            updateMainCounters(state);
            return;
        }

        results.items.forEach(item => { state.itemCounters[item]++; });
        if (results.items.includes('legendary')) state.packsSinceLastLegendary = 0;

        const peak = getHighestRarity(results.items);
        SFX.reveal(peak);
        celebrate(peak, DOM.packStage);

        const summary = describePack(results.items);
        DOM.lastPull.innerHTML = `Pack #${state.totalPacksOpened.toLocaleString()}: <strong class="${peak}-text"></strong>`;
        DOM.lastPull.querySelector('strong').textContent = summary;
        announce(`Pack ${state.totalPacksOpened}: ${summary}`);

        updateMainCounters(state);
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
updateMainCounters(state);
