import { buildEventItems, createEventState, openEventPack } from './eventSystem.js';

const MAX_PACKS_PER_PLAYER = 100000;

export function totalItems(cfg) {
    return Object.values(cfg.tiers || {}).reduce((sum, n) => sum + Math.max(0, Math.floor(n || 0)), 0);
}

// Smallest j with P(Geometric(p) <= j) >= q
function geometricQuantile(p, q) {
    if (p >= 1) return 1;
    return Math.max(1, Math.ceil(Math.log(1 - q) / Math.log(1 - p)));
}

function distQuantile(dist, q) {
    let acc = 0;
    for (const { packs, prob } of dist) {
        acc += prob;
        if (acc >= q - 1e-12) return packs;
    }
    return dist.length ? dist[dist.length - 1].packs : 0;
}

/*
 * Exact odds for a no-duplicate event.
 * Each pack: with chance p it is a reward-only pack, otherwise it gives k new items.
 * The reward is guaranteed at the first of:
 *   - the pack that completes the collection (if grantOnCompletion and there are items),
 *     or the pack after it if the reward is the set's own last item (isLastItem)
 *   - the hard pity pack (if pityPacks > 0)
 * Returns null when duplicates are on (no closed form here; use the simulation).
 */
export function exactStats(cfg) {
    const total = totalItems(cfg);
    // With duplicates, completion time has no closed form; the reward is still exact
    // when it doesn't depend on completing the set
    const grantTiedToSet = !!cfg.finalReward?.grantOnCompletion && total > 0;
    if (cfg.allowDuplicates && grantTiedToSet) return null;
    if (cfg.allowDuplicates) {
        const stats = exactStats({ ...cfg, allowDuplicates: false, tiers: {}, startOwned: 0 });
        return stats.obtainable ? stats : null;
    }

    const remaining = Math.max(0, total - Math.max(0, Math.floor(cfg.startOwned || 0)));
    const k = Math.max(1, Math.floor(cfg.eventItemsPerPack || 1));
    const m = Math.ceil(remaining / k);                 // item packs needed to finish the collection
    const p = Math.min(1, Math.max(0, (cfg.finalReward?.chancePercent || 0) / 100));
    const free = Math.max(0, Math.floor(cfg.freePacks || 0));
    const grant = !!cfg.finalReward?.grantOnCompletion && total > 0;
    const pity = Math.max(0, Math.floor(cfg.finalReward?.pityPacks || 0));
    const paidOf = (packs) => Math.max(0, packs - free);

    // Pack by which the reward is guaranteed (Infinity = never guaranteed)
    const ownPack = grant && !!cfg.finalReward.isLastItem;
    const cap = Math.min(grant ? m + (ownPack ? 1 : 0) : Infinity, pity > 0 ? pity : Infinity);

    // Owning everything: a reward that arrives as its own pack (roll or pity) costs one extra pack
    let everything = null;
    if (grant && m > 0) {
        const pSeparate = ownPack || (pity > 0 && pity <= m) ? 1 : 1 - Math.pow(1 - p, m);
        const dist = [{ packs: m, prob: 1 - pSeparate }, { packs: m + 1, prob: pSeparate }].filter(d => d.prob > 0);
        everything = {
            expPacks: dist.reduce((s, d) => s + d.packs * d.prob, 0),
            expPaid: dist.reduce((s, d) => s + paidOf(d.packs) * d.prob, 0),
            worstPaid: paidOf(pSeparate > 0 ? m + 1 : m)
        };
    }
    const pEarly = grant && m > 0 ? (pity > 0 && pity <= m ? 1 : 1 - Math.pow(1 - p, m)) : 0;

    const base = { totalItems: total, remaining, itemsPerPack: k, itemPacks: m, chance: p, freePacks: free, pity, pEarly, everything, collectionPaid: paidOf(m) };

    if (!Number.isFinite(cap) && p === 0) {
        return { ...base, obtainable: false };
    }

    if (!Number.isFinite(cap)) {
        // Pure geometric: no guarantee
        return {
            ...base,
            obtainable: true,
            expPacks: 1 / p,
            expPaid: Math.pow(1 - p, free) / p,
            median: geometricQuantile(p, 0.5),
            p90: geometricQuantile(p, 0.9),
            p99: geometricQuantile(p, 0.99),
            worst: Infinity,
            worstPaid: Infinity,
            dist: null
        };
    }

    // Guaranteed by pack `cap`
    const dist = [];
    if (cap === 0) {
        dist.push({ packs: 0, prob: 1 });
    } else {
        for (let j = 1; j <= cap; j++) {
            const prob = j < cap ? Math.pow(1 - p, j - 1) * p : Math.pow(1 - p, cap - 1);
            if (prob > 0) dist.push({ packs: j, prob });
        }
    }
    return {
        ...base,
        obtainable: true,
        expPacks: dist.reduce((s, d) => s + d.packs * d.prob, 0),
        expPaid: dist.reduce((s, d) => s + paidOf(d.packs) * d.prob, 0),
        median: distQuantile(dist, 0.5),
        p90: distQuantile(dist, 0.9),
        p99: distQuantile(dist, 0.99),
        worst: cap,
        worstPaid: paidOf(cap),
        dist
    };
}

// Probability of having the reward after opening `packs` packs (exact stats only)
export function rewardChanceBy(stats, packs) {
    if (!stats?.obtainable) return 0;
    if (!stats.dist) return 1 - Math.pow(1 - stats.chance, Math.max(0, packs));
    let acc = 0;
    for (const d of stats.dist) {
        if (d.packs > packs) break;
        acc += d.prob;
    }
    return Math.min(1, acc);
}

function summarize(sortedValues) {
    const n = sortedValues.length;
    if (n === 0) return null;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += sortedValues[i];
    const at = (q) => sortedValues[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))];
    return { mean: sum / n, median: at(0.5), p90: at(0.9), p99: at(0.99), min: sortedValues[0], max: sortedValues[n - 1] };
}

// Plays one player until they have the reward (or the full collection if the reward is unobtainable)
function simulatePlayer(cfg, items, rng, target) {
    const state = createEventState(cfg, items);
    const done = () => target === 'reward' ? state.rewardObtained : state.owned.size === items.length;
    while (!done() && state.packsOpened < MAX_PACKS_PER_PLAYER) {
        openEventPack(state, cfg, rng);
    }
    return state.packsOpened;
}

/*
 * Monte Carlo over many players. Runs in chunks so the page stays responsive.
 * Resolves to { target, packs: summary, paid: summary, packsSorted, capped }.
 */
export function simulateEvent(cfg, players, { rng = Math.random, chunkSize = 2000, onProgress } = {}) {
    const simCfg = { ...cfg, fillerSlots: 0 };     // filler slots don't affect cost
    const items = buildEventItems(simCfg);
    const rewardPossible = (!!cfg.finalReward?.grantOnCompletion && items.length > 0)
        || (cfg.finalReward?.chancePercent || 0) > 0
        || (cfg.finalReward?.pityPacks || 0) > 0;
    const target = rewardPossible ? 'reward' : 'collection';
    const free = Math.max(0, Math.floor(cfg.freePacks || 0));
    const packs = new Float64Array(players);
    let capped = 0;

    return new Promise(resolve => {
        let i = 0;
        const step = () => {
            const end = Math.min(players, i + chunkSize);
            for (; i < end; i++) {
                packs[i] = simulatePlayer(simCfg, items, rng, target);
                if (packs[i] >= MAX_PACKS_PER_PLAYER) capped++;
            }
            if (onProgress) onProgress(i / players);
            if (i < players) {
                setTimeout(step, 0);
            } else {
                packs.sort();
                const paid = packs.map(v => Math.max(0, v - free));
                resolve({ target, packs: summarize(packs), paid: summarize(paid), packsSorted: packs, capped });
            }
        };
        step();
    });
}

// Groups sorted pack counts into at most maxBins bars
export function buildHistogram(sortedValues, maxBins = 40) {
    const n = sortedValues.length;
    if (n === 0) return [];
    const min = sortedValues[0];
    const max = sortedValues[n - 1];
    const span = max - min + 1;
    const width = Math.max(1, Math.ceil(span / maxBins));
    const bins = [];
    for (let start = min; start <= max; start += width) {
        bins.push({ from: start, to: start + width - 1, count: 0 });
    }
    for (let i = 0; i < n; i++) {
        bins[Math.floor((sortedValues[i] - min) / width)].count++;
    }
    return bins;
}
