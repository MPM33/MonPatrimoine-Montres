/**
 * db.js — Opérations base de données Supabase
 *
 * Toutes les requêtes SQL passent par ici.
 * AppState appelle ces fonctions — jamais le reste de l'app.
 *
 * Conventions :
 *   - Toutes les fonctions retournent { data, error }
 *   - Les erreurs sont loggées ici, jamais silencieuses
 *   - Les données retournées matchent exactement le format attendu par engine.js
 */

import { supabase } from './supabase.js';

// ─── WATCHES ──────────────────────────────────────────────────────────────────

/**
 * fetchWatches(userId) → { data: rawWatches[], error }
 *
 * Charge toutes les montres d'un utilisateur avec leurs dernières données marché.
 * Fait une jointure watches ↔ watch_market_data pour reconstruire le format
 * attendu par engine.js (un objet plat par montre).
 */
export async function fetchWatches(userId) {
  const { data, error } = await supabase
    .from('watches')
    .select(`
      id,
      brand,
      model,
      reference,
      serial_number,
      purchase_price,
      created_at,
      watch_market_data (
        ebay_median,
        ebay_min,
        ebay_max,
        ebay_sales,
        chrono_median,
        discount_rate,
        blockchain,
        blockchain_hash,
        recorded_at
      )
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('[db] fetchWatches error:', error);
    return { data: null, error };
  }

  // Transformer en format plat pour engine.js
  const rawWatches = data.map(w => {
    // Prendre les données marché les plus récentes
    const market = w.watch_market_data?.sort(
      (a, b) => new Date(b.recorded_at) - new Date(a.recorded_at)
    )[0] ?? {};

    return {
      id:             w.id,
      name:           `${w.brand} ${w.model}`,
      ref:            w.reference ?? '—',
      serial_number:  w.serial_number,
      purchase_price: Number(w.purchase_price ?? 0),
      ebay_median:    market.ebay_median    ?? 0,
      ebay_min:       market.ebay_min       ?? 0,
      ebay_max:       market.ebay_max       ?? 0,
      ebay_sales:     market.ebay_sales     ?? 0,
      chrono_median:  market.chrono_median  ?? 0,
      discount_rate:  Number(market.discount_rate ?? 0.30),
      blockchain:     market.blockchain     ?? false,
      blockchainHash: market.blockchain_hash ?? null,
      _watchId:       w.id, // Garder l'UUID Supabase
    };
  });

  return { data: rawWatches, error: null };
}

/**
 * insertWatch(userId, watchData) → { data: watch, error }
 */
export async function insertWatch(userId, watchData) {
  // 1. Insérer la montre
  const { data: watch, error: watchError } = await supabase
    .from('watches')
    .insert({
      user_id:        userId,
      brand:          watchData.name.split(' ')[0],
      model:          watchData.name.split(' ').slice(1).join(' ') || watchData.name,
      reference:      watchData.ref,
      purchase_price: watchData.purchase_price || null,
    })
    .select()
    .single();

  if (watchError) {
    console.error('[db] insertWatch error:', watchError);
    return { data: null, error: watchError };
  }

  // 2. Insérer les données marché associées
  const { error: marketError } = await supabase
    .from('watch_market_data')
    .insert({
      watch_id:       watch.id,
      source:         'manual',
      estimated_price: watchData.ebay_median,
      currency:       'EUR',
      ebay_median:    watchData.ebay_median,
      ebay_min:       watchData.ebay_min,
      ebay_max:       watchData.ebay_max,
      ebay_sales:     watchData.ebay_sales,
      chrono_median:  watchData.chrono_median,
      discount_rate:  watchData.discount_rate,
      blockchain:     watchData.blockchain ?? false,
      method:         'ebay_chrono24_weighted',
    });

  if (marketError) {
    console.error('[db] insertMarketData error:', marketError);
    // Rollback la montre si les données marché échouent
    await supabase.from('watches').delete().eq('id', watch.id);
    return { data: null, error: marketError };
  }

  // 3. Insérer dans l'historique
  await supabase.from('watch_market_history').insert({
    watch_id:     watch.id,
    market_value: watchData.ebay_median,
    confidence:   Math.min(1, (watchData.ebay_sales ?? 0) / 20),
  });

  return { data: { ...watchData, id: watch.id }, error: null };
}

/**
 * deleteWatch(watchId) → { error }
 */
export async function deleteWatch(watchId) {
  const { error } = await supabase
    .from('watches')
    .delete()
    .eq('id', watchId);

  if (error) console.error('[db] deleteWatch error:', error);
  return { error };
}

/**
 * updateBlockchain(watchId, enabled) → { error }
 *
 * Met à jour le statut blockchain dans watch_market_data (dernière entrée).
 */
export async function updateBlockchain(watchId, enabled, hash = null) {
  // Trouver la dernière entrée market_data pour cette montre
  const { data: latest, error: fetchError } = await supabase
    .from('watch_market_data')
    .select('id')
    .eq('watch_id', watchId)
    .order('recorded_at', { ascending: false })
    .limit(1)
    .single();

  if (fetchError) {
    console.error('[db] updateBlockchain fetch error:', fetchError);
    return { error: fetchError };
  }

  const { error } = await supabase
    .from('watch_market_data')
    .update({ blockchain: enabled, blockchain_hash: hash })
    .eq('id', latest.id);

  if (error) console.error('[db] updateBlockchain update error:', error);
  return { error };
}

// ─── ANALYSES ─────────────────────────────────────────────────────────────────

/**
 * insertAnalysis(userId, analysisData) → { data, error }
 */
export async function insertAnalysis(userId, analysisData) {
  const { data, error } = await supabase
    .from('analyses')
    .insert({
      user_id:            userId,
      watch_id:           analysisData.watch_id ?? null,
      name:               analysisData.name,
      ref:                analysisData.ref,
      ebay_median:        analysisData.ebay_median,
      ebay_min:           analysisData.ebay_min,
      ebay_max:           analysisData.ebay_max,
      ebay_sales:         analysisData.ebay_sales,
      chrono_median:      analysisData.chrono_median,
      discount_rate:      analysisData.discount_rate,
      purchase_price:     analysisData.purchase_price,
      market_value:       analysisData.market_value,
      qualification:      analysisData.qualification,
      risk:               analysisData.risk,
      volatility:         analysisData.volatility,
      confidence:         analysisData.confidence,
      decision:           analysisData.decision,
      projection_5y:      analysisData.projection_5y,
      blockchain:         analysisData.blockchain,
      added_to_portfolio: analysisData.added_to_portfolio ?? false,
    })
    .select()
    .single();

  if (error) console.error('[db] insertAnalysis error:', error);
  return { data, error };
}

/**
 * fetchAnalyses(userId, limit) → { data: analyses[], error }
 */
export async function fetchAnalyses(userId, limit = 20) {
  const { data, error } = await supabase
    .from('analyses')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) console.error('[db] fetchAnalyses error:', error);
  return { data, error };
}

// ─── USER SETTINGS ────────────────────────────────────────────────────────────

/**
 * fetchSettings(userId) → { data: settings, error }
 */
export async function fetchSettings(userId) {
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error && error.code !== 'PGRST116') { // PGRST116 = not found (normal à la 1ère connexion)
    console.error('[db] fetchSettings error:', error);
  }
  return { data, error: error?.code === 'PGRST116' ? null : error };
}

/**
 * upsertSettings(userId, settings) → { error }
 */
export async function upsertSettings(userId, settings) {
  const { error } = await supabase
    .from('user_settings')
    .upsert({
      user_id:    userId,
      updated_at: new Date().toISOString(),
      ...settings,
    });

  if (error) console.error('[db] upsertSettings error:', error);
  return { error };
}
