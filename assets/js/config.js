export const DROP_RATES = {
    LEGENDARY_PER_ITEM: 2.53, // Evaluates to ~7.4% chance "at least one" per pity
    EPIC_PER_ITEM: 6.50,       // Together with Legendary, outputs a ~24.8% chance "at least one" per pity
    COMMON_VS_RARE_BIAS: 0.80
};

export const PITY_LIMITS = {
    LEGENDARY_PITY: 30,
    HEIRLOOM_PITY: 500,
    HEIRLOOM_CHANCE: 0.045     // Exact 0.045% base probability metric trace
};

export const ECONOMY = {
    PACK_COST_USD: 1.00,
    AC_TO_USD: 0.01            // 1000 AC ~= $10 USD
};

// Order used when building a collection (rarest first)
export const EVENT_TIERS = ['mythic', 'iconic', 'legendary', 'epic'];

// Builds placeholder names like "Legendary Skin 3" - replace with real item names
function placeholderNames(tier, count) {
    const label = tier.charAt(0).toUpperCase() + tier.slice(1);
    return Array.from({ length: count }, (_, i) => count === 1 ? `${label} Skin` : `${label} Skin ${i + 1}`);
}

export const EVENTS = {
    GODZILLA: {
        id: 'godzilla',
        name: 'Apex x Godzilla Event',
        dates: 'Nov 10 – Dec 1, 2026',
        // The event's one mythic is the finalReward below, for 35 items in all
        tiers: { mythic: 0, iconic: 8, legendary: 10, epic: 16 },
        // TODO: swap these placeholders for the real item names
        itemNames: {
            iconic: placeholderNames('iconic', 8),
            legendary: placeholderNames('legendary', 10),
            epic: placeholderNames('epic', 16)
        },
        packCostAC: 1000,
        freePacks: 2,
        eventItemsPerPack: 1,
        allowDuplicates: false,
        fillerSlots: 2,        // non-event slots in each pack, rolled with core pack odds
        finalReward: {
            name: 'Dorsal Dagger',
            type: 'Melee',             // what the mythic is in this event: 'Melee', 'Skin', ...
            chancePercent: 0.045,      // per-pack early drop chance (same as heirloom)
            grantOnCompletion: true,   // guaranteed by the end of the collection
            isLastItem: true,          // it is one of the set's items: takes a pack of its own, the last one at the latest
            pityPacks: 0               // optional hard pity: guaranteed by this pack number (0 = none)
        }
    }
};

const noItems = { mythic: 0, iconic: 0, legendary: 0, epic: 0 };

// One-click starting points for the Cost Calculator.
// "template" presets are illustrative formats, not records of a specific event.
export const CALC_PRESETS = [
    {
        id: 'godzilla',
        name: 'Godzilla Event',
        tag: 'Past event · Nov 2026',
        description: '35 items, 2 free packs, Dorsal Dagger by the last pack.',
        config: EVENTS.GODZILLA
    },
    {
        id: 'heirloom',
        name: 'Heirloom Shards',
        tag: 'Standard Apex Packs',
        description: '0.045% per pack, guaranteed by pack 500.',
        config: {
            tiers: noItems,
            packCostAC: 100,
            freePacks: 0,
            eventItemsPerPack: 1,
            allowDuplicates: false,
            finalReward: { name: 'Heirloom Shards', chancePercent: 0.045, grantOnCompletion: false, pityPacks: 500 }
        }
    },
    {
        id: 'classic',
        name: 'Classic Collection',
        tag: 'Template',
        description: '24 items at 700 AC, final reward for the full set.',
        config: {
            tiers: { mythic: 0, iconic: 0, legendary: 8, epic: 16 },
            packCostAC: 700,
            freePacks: 2,
            eventItemsPerPack: 1,
            allowDuplicates: false,
            finalReward: { name: 'Collection Reward', chancePercent: 0, grantOnCompletion: true, pityPacks: 0 }
        }
    },
    {
        id: 'themed',
        name: 'Themed Event',
        tag: 'Template · no pity',
        description: 'Duplicates allowed, 0.5% chase item, no guarantee.',
        config: {
            tiers: { mythic: 0, iconic: 0, legendary: 6, epic: 6 },
            packCostAC: 400,
            freePacks: 0,
            eventItemsPerPack: 1,
            allowDuplicates: true,
            finalReward: { name: 'Chase Item', chancePercent: 0.5, grantOnCompletion: false, pityPacks: 0 }
        }
    }
];
