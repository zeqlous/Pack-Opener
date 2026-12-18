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
const customBox = $('calc-custom');
const simSection = $('calc-simulation');
const CUSTOM_ID = 'custom';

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
    syncForm();
    markActivePreset(preset.id);
    recalc({ keepPreset: true });
}

// "Takes its own pack" only means something when the collection guarantees the reward
function syncForm() {
    form.elements.isLastItem.disabled = !form.elements.grantOnCompletion.checked;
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
// Whole dollars are easier to read; small prices keep their cents
const money = (dollars) => Number.isFinite(dollars) ? `$${fmtNum(dollars, dollars > 0 && dollars < 10 ? 2 : 0)}` : 'No limit';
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
        .then(sim => `About ${money(usd(sim.paid.mean, priced))}`);
    if (!ex.obtainable) return Promise.resolve('Reward not obtainable');
    const avg = money(usd(ex.expPaid, priced));
    if (!Number.isFinite(ex.worstPaid)) return Promise.resolve(`About ${avg}, no limit`);
    const max = money(usd(ex.worstPaid, priced));
    return Promise.resolve(avg === max ? `Costs ${max}` : `About ${avg}, ${max} at most`);
}

function buildPresetCards() {
    presetGrid.innerHTML = '';
    const custom = { id: CUSTOM_ID, name: 'Your own event', tag: 'Custom', description: 'Start from the event you picked and change anything.' };
    [...CALC_PRESETS, custom].forEach(preset => {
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
        if (preset.id === CUSTOM_ID) {
            btn.querySelector('.preset-cost').textContent = 'Enter your numbers';
            btn.addEventListener('click', () => {
                SFX.click();
                markActivePreset(CUSTOM_ID);
                customBox.open = true;
                form.elements.mythic.focus();
            });
        } else {
            presetHeadline(preset.config).then(text => { btn.querySelector('.preset-cost').textContent = text; });
            btn.addEventListener('click', () => { SFX.click(); loadPreset(preset); });
        }
        presetGrid.appendChild(btn);
    });
}

function markActivePreset(id) {
    presetGrid.querySelectorAll('.preset-card').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.preset === id));
    });
}

// ---------- the answer ----------
const note = (html) => `<p class="calc-note">${html}</p>`;

function costTile(label, paidPacks, cfg, sub, accent = '') {
    return `<div class="cost-tile ${accent}">
        <dt>${label}</dt>
        <dd><strong>${money(usd(paidPacks, cfg))}</strong><span>${sub}</span></dd>
    </div>`;
}

// One sentence on what to expect
function plainAnswer(ex, cfg, reward) {
    if (!Number.isFinite(ex.worst)) {
        return `It's <strong>never guaranteed</strong>, so there's no limit on what you could spend.`;
    }
    const max = money(usd(ex.worstPaid, cfg));
    const fullPrice = ex.dist[ex.dist.length - 1].prob;
    if (fullPrice > 0.99999) return `Everyone pays the same: you get it in the last pack.`;
    if (fullPrice >= 0.5) return `<strong>${fmtPct(fullPrice)}</strong> of players have to pay the full ${max}. The rest get it sooner.`;
    return `You'll never pay more than <strong>${max}</strong>. By then ${reward} is guaranteed.`;
}

function renderExact(cfg) {
    const total = totalItems(cfg);
    const reward = escapeHTML(cfg.finalReward.name);
    const rewardPossible = (cfg.finalReward.grantOnCompletion && total > 0) || cfg.finalReward.chancePercent > 0 || cfg.finalReward.pityPacks > 0;

    if (total === 0 && !rewardPossible) {
        exactBox.innerHTML = note('Add some items or a reward chance under <strong>Change the details</strong> to see a price.');
        return null;
    }

    const ex = exactStats(cfg);
    if (!ex) {
        exactBox.innerHTML = note(`When items can repeat, there's no exact price for ${reward}. Press <strong>Simulate</strong> below to get a close estimate.`);
        simSection.open = true;
        return null;
    }

    if (!ex.obtainable) {
        exactBox.innerHTML = note(`With these details ${reward} can't be earned: it has no chance to drop and nothing guarantees it.
            Collecting every item takes ${packsText(ex.itemPacks)} and costs <strong>${money(usd(ex.collectionPaid, cfg))}</strong>.`);
        return ex;
    }

    const paid = (packs) => Math.max(0, packs - ex.freePacks);
    const capped = Number.isFinite(ex.worst);
    const facts = [];
    if (ex.everything && ex.everything.expPaid - ex.expPaid > 0.005) {
        facts.push(`Every item plus ${reward}: <strong>${money(usd(ex.everything.expPaid, cfg))}</strong>${ex.everything.worstPaid - ex.everything.expPaid > 0.005 ? ` on average, ${money(usd(ex.everything.worstPaid, cfg))} at most` : ''}`);
    }

    exactBox.innerHTML = `
        <p class="answer-lead">On average, <strong>${reward}</strong> costs</p>
        <p class="answer-price">${money(usd(ex.expPaid, cfg))}</p>
        <p class="answer-sub">${fmtNum(ex.expPacks, Number.isInteger(ex.expPacks) ? 0 : 1)} packs · ${fmtNum(ex.expPaid * cfg.packCostAC)} AC</p>
        <p class="answer-plain">${plainAnswer(ex, cfg, reward)}</p>
        <dl class="cost-tiles">
            ${costTile('Typical', paid(ex.median), cfg, 'Half pay this or less')}
            ${costTile('Unlucky', paid(ex.p90), cfg, '9 in 10 pay this or less')}
            ${costTile('The most', ex.worstPaid, cfg, capped ? `Guaranteed by pack ${fmtNum(ex.worst)}` : 'Nothing guarantees it', 'danger')}
        </dl>
        ${facts.length ? `<ul class="answer-facts">${facts.map(f => `<li>${f}</li>`).join('')}</ul>` : ''}`;
    return ex;
}

// ---------- budget check ----------
function verdict(chance) {
    if (chance >= 0.99999) return ['Guaranteed', 'good'];
    if (chance >= 0.5) return ['Likely', 'good'];
    if (chance >= 0.1) return ['Unlikely', 'warn'];
    return chance > 0 ? ['Very unlikely', 'bad'] : ['Not enough', 'bad'];
}

function renderBudget() {
    const cfg = readConfig();
    const budget = Math.max(0, parseFloat(budgetInput.value) || 0);
    const packPrice = cfg.packCostAC * cfg.usdPerAC;
    const paidPacks = packPrice > 0 ? Math.floor(budget / packPrice + 1e-9) : Infinity;
    const packs = paidPacks + cfg.freePacks;
    const reward = escapeHTML(cfg.finalReward.name);

    document.querySelectorAll('#calc-budget-quick [data-budget]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.budget) === budget));
    });

    if (!Number.isFinite(packs)) {
        budgetResult.innerHTML = note('Packs cost nothing with these details, so any budget works.');
        return;
    }

    let chance = null;
    if (currentExact) {
        chance = rewardChanceBy(currentExact, packs);
    } else if (lastSim) {
        let lo = 0, hi = lastSim.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (lastSim[mid] <= packs) lo = mid + 1; else hi = mid; }
        chance = lo / lastSim.length;
    }

    const remaining = Math.max(0, totalItems(cfg) - cfg.startOwned);
    const lines = [`Opens <strong>${packsText(packs)}</strong>${cfg.freePacks ? ` (${fmtNum(paidPacks)} paid + ${fmtNum(cfg.freePacks)} free)` : ''}`];
    if (remaining > 0 && !cfg.allowDuplicates) {
        const got = Math.min(remaining, packs * cfg.eventItemsPerPack);
        lines.push(got === remaining
            ? `Gets you <strong>all ${fmtNum(remaining)}</strong> other event items`
            : `Gets you about <strong>${fmtNum(got)} of ${fmtNum(remaining)}</strong> event items`);
    }
    if (currentExact?.obtainable && chance < 0.99999) {
        lines.push(Number.isFinite(currentExact.worstPaid)
            ? `To be sure of ${reward}, plan for <strong>${money(usd(currentExact.worstPaid, cfg))}</strong>`
            : `No budget guarantees ${reward}`);
    }

    let headline = note(`Run the simulation below to see your chance of ${reward}.`);
    if (currentExact && !currentExact.obtainable) {
        headline = note(`${reward} can't be earned with these details.`);
    } else if (chance !== null) {
        const [word, tone] = verdict(chance);
        headline = `<div class="budget-chance ${tone}">
                <span class="budget-percent">${chance >= 0.99999 ? '100%' : fmtPct(chance)}</span>
                <span class="budget-words"><strong>${word}</strong>to get ${reward}</span>
            </div>
            <div class="meter-track" aria-hidden="true"><div class="meter-fill budget-fill ${tone}" style="width:${chance * 100}%"></div></div>`;
    }
    budgetResult.innerHTML = `${headline}<ul class="answer-facts">${lines.map(l => `<li>${l}</li>`).join('')}</ul>`;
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
        card(`Average of ${fmtNum(players)}`, `${fmtNum(packs.mean, 1)} packs`, costLine(paid.mean, cfg), 'accent') +
        card('Typical player', packsText(packs.median), costLine(paid.median, cfg)) +
        card('9 in 10 need at most', packsText(packs.p90), costLine(paid.p90, cfg)) +
        card('99 in 100 need at most', packsText(packs.p99), costLine(paid.p99, cfg)) +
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
    simBox.innerHTML = `<p class="calc-note">Press Simulate and each virtual player opens packs until they get the reward.</p>`;
    histBox.innerHTML = '';
}

function recalc({ keepPreset = false } = {}) {
    if (!keepPreset) markActivePreset(CUSTOM_ID);
    currentExact = renderExact(readConfig());
    clearSimulation();
    renderBudget();
}

form.addEventListener('input', () => { syncForm(); recalc(); });
form.addEventListener('submit', (e) => e.preventDefault());
budgetInput.addEventListener('input', renderBudget);
$('calc-budget-quick').addEventListener('click', (e) => {
    const amount = e.target.closest('[data-budget]')?.dataset.budget;
    if (!amount) return;
    budgetInput.value = amount;
    renderBudget();
    SFX.click();
});
simBtn.addEventListener('click', runSimulation);

buildPresetCards();
loadPreset(CALC_PRESETS[0]);
