import { DROP_RATES, PITY_LIMITS } from './config.js';

export function rollItemRarity(rng = Math.random) {
    const roll = rng() * 100;
    if (roll < DROP_RATES.LEGENDARY_PER_ITEM) {
        return 'legendary';
    } else if (roll < (DROP_RATES.LEGENDARY_PER_ITEM + DROP_RATES.EPIC_PER_ITEM)) {
        return 'epic';
    } else {
        return rng() < DROP_RATES.COMMON_VS_RARE_BIAS ? 'common' : 'rare';
    }
}

export function generatePackResults(gameState) {
    // 1. Evaluate Heirloom Pity and baseline 0.045% odds
    const isHeirloomPack = (Math.random() * 100 < PITY_LIMITS.HEIRLOOM_CHANCE) || 
                          (gameState.packsSinceLastHeirloom >= PITY_LIMITS.HEIRLOOM_PITY);

    if (isHeirloomPack) {
        return { isHeirloom: true, items: ['heirloom', 'heirloom', 'heirloom'] };
    }

    // 2. Evaluate Legendary Pity
    let forceLegendary = gameState.packsSinceLastLegendary >= PITY_LIMITS.LEGENDARY_PITY;
    let packItems = [];

    for (let i = 0; i < 3; i++) {
        packItems.push(rollItemRarity());
    }

    if (forceLegendary) {
        packItems[0] = 'legendary';
    }

    // 3. Enforce Mandatory Rare Guarantee fallback rules
    const hasRareOrBetter = packItems.some(tier => tier !== 'common');
    if (!hasRareOrBetter) {
        packItems[2] = 'rare';
    }

    return { isHeirloom: false, items: packItems };
}

// Opens `count` packs in a row, updating the pity counters and totals in `state`.
export function openPackBatch(state, count) {
    const packs = [];
    const gained = { common: 0, rare: 0, epic: 0, legendary: 0, heirloom: 0 };
    const heirloomPacks = [];   // how many packs each heirloom took

    for (let i = 0; i < count; i++) {
        state.totalPacksOpened++;
        state.packsSinceLastHeirloom++;
        state.packsSinceLastLegendary++;

        const pack = generatePackResults(state);
        pack.items.forEach(tier => {
            state.itemCounters[tier]++;
            gained[tier]++;
        });
        if (pack.isHeirloom) {
            state.heirloomsEarned++;
            heirloomPacks.push(state.packsSinceLastHeirloom);
            state.packsSinceLastHeirloom = 0;
        } else if (pack.items.includes('legendary')) {
            state.packsSinceLastLegendary = 0;
        }
        packs.push(pack);
    }
    return { packs, gained, heirloomPacks };
}
