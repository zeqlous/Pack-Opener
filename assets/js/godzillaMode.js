import { EVENTS, ECONOMY } from './config.js';
import { createEventState, openEventPack, isEventFinished } from './eventSystem.js';
import { triggerSlotRoll, displayRewardModal, getHighestRarity, announce, setMeter, capitalize, SVG_MAP } from './ui.js';
import { celebrate } from './effects.js';
import { SFX } from './sounds.js';

const EVENT = EVENTS.GODZILLA;
const REWARD_NAME = EVENT.finalReward.name;
const INTRO_TEXT = 'Each pack holds 1 new event item in the middle slot.';

const el = {
    packs: document.getElementById('gz-packs'),
    free: document.getElementById('gz-free'),
    ac: document.getElementById('gz-ac'),
    usd: document.getElementById('gz-usd'),
    progressText: document.getElementById('gz-progress-text'),
    progressBar: document.getElementById('gz-progress-bar'),
    rewardStatus: document.getElementById('gz-reward-status'),
    stage: document.getElementById('gz-pack-stage'),
    lastPull: document.getElementById('gz-last-pull'),
    openBtn: document.getElementById('gz-open-btn'),
    resetBtn: document.getElementById('gz-reset-btn'),
    collection: document.getElementById('gz-collection'),
    strips: [1, 2, 3].map(i => document.getElementById(`gz-strip-${i}`))
};

const SPIN_POOL = ['common', 'rare', 'epic', 'epic', 'legendary', 'iconic', 'mythic'];
const fmtAC = (ac) => `${ac.toLocaleString()} AC`;
const fmtUSD = (ac) => `$${(ac * ECONOMY.AC_TO_USD).toFixed(2)}`;

let state = createEventState(EVENT);
let tileNodes = [];
let rewardTile = null;

function makeTile(tierClass, tierLabel, name, icon) {
    const tile = document.createElement('li');
    tile.className = `collection-tile ${tierClass} locked`;
    const img = document.createElement('img');
    img.src = icon;
    img.alt = '';
    img.className = 'tile-icon';
    const tier = document.createElement('span');
    tier.className = 'tile-tier';
    tier.textContent = tierLabel;
    const label = document.createElement('span');
    label.className = 'tile-name';
    label.textContent = name;
    const status = document.createElement('span');
    status.className = 'sr-only tile-status';
    status.textContent = ', not collected';
    tile.append(img, tier, label, status);
    return tile;
}

function buildCollectionGrid() {
    el.collection.innerHTML = '';
    tileNodes = state.items.map(item => {
        const tile = makeTile(item.tier, item.tier, item.name, SVG_MAP[item.tier]);
        el.collection.appendChild(tile);
        return tile;
    });
    rewardTile = makeTile('reward reward-tile', 'Final reward', REWARD_NAME, SVG_MAP.reward);
    el.collection.appendChild(rewardTile);
}

function setTileOwned(tile, owned) {
    tile.classList.toggle('locked', !owned);
    tile.querySelector('.tile-status').textContent = owned ? ', collected' : ', not collected';
}

function render(justPulled = []) {
    const acSpent = state.paidPacks * EVENT.packCostAC;
    const total = state.items.length;
    const owned = state.owned.size;

    el.packs.textContent = state.packsOpened;
    el.free.textContent = Math.max(0, EVENT.freePacks - state.packsOpened);
    el.ac.textContent = fmtAC(acSpent);
    el.usd.textContent = `≈ ${fmtUSD(acSpent)}`;
    el.progressText.textContent = `${owned} / ${total}`;
    setMeter(el.progressBar, owned, total);

    el.rewardStatus.textContent = state.rewardObtained
        ? `${REWARD_NAME}: Unlocked (pack ${state.rewardPack})`
        : `${REWARD_NAME}: Locked`;
    el.rewardStatus.classList.toggle('unlocked', state.rewardObtained);

    tileNodes.forEach((tile, id) => {
        setTileOwned(tile, state.owned.has(id));
        tile.classList.toggle('just-pulled', justPulled.includes(id));
    });
    setTileOwned(rewardTile, state.rewardObtained);

    updateOpenButton();
}

function updateOpenButton() {
    if (isEventFinished(state)) {
        el.openBtn.textContent = 'Event Complete';
        el.openBtn.disabled = true;
        return;
    }
    const freeLeft = EVENT.freePacks - state.packsOpened;
    el.openBtn.textContent = freeLeft > 0
        ? `Open Free Pack (${freeLeft} left)`
        : `Open Event Pack · ${fmtAC(EVENT.packCostAC)}`;
}

function showRewardModal() {
    const acSpent = state.paidPacks * EVENT.packCostAC;
    displayRewardModal({
        title: `${REWARD_NAME} unlocked!`,
        packsLabel: 'Event packs opened',
        packs: state.packsOpened,
        moneyLabel: 'Spent on event packs',
        money: `${fmtAC(acSpent)} (≈ ${fmtUSD(acSpent)})`,
        buttonText: 'Claim & Continue',
        icon: SVG_MAP.reward
    });
}

function openPack() {
    if (isEventFinished(state)) return;

    const result = openEventPack(state, EVENT);
    el.resetBtn.disabled = true;

    triggerSlotRoll(result.slots, () => {
        el.resetBtn.disabled = false;

        let message;
        if (result.rewardPack) {
            el.lastPull.innerHTML = `<strong class="reward-text">${REWARD_NAME}</strong> dropped early! Keep going to finish the collection.`;
            message = `${REWARD_NAME} dropped early!`;
        } else {
            const item = result.eventItems[0];
            const extra = result.rewardGranted ? ` Collection complete: <strong class="reward-text">${REWARD_NAME}</strong> unlocked!` : '';
            el.lastPull.innerHTML = item ? `Pulled <strong class="${item.tier}-text"></strong>.${extra}` : 'No event items left in this pack.';
            if (item) el.lastPull.querySelector('strong').textContent = `${item.name} (${capitalize(item.tier)})`;
            message = item ? `Pulled ${item.name}, ${item.tier}. ${state.owned.size} of ${state.items.length} collected.` : '';
            if (result.rewardGranted) message += ` ${REWARD_NAME} unlocked!`;
        }
        announce(message);

        render(result.eventItems.map(item => item.id));

        const peak = result.rewardGranted || result.rewardPack ? 'reward' : getHighestRarity(result.slots);
        SFX.reveal(peak);
        celebrate(peak, el.stage);
        if (result.rewardGranted) showRewardModal();
        updateOpenButton(); // triggerSlotRoll re-enables the button; keep it disabled once finished
    }, { strips: el.strips, button: el.openBtn, pool: SPIN_POOL });
}

function reset() {
    state = createEventState(EVENT);
    el.strips.forEach(strip => {
        strip.innerHTML = '';
        strip.classList.remove('rolling');
        strip.parentElement.classList.remove('landed');
    });
    el.lastPull.textContent = INTRO_TEXT;
    el.openBtn.disabled = false;
    render();
}

el.openBtn.addEventListener('click', openPack);
el.resetBtn.addEventListener('click', reset);

buildCollectionGrid();
render();
