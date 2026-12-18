import { EVENT_TIERS } from './config.js';
import { rollItemRarity } from './pitySystem.js';

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Flattens the tier counts into a list of items, rarest first
export function buildEventItems(cfg) {
    const items = [];
    EVENT_TIERS.forEach(tier => {
        const count = Math.max(0, Math.floor(cfg.tiers?.[tier] || 0));
        const names = cfg.itemNames?.[tier] || [];
        for (let i = 0; i < count; i++) {
            items.push({ id: items.length, tier, name: names[i] || `${capitalize(tier)} Item ${i + 1}` });
        }
    });
    return items;
}

export function createEventState(cfg, items = buildEventItems(cfg)) {
    const state = {
        items,
        owned: new Set(),
        unowned: items.map(item => item.id),
        packsOpened: 0,
        paidPacks: 0,
        rewardObtained: false,
        rewardPack: null,
        completePack: null
    };

    // Items the player already owns: taken from the end of the list (the most common tier)
    const startOwned = Math.min(Math.max(0, Math.floor(cfg.startOwned || 0)), items.length);
    for (let i = 0; i < startOwned; i++) {
        state.owned.add(state.unowned.pop());
    }
    if (items.length > 0 && state.owned.size === items.length) {
        state.completePack = 0;
        if (cfg.finalReward?.grantOnCompletion && !cfg.finalReward.isLastItem) {
            state.rewardObtained = true;
            state.rewardPack = 0;
        }
    }
    return state;
}

export function isEventFinished(state) {
    return state.rewardObtained && state.owned.size === state.items.length;
}

// Opens one event pack and applies it to the state.
// Returns the slot tiers to display, plus what was earned.
export function openEventPack(state, cfg, rng = Math.random) {
    state.packsOpened++;
    const paid = state.packsOpened > (cfg.freePacks || 0);
    if (paid) state.paidPacks++;

    const itemsPerPack = Math.max(1, Math.floor(cfg.eventItemsPerPack || 1));
    const fillerCount = Math.max(0, Math.floor(cfg.fillerSlots || 0));
    const rewardChance = (cfg.finalReward?.chancePercent || 0) / 100;
    const pityPacks = Math.floor(cfg.finalReward?.pityPacks || 0);
    const pityHit = pityPacks > 0 && state.packsOpened >= pityPacks;

    // When the reward is itself the set's last item, it is all that's left once the rest are owned
    const lastItemDue = !!cfg.finalReward?.grantOnCompletion && !!cfg.finalReward.isLastItem
        && state.items.length > 0 && state.owned.size === state.items.length;
    const guaranteed = pityHit || lastItemDue;

    // Filler slots roll with core pack odds; the event item (or reward) sits in the middle
    const buildSlots = (eventTiers) => {
        const filler = Array.from({ length: fillerCount }, () => rollItemRarity(rng));
        const half = Math.ceil(fillerCount / 2);
        return [...filler.slice(0, half), ...eventTiers, ...filler.slice(half)];
    };

    // 1. Final-reward roll (or guarantee): the reward replaces the pack's event items
    if (!state.rewardObtained && (guaranteed || (rewardChance > 0 && rng() < rewardChance))) {
        state.rewardObtained = true;
        state.rewardPack = state.packsOpened;
        return {
            paid,
            rewardPack: true,
            rewardGranted: true,
            guaranteed,
            eventItems: [],
            slots: buildSlots(['reward']),
            complete: state.owned.size === state.items.length
        };
    }

    // 2. Event items
    const eventItems = [];
    for (let i = 0; i < itemsPerPack; i++) {
        let item;
        if (cfg.allowDuplicates) {
            if (state.items.length === 0) break;
            item = state.items[Math.floor(rng() * state.items.length)];
        } else {
            if (state.unowned.length === 0) break;
            const idx = Math.floor(rng() * state.unowned.length);
            const id = state.unowned[idx];
            state.unowned[idx] = state.unowned[state.unowned.length - 1];
            state.unowned.pop();
            item = state.items[id];
        }
        const isNew = !state.owned.has(item.id);
        state.owned.add(item.id);
        eventItems.push({ ...item, isNew });
    }

    // 3. Completion pity
    const complete = state.items.length > 0 && state.owned.size === state.items.length;
    let rewardGranted = false;
    if (complete && state.completePack === null) state.completePack = state.packsOpened;
    if (complete && !state.rewardObtained && cfg.finalReward?.grantOnCompletion && !cfg.finalReward.isLastItem) {
        state.rewardObtained = true;
        state.rewardPack = state.packsOpened;
        rewardGranted = true;
    }

    const slots = buildSlots(eventItems.map(item => item.tier));

    return { paid, rewardPack: false, rewardGranted, eventItems, slots, complete };
}
