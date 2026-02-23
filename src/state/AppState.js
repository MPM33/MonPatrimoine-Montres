/**
 * AppState.js — État centralisé branché sur Supabase
 *
 * Changements vs version localStorage :
 *   - Toutes les mutations écrivent dans Supabase ET recalculent localement
 *   - Pattern Observer inchangé : onChange(callback)
 */

import { computePortfolio }                                         from '../engine/engine.js';
import { fetchWatches, insertWatch, deleteWatch, updateBlockchain,
         insertAnalysis, fetchSettings, upsertSettings }            from '../lib/db.js';
import { deterministicHash }                                        from '../engine/engine.js';

let _userId    = null;
let _raw       = [];
let _portfolio = null;
let _settings  = {};
const _listeners = new Set();

function _notify()    { for (const cb of _listeners) cb(_portfolio); }
function _recompute() { _portfolio = computePortfolio(_raw); }

export const AppState = {

  onChange(cb) {
    _listeners.add(cb);
    return () => _listeners.delete(cb);
  },

  async initFromSupabase(userId) {
    _userId = userId;
    const [watchesResult, settingsResult] = await Promise.all([
      fetchWatches(userId),
      fetchSettings(userId),
    ]);
    _raw      = watchesResult.data  ?? [];
    _settings = settingsResult.data ?? {};
    _recompute();
    _notify();
  },

  clear() {
    _userId    = null;
    _raw       = [];
    _portfolio = computePortfolio([]);
    _settings  = {};
    _notify();
  },

  getPortfolio() { return _portfolio; },
  getWatches()   { return _portfolio?.watches ?? []; },
  getUserId()    { return _userId; },
  getSettings()  { return _settings; },

  async addWatch(watchData) {
    if (!_userId) return { error: 'Non connecté' };
    const { data, error } = await insertWatch(_userId, watchData);
    if (error) return { error };
    _raw = [..._raw, data];
    _recompute(); _notify();
    return { data };
  },

  async removeWatch(id) {
    if (!_userId) return { error: 'Non connecté' };
    const { error } = await deleteWatch(id);
    if (error) return { error };
    _raw = _raw.filter(w => w.id !== id);
    _recompute(); _notify();
    return { error: null };
  },

  async toggleBlockchain(id) {
    if (!_userId) return { error: 'Non connecté' };
    const watch = _raw.find(w => w.id === id);
    if (!watch) return { error: 'Montre introuvable' };
    const newValue = !watch.blockchain;
    const hash     = newValue ? deterministicHash(`${id}:${watch.name}:${watch.ref}`) : null;
    const { error } = await updateBlockchain(id, newValue, hash);
    if (error) return { error };
    _raw = _raw.map(w => w.id === id ? { ...w, blockchain: newValue, blockchainHash: hash } : w);
    _recompute(); _notify();
    return { error: null };
  },

  async saveAnalysis(analysisData) {
    if (!_userId) return { error: 'Non connecté' };
    return await insertAnalysis(_userId, analysisData);
  },

  async updateSettings(changes) {
    if (!_userId) return { error: 'Non connecté' };
    const { error } = await upsertSettings(_userId, changes);
    if (error) return { error };
    _settings = { ..._settings, ...changes };
    return { error: null };
  },
};
