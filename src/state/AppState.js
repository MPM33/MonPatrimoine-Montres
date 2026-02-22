/**
 * AppState.js — État centralisé de l'application
 *
 * Responsabilités :
 *   - Source unique de vérité pour les données montres + utilisateur
 *   - Persistance automatique localStorage (données 100% locales, conformité RGPD)
 *   - Notification des changements via callbacks (pas d'import circulaire avec renderers)
 *
 * Pattern : Observer simplifié
 *   AppState.onChange(callback) → appelé après chaque mutation
 *   Les renderers s'abonnent, AppState ne les connaît pas.
 */

import { computePortfolio } from '../engine/engine.js';

// ─── DONNÉES PAR DÉFAUT ───────────────────────────────────────────────────────
export const DEFAULT_WATCHES = [
  { id:1, name:"Rolex Submariner",         ref:"Réf. 124060 · Acier · 2022",            ebay_median:9200,  ebay_min:8400,  ebay_max:10800, ebay_sales:38, chrono_median:12500, discount_rate:0.30, purchase_price:9500,  blockchain:true  },
  { id:2, name:"Omega Speedmaster",        ref:"Réf. 310.30.42 · Professionnel · 2021",  ebay_median:5800,  ebay_min:5200,  ebay_max:7200,  ebay_sales:22, chrono_median:7800,  discount_rate:0.28, purchase_price:6200,  blockchain:true  },
  { id:3, name:"Patek Philippe Calatrava", ref:"Réf. 5227G · Or blanc · 2018",           ebay_median:28000, ebay_min:22000, ebay_max:38000, ebay_sales:6,  chrono_median:35000, discount_rate:0.25, purchase_price:32000, blockchain:false },
  { id:4, name:"Tudor Black Bay",          ref:"Réf. 79230B · Bronze · 2023",            ebay_median:3100,  ebay_min:2600,  ebay_max:4200,  ebay_sales:14, chrono_median:4000,  discount_rate:0.30, purchase_price:3800,  blockchain:false },
  { id:5, name:"IWC Pilot's Watch",        ref:"Réf. IW327001 · Mark XVIII · 2020",      ebay_median:3900,  ebay_min:3200,  ebay_max:4800,  ebay_sales:9,  chrono_median:5200,  discount_rate:0.30, purchase_price:4900,  blockchain:true  },
];

const STORAGE_KEY = 'mpm:watches';
const USER_KEY    = 'mpm:user';

// ─── STATE INTERNE ────────────────────────────────────────────────────────────
let _raw       = [];
let _portfolio = null;
let _user      = null;
let _nextId    = 100;
const _listeners = new Set();

// ─── PERSISTANCE ──────────────────────────────────────────────────────────────
function _save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_raw)); }
  catch (e) { console.warn('[AppState] localStorage indisponible', e); }
}

function _loadWatches() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        _nextId = Math.max(...parsed.map(w => w.id), 99) + 1;
        return parsed;
      }
    }
  } catch (e) { console.warn('[AppState] Erreur lecture watches', e); }
  return null;
}

function _loadUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
function _notify() {
  for (const cb of _listeners) cb(_portfolio);
}

// ─── RECALCUL ─────────────────────────────────────────────────────────────────
function _recompute() {
  _portfolio = computePortfolio(_raw);
}

// ─── API PUBLIQUE ─────────────────────────────────────────────────────────────
export const AppState = {

  // ── Initialisation ──────────────────────────────────────────────────────────
  init() {
    _raw  = _loadWatches() ?? [...DEFAULT_WATCHES];
    _user = _loadUser();
    _recompute();
    return this;
  },

  // ── Abonnement aux changements (pattern Observer) ───────────────────────────
  // Évite les imports circulaires : AppState ne connaît pas les renderers.
  onChange(callback) {
    _listeners.add(callback);
    return () => _listeners.delete(callback); // retourne une fonction de désinscription
  },

  // ── Lecture ─────────────────────────────────────────────────────────────────
  getPortfolio()  { return _portfolio; },
  getWatches()    { return _portfolio?.watches ?? []; },
  getUser()       { return _user; },
  isLoggedIn()    { return _user !== null; },

  // ── Auth ─────────────────────────────────────────────────────────────────────
  login(name, email) {
    _user = { name, email, loginAt: new Date().toISOString() };
    try { localStorage.setItem(USER_KEY, JSON.stringify(_user)); } catch (e) {}
  },

  logout() {
    _user = null;
    try { localStorage.removeItem(USER_KEY); } catch (e) {}
  },

  // ── Mutations ────────────────────────────────────────────────────────────────
  addWatch(data) {
    const w = { ...data, id: _nextId++ };
    _raw = [..._raw, w];
    _recompute(); _save(); _notify();
    return w;
  },

  removeWatch(id) {
    _raw = _raw.filter(w => w.id !== id);
    _recompute(); _save(); _notify();
  },

  updateWatch(id, changes) {
    _raw = _raw.map(w => w.id === id ? { ...w, ...changes } : w);
    _recompute(); _save(); _notify();
    return _raw.find(w => w.id === id);
  },

  toggleBlockchain(id) {
    const watch = _raw.find(w => w.id === id);
    if (!watch) return;
    return this.updateWatch(id, { blockchain: !watch.blockchain });
  },

  resetToDefaults() {
    _raw = [...DEFAULT_WATCHES];
    _nextId = 100;
    _recompute(); _save(); _notify();
  },

  // ── RGPD : droit à l'effacement ─────────────────────────────────────────────
  clearAllData() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (e) {}
    _user = null;
    this.resetToDefaults();
  },
};
