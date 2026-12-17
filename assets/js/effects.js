// Visual celebration effects: confetti, screen flash, shake and banners.
// Soft by default; hyper mode turns everything up.
import { SETTINGS } from './settings.js';

const layer = document.getElementById('fx-layer');
const flash = document.getElementById('fx-flash');
const banner = document.getElementById('fx-banner');

const COLORS = {
    common: ['#ffffff', '#9aa0a6'],
    rare: ['#3d8bff', '#9cc4ff'],
    epic: ['#b93cfe', '#e0a8ff'],
    legendary: ['#ffd700', '#ffa500', '#fff1a8'],
    iconic: ['#ff8a2b', '#ffc38f', '#ffd700'],
    mythic: ['#ff3d6e', '#ff9fb8', '#ffd700'],
    heirloom: ['#da292a', '#ff4d4d', '#ffd700'],
    reward: ['#da292a', '#ffd700', '#ffffff']
};

const RANK = { common: 0, rare: 1, epic: 2, legendary: 3, iconic: 4, mythic: 5, heirloom: 6, reward: 6 };

const BANNER_TEXT = {
    epic: 'EPIC!',
    legendary: 'LEGENDARY!!',
    iconic: 'ICONIC!!',
    mythic: 'MYTHIC!!!',
    heirloom: 'JACKPOT!!!',
    reward: 'JACKPOT!!!'
};

export function confetti(tier, originEl) {
    if (!SETTINGS.animationsEnabled) return;
    const rank = RANK[tier] ?? 0;
    const hyper = SETTINGS.hyperMode;
    if (!hyper && rank === 0) return; // commons don't earn a party in soft mode

    const base = [0, 24, 50, 80, 110, 140, 160][rank];
    const count = hyper ? base * 2 + 30 : base;
    const colors = COLORS[tier] || COLORS.common;
    const rect = originEl.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    const power = hyper ? 1.6 : 1;

    for (let i = 0; i < count; i++) {
        const particle = document.createElement('div');
        particle.className = 'confetti-particle';
        if (Math.random() < 0.35) particle.classList.add('strip');
        particle.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        particle.style.left = `${originX}px`;
        particle.style.top = `${originY}px`;
        particle.style.setProperty('--targetX', `${(Math.random() - 0.5) * 520 * power}px`);
        particle.style.setProperty('--targetY', `${-(260 + Math.random() * 420) * power}px`);
        particle.style.setProperty('--targetRotate', `${360 + Math.random() * 720}deg`);
        particle.style.animationDelay = `${Math.random() * 0.12}s`;
        layer.appendChild(particle);
        setTimeout(() => particle.remove(), 2200);
    }
}

function screenFlash(tier) {
    const color = (COLORS[tier] || COLORS.common)[0];
    flash.style.setProperty('--flash-color', color);
    flash.classList.remove('active');
    void flash.offsetWidth;
    flash.classList.add('active');
}

function shake(strength) {
    document.body.style.setProperty('--shake', `${strength}px`);
    document.body.classList.remove('shaking');
    void document.body.offsetWidth;
    document.body.classList.add('shaking');
    setTimeout(() => document.body.classList.remove('shaking'), 600);
}

function showBanner(tier) {
    banner.textContent = BANNER_TEXT[tier];
    banner.dataset.tier = tier;
    banner.classList.remove('active');
    void banner.offsetWidth;
    banner.classList.add('active');
}

// Full celebration for a pack result
export function celebrate(tier, originEl) {
    confetti(tier, originEl);
    if (!SETTINGS.animationsEnabled) return;
    const rank = RANK[tier] ?? 0;

    if (SETTINGS.hyperMode) {
        if (rank >= 2) showBanner(tier);
        if (rank >= 3) { screenFlash(tier); shake(rank >= 4 ? 14 : 8); }
        if (rank >= 4) setTimeout(() => confetti(tier, originEl), 450);
    } else if (rank >= 4) {
        screenFlash(tier);
    }
}
