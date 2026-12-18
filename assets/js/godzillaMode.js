import { EVENTS, ECONOMY } from './config.js';
import { createEventState, openEventPack, isEventFinished } from './eventSystem.js';
import { triggerSlotRoll, displayRewardModal, getHighestRarity, announce, setMeter, updateRarityChips, bestPack, capitalize, SVG_MAP } from './ui.js';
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
    batchButtons: [...document.querySelectorAll('#gz-batch [data-batch]')],
    counters: Object.fromEntries(['common', 'rare', 'epic', 'legendary', 'iconic', 'mythic']
        .map(tier => [tier, document.getElementById(`gz-count-${tier}`)])),
    strips: [1, 2, 3].map(i => document.getElementById(`gz-strip-${i}`))
};

const SPIN_POOL = ['common', 'rare', 'epic', 'epic', 'legendary', 'iconic', 'reward'];
const fmtAC = (ac) => `${ac.toLocaleString()} AC`;
const fmtUSD = (ac) => `$${(ac * ECONOMY.AC_TO_USD).toFixed(2)}`;

let state = createEventState(EVENT);
let pulled = {};       // every item pulled this run by rarity, filler slots included
let batch = 1;
let rolling = false;
let tileNodes = [];
let rewardTile = null;

// The mythic counts as one of the event's items
const collectionTotal = () => state.items.length + 1;
const collectionOwned = () => state.owned.size + (state.rewardObtained ? 1 : 0);
// One event item per pack and no duplicates, so the packs left match the items left
const nextBatch = () => Math.min(batch, collectionTotal() - collectionOwned());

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
    rewardTile = makeTile('reward reward-tile', `Mythic ${EVENT.finalReward.type}`, REWARD_NAME, SVG_MAP.reward);
    el.collection.appendChild(rewardTile);
}

function setTileOwned(tile, owned) {
    tile.classList.toggle('locked', !owned);
    tile.querySelector('.tile-status').textContent = owned ? ', collected' : ', not collected';
}

function render(justPulled = [], gained = {}) {
    const acSpent = state.paidPacks * EVENT.packCostAC;
    const total = collectionTotal();
    const owned = collectionOwned();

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
    updateRarityChips(el.counters, pulled, gained);

    updateOpenButton();
}

function updateOpenButton() {
    if (isEventFinished(state)) {
        el.openBtn.textContent = 'Event Complete';
        el.openBtn.disabled = true;
        return;
    }
    const count = nextBatch();
    const freeLeft = Math.max(0, EVENT.freePacks - state.packsOpened);
    const cost = fmtAC(Math.max(0, count - freeLeft) * EVENT.packCostAC);
    if (count === 1) {
        el.openBtn.textContent = freeLeft > 0 ? `Open Free Pack (${freeLeft} left)` : `Open Event Pack · ${cost}`;
    } else {
        el.openBtn.textContent = `Open ${count} Packs · ${cost}`;
    }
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

// Adds the tier only when the item's name doesn't already say it
function itemLabel({ name, tier }) {
    return name.toLowerCase().includes(tier) ? name : `${name} (${capitalize(tier)})`;
}

function setRolling(on) {
    rolling = on;
    el.resetBtn.disabled = on;
    el.batchButtons.forEach(btn => { btn.disabled = on; });
}

function openPacks() {
    if (rolling || isEventFinished(state)) return;

    const results = Array.from({ length: nextBatch() }, () => openEventPack(state, EVENT));
    const reward = results.find(result => result.rewardGranted);
    const items = results.flatMap(result => result.eventItems);

    const gained = {};
    results.flatMap(result => result.slots).forEach(slot => {
        const tier = slot === 'reward' ? 'mythic' : slot;
        gained[tier] = (gained[tier] || 0) + 1;
        pulled[tier] = (pulled[tier] || 0) + 1;
    });

    // The reels show the best pack of the batch
    const bestSlots = bestPack(results.map(result => result.slots));
    const peak = getHighestRarity(bestSlots);
    setRolling(true);

    triggerSlotRoll(bestSlots, () => {
        setRolling(false);

        const names = [];
        if (reward) names.push({ tier: 'reward', text: `${REWARD_NAME} (Mythic)` });
        items.forEach(item => names.push({ tier: item.tier, text: itemLabel(item) }));

        let note = '';
        if (isEventFinished(state)) note = ' Collection complete!';
        else if (reward) note = ' Dropped early! Keep going to finish the collection.';

        el.lastPull.textContent = 'Pulled ';
        names.forEach(({ tier, text }, i) => {
            const strong = document.createElement('strong');
            strong.className = `${tier}-text`;
            strong.textContent = text;
            el.lastPull.append(i ? ', ' : '', strong);
        });
        el.lastPull.append(`.${note}`);
        announce(`Pulled ${names.map(n => n.text).join(', ')}. ${collectionOwned()} of ${collectionTotal()} collected.${note}`);

        render(items.map(item => item.id), gained);
        SFX.reveal(peak);
        celebrate(peak, el.stage);
        if (reward) showRewardModal();
    }, { strips: el.strips, button: el.openBtn, pool: SPIN_POOL });
}

function reset() {
    state = createEventState(EVENT);
    pulled = {};
    el.strips.forEach(strip => {
        strip.innerHTML = '';
        strip.classList.remove('rolling');
        strip.parentElement.classList.remove('landed');
    });
    el.lastPull.textContent = INTRO_TEXT;
    el.openBtn.disabled = false;
    render();
}

el.openBtn.addEventListener('click', openPacks);
el.resetBtn.addEventListener('click', reset);
el.batchButtons.forEach(btn => btn.addEventListener('click', () => {
    batch = Number(btn.dataset.batch);
    el.batchButtons.forEach(other => other.setAttribute('aria-pressed', String(other === btn)));
    updateOpenButton();
    SFX.click();
}));

buildCollectionGrid();
render();
