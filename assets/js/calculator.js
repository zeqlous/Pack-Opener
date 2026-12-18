import { ECONOMY, EVENT_TIERS, CALC_PRESETS } from './config.js';
import { exactStats, simulateEvent, buildHistogram, totalItems, rewardChanceBy } from './calcMath.js';
import { SFX } from './sounds.js';

const $ = (id) => document.getElementById(id);
const form = $('calc-form');
const presetGrid = $('calc-presets');
const exactBox = $('calc-exact');
const simBox = $('calc-sim');
const histBox = $('calc-histogram');
const simBtn = $('calc-sim-btn');
const playersInput = $('calc-players');
const simProgress = $('calc-sim-progress');
const simProgressFill = simProgress.querySelector('.meter-fill');
const budgetInput = $('calc-budget');
const budgetResult = $('calc-budget-result');

let currentExact = null;
let lastSim = null;            // { sorted packs } from the latest simulation of the current config

const num = (name, fallback = 0) => {
    const v = parseFloat(form.elements[name].value);
    return Number.isFinite(v) ? v : fallback;
};

function readConfig() {
    const tiers = {};
    EVENT_TIERS.forEach(tier => { tiers[tier] = Math.max(0, Math.floor(num(tier))); });
    return {
        tiers,
        startOwned: Math.max(0, Math.floor(num('startOwned'))),
        packCostAC: Math.max(0, num('packCostAC')),
        freePacks: Math.max(0, Math.floor(num('freePacks'))),
        eventItemsPerPack: Math.max(1, Math.floor(num('eventItemsPerPack', 1))),
        usdPerAC: Math.max(0, num('usdPer1000')) / 1000,
        allowDuplicates: form.elements.allowDuplicates.checked,
        fillerSlots: 0,
        finalReward: {
            name: form.elements.rewardName.value.trim() || 'Final Reward',
            chancePercent: Math.min(100, Math.max(0, num('chancePercent'))),
            pityPacks: Math.max(0, Math.floor(num('pityPacks'))),
            grantOnCompletion: form.elements.grantOnCompletion.checked,
            isLastItem: form.elements.isLastItem.checked
        }
    };
}

function loadPreset(preset) {
    const cfg = preset.config;
    EVENT_TIERS.forEach(tier => { form.elements[tier].value = cfg.tiers[tier] || 0; });
    form.elements.startOwned.value = 0;
    form.elements.packCostAC.value = cfg.packCostAC;
    form.elements.freePacks.value = cfg.freePacks;
    form.elements.eventItemsPerPack.value = cfg.eventItemsPerPack;
    form.elements.usdPer1000.value = (ECONOMY.AC_TO_USD * 1000).toFixed(2);
    form.elements.allowDuplicates.checked = cfg.allowDuplicates;
    form.elements.rewardName.value = cfg.finalReward.name;
    form.elements.chancePercent.value = cfg.finalReward.chancePercent;
    form.elements.pityPacks.value = cfg.finalReward.pityPacks || 0;
    form.elements.grantOnCompletion.checked = cfg.finalReward.grantOnCompletion;
    form.elements.isLastItem.checked = !!cfg.finalReward.isLastItem;
    markActivePreset(preset.id);
    recalc({ keepPreset: true });
}

// ---------- formatting ----------
const fmtNum = (n, digits = 0) => Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '∞';
const fmtPct = (p) => {
    const pct = p * 100;
    if (pct === 0) return '0%';
    if (pct < 0.01) return '<0.01%';
    if (pct > 99.99 && pct < 100) return '>99.99%';
    return `${pct < 10 ? pct.toFixed(2) : pct.toFixed(1)}%`;
};
const usd = (paidPacks, cfg) => paidPacks * cfg.packCostAC * cfg.usdPerAC;
const packsText = (n) => `${fmtNum(n)} ${n === 1 ? 'pack' : 'packs'}`;

function costLine(paidPacks, cfg) {
    if (!Number.isFinite(paidPacks)) return 'No cap: could cost anything';
    const ac = paidPacks * cfg.packCostAC;
    return `${fmtNum(ac)} AC · $${fmtNum(ac * cfg.usdPerAC, 2)}`;
}

function card(label, value, sub = '', accent = '') {
    return `<div class="stat-card ${accent}">
        <div class="stat-label">${label}</div>
        <div class="stat-value">${value}</div>
        ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
    </div>`;
}

function escapeHTML(s) {
    return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- presets ----------
function presetHeadline(cfg) {
    const priced = { ...cfg, usdPerAC: ECONOMY.AC_TO_USD };
    const ex = exactStats(priced);
    if (!ex) return Promise.resolve(simulateEvent(priced, 3000, { chunkSize: 3000 }))
        .then(sim => `Avg ≈ $${fmtNum(usd(sim.paid.mean, priced), 0)} · no cap`);
    if (!ex.obtainable) return Promise.resolve('Reward not obtainable');
    const worst = Number.isFinite(ex.worstPaid) ? `$${fmtNum(usd(ex.worstPaid, priced), 0)}` : 'no cap';
    return Promise.resolve(`Avg $${fmtNum(usd(ex.expPaid, priced), 0)} · worst ${worst}`);
}

function buildPresetCards() {
    presetGrid.innerHTML = '';
    CALC_PRESETS.forEach(preset => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-card';
        btn.dataset.preset = preset.id;
        btn.setAttribute('aria-pressed', 'false');
        btn.innerHTML = `
            <span class="preset-tag"></span>
            <span class="preset-name"></span>
            <span class="preset-desc"></span>
            <span class="preset-cost">Calculating…</span>`;
        btn.querySelector('.preset-tag').textContent = preset.tag;
        btn.querySelector('.preset-name').textContent = preset.name;
        btn.querySelector('.preset-desc').textContent = preset.description;
        presetHeadline(preset.config).then(text => { btn.querySelector('.preset-cost').textContent = text; });
        btn.addEventListener('click', () => { SFX.click(); loadPreset(preset); });
        presetGrid.appendChild(btn);
    });
}

function markActivePreset(id) {
    presetGrid.querySelectorAll('.preset-card').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.preset === id));
    });
}

// ---------- exact math ----------
function renderExact(cfg) {
    const total = totalItems(cfg);
    const reward = escapeHTML(cfg.finalReward.name);
    const rewardPossible = (cfg.finalReward.grantOnCompletion && total > 0) || cfg.finalReward.chancePercent > 0 || cfg.finalReward.pityPacks > 0;

    if (total === 0 && !rewardPossible) {
        exactBox.innerHTML = `<p class="calc-note">Add some items, a drop chance or a pity to calculate.</p>`;
        return null;
    }

    const ex = exactStats(cfg);
    if (!ex) {
        let H = 0;
        for (let i = 1; i <= total; i++) H += 1 / i;
        exactBox.innerHTML = `<p class="calc-note">With duplicates on there's no simple exact answer, so run the simulation below.
            For reference, collecting all ${total} items with random duplicates takes about
            <strong>${fmtNum(total * H, 1)}</strong> item draws on average.</p>`;
        return null;
    }

    if (!ex.obtainable) {
        exactBox.innerHTML =
            card('Packs to finish collection', fmtNum(ex.itemPacks), costLine(ex.collectionPaid, cfg)) +
            `<p class="calc-note">${reward} can't be earned: there's no drop chance, no pity, and it isn't granted for the collection.</p>`;
        return ex;
    }

    let html =
        card(`Average to get ${reward}`, `${fmtNum(ex.expPacks, 1)} packs`, costLine(ex.expPaid, cfg), 'accent') +
        card('Median player', packsText(ex.median), costLine(Math.max(0, ex.median - ex.freePacks), cfg)) +
        card('Unlucky (90th percentile)', packsText(ex.p90), costLine(Math.max(0, ex.p90 - ex.freePacks), cfg)) +
        card('Worst case', Number.isFinite(ex.worst) ? packsText(ex.worst) : 'No cap', costLine(ex.worstPaid, cfg), 'danger');

    if (ex.everything && ex.chance > 0) {
        html += card(`Early ${reward}`, fmtPct(ex.pEarly), `chance it drops before the set is done`);
    }
    if (ex.everything) {
        html += card(`Everything + ${reward}`, `${fmtNum(ex.everything.expPacks, 2)} packs avg`,
            `Avg ${costLine(ex.everything.expPaid, cfg)} · worst ${costLine(ex.everything.worstPaid, cfg)}`);
    }
    exactBox.innerHTML = html;
    return ex;
}

// ---------- budget check ----------
function renderBudget() {
    const cfg = readConfig();
    const budget = Math.max(0, parseFloat(budgetInput.value) || 0);
    const packPrice = cfg.packCostAC * cfg.usdPerAC;
    const paidPacks = packPrice > 0 ? Math.floor(budget / packPrice + 1e-9) : Infinity;
    const packs = paidPacks + cfg.freePacks;
    const reward = escapeHTML(cfg.finalReward.name);

    if (!Number.isFinite(packs)) {
        budgetResult.innerHTML = 'Packs are free with these settings, so any budget gets you everything.';
        return;
    }

    let chance = null;
    if (currentExact?.obtainable) {
        chance = rewardChanceBy(currentExact, packs);
    } else if (lastSim) {
        let lo = 0, hi = lastSim.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (lastSim[mid] <= packs) lo = mid + 1; else hi = mid; }
        chance = lo / lastSim.length;
    }

    const total = totalItems(cfg);
    const remaining = Math.max(0, total - cfg.startOwned);
    const itemsLine = total > 0 && !cfg.allowDuplicates
        ? ` and about <strong>${fmtNum(Math.min(remaining, packs * cfg.eventItemsPerPack))} of ${fmtNum(remaining)}</strong> items`
        : '';
    const chanceLine = chance === null
        ? ` Run the simulation to see your odds of ${reward}.`
        : ` That's a <strong class="${chance >= 0.999 ? 'money-text' : 'reward-text'}">${fmtPct(chance)}</strong> chance of ${reward}.`;

    budgetResult.innerHTML = `<strong>${packsText(packs)}</strong> (${fmtNum(paidPacks)} paid + ${fmtNum(cfg.freePacks)} free)${itemsLine}.${chanceLine}`;
}

// ---------- simulation ----------
let simRunning = false;

async function runSimulation() {
    if (simRunning) return;
    const cfg = readConfig();
    if (totalItems(cfg) === 0 && !(cfg.finalReward.chancePercent > 0 || cfg.finalReward.pityPacks > 0)) return;

    const players = Math.min(200000, Math.max(100, Math.floor(parseFloat(playersInput.value) || 10000)));
    playersInput.value = players;

    simRunning = true;
    simBtn.disabled = true;
    simBtn.textContent = 'Simulating…';
    simProgress.hidden = false;
    simProgressFill.style.width = '0%';

    const result = await simulateEvent(cfg, players, {
        onProgress: (f) => { simProgressFill.style.width = `${f * 100}%`; }
    });

    simRunning = false;
    simBtn.disabled = false;
    simBtn.textContent = 'Simulate';
    simProgress.hidden = true;
    lastSim = result.packsSorted;
    renderSimulation(cfg, result, players);
    renderBudget();
    SFX.reveal('rare');
}

function renderSimulation(cfg, result, players) {
    const { packs, paid, target, capped } = result;
    const goal = target === 'reward' ? escapeHTML(cfg.finalReward.name) : 'the full collection';

    simBox.innerHTML =
        card(`Average of ${fmtNum(players)} players`, `${fmtNum(packs.mean, 1)} packs`, costLine(paid.mean, cfg), 'accent') +
        card('Median', packsText(packs.median), costLine(paid.median, cfg)) +
        card('90th percentile', packsText(packs.p90), costLine(paid.p90, cfg)) +
        card('99th percentile', packsText(packs.p99), costLine(paid.p99, cfg)) +
        card('Luckiest player', packsText(packs.min), costLine(paid.min, cfg), 'lucky') +
        card('Unluckiest player', packsText(packs.max), costLine(paid.max, cfg), 'danger') +
        (capped ? `<p class="calc-note">${capped} players hit the 100,000 pack safety cap.</p>` : '');

    const bins = buildHistogram(result.packsSorted, 40);
    const peak = Math.max(...bins.map(b => b.count));
    histBox.innerHTML = `
        <div class="histogram-title">How many packs players needed for ${goal}</div>
        <div class="histogram-bars" role="img" aria-label="Histogram: most players needed between ${fmtNum(packs.median)} and ${fmtNum(packs.p90)} packs">
            ${bins.map(b => {
                const share = b.count / players;
                const height = b.count === 0 ? 0 : Math.max(2, (b.count / peak) * 100);
                const range = b.from === b.to ? `${b.from}` : `${b.from}–${b.to}`;
                return `<div class="histogram-bar" style="height:${height}%" title="${range} packs: ${fmtNum(b.count)} players (${fmtPct(share)})"></div>`;
            }).join('')}
        </div>
        <div class="histogram-axis"><span>${fmtNum(bins[0].from)}</span><span>${fmtNum(bins[bins.length - 1].to)} packs</span></div>`;
}

function clearSimulation() {
    lastSim = null;
    simBox.innerHTML = `<p class="calc-note">Press Simulate to play the event out with thousands of virtual players.</p>`;
    histBox.innerHTML = '';
}

function recalc({ keepPreset = false } = {}) {
    if (!keepPreset) markActivePreset(null);
    currentExact = renderExact(readConfig());
    clearSimulation();
    renderBudget();
}

form.addEventListener('input', () => recalc());
form.addEventListener('submit', (e) => e.preventDefault());
budgetInput.addEventListener('input', renderBudget);
simBtn.addEventListener('click', runSimulation);

buildPresetCards();
loadPreset(CALC_PRESETS[0]);
