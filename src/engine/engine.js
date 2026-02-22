/**
 * engine.js — Moteur de calcul patrimonial MonPatrimoine Montres
 *
 * Ce module est PURE : aucune dépendance au DOM, aucun effet de bord.
 * Toutes les fonctions sont déterministes : même input → même output.
 * Entièrement testable sans navigateur.
 */

// ─── CONSTANTES MÉTIER ────────────────────────────────────────────────────────
export const THRESHOLDS = {
  // Qualification patrimoniale
  PAT_MIN_SALES:      15,
  PAT_MAX_VOLATILITY: 0.25,
  PAT_MAX_SPREAD:     1.35,
  PAT_MIN_CONFIDENCE: 0.5,

  // Qualification spéculative
  SPEC_MIN_VOLATILITY: 0.40,
  SPEC_MIN_SPREAD:     1.60,

  // Qualification neutre
  NEU_MIN_SALES:       8,
  NEU_MAX_VOLATILITY:  0.40,

  // Risque
  RISK_HIGH_MAX_SALES: 8,
  RISK_HIGH_MIN_VOL:   0.40,
  RISK_MOD_MIN_VOL:    0.25,

  // Concentration portefeuille
  PILIER_MIN_WEIGHT:   0.25,
  STAB_MIN_WEIGHT:     0.10,
  CONCENTRATION_ALERT: 0.35,

  // Projection
  GROWTH_RATE:         0.025,
  PROJECTION_YEARS:    5,

  // Confiance data
  CONFIDENCE_SALES_TARGET: 20,
};

// ─── UTILITAIRES ──────────────────────────────────────────────────────────────

/**
 * Hash déterministe MurmurHash3 — même input = même output, stable entre renders.
 * Ne pas utiliser Math.random() pour un identifiant de certification.
 */
export function deterministicHash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex =
    (4294967296 + h1).toString(16).padStart(8, '0') +
    (4294967296 + h2).toString(16).padStart(8, '0');
  return `0x${hex.slice(0, 6)}...${hex.slice(-6)}`;
}

/**
 * Protection XSS — à appliquer sur toute valeur issue d'un input utilisateur
 * avant injection dans innerHTML.
 */
export function escHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── CALCUL UNITAIRE ──────────────────────────────────────────────────────────

/**
 * computeWatch(rawWatch) → watchWithMetrics
 *
 * Fonction pure : prend un objet montre brut, retourne un objet enrichi
 * avec tous les indicateurs patrimoniaux calculés.
 * Ne mute pas l'objet d'entrée.
 *
 * @param {object} w - Données brutes de la montre
 * @returns {object} - Montre avec métriques complètes
 */
export function computeWatch(w) {
  // ── Étape 1 : Valorisation ──
  const chrono_adj = w.chrono_median * (1 - w.discount_rate);
  const market_value = (w.ebay_median * 0.6) + (chrono_adj * 0.4);

  // ── Étape 2 : Indicateurs de marché ──
  const confidence = Math.min(1, w.ebay_sales / THRESHOLDS.CONFIDENCE_SALES_TARGET);

  // Guard NaN : si ebay_min === ebay_max, volatilité = 0 (stable) plutôt que NaN
  const rawVolatility = w.ebay_median > 0
    ? (w.ebay_max - w.ebay_min) / w.ebay_median
    : null;
  const volatility = (rawVolatility !== null && isFinite(rawVolatility))
    ? rawVolatility
    : null;

  const spread_ratio = w.ebay_median > 0
    ? w.chrono_median / w.ebay_median
    : null;

  // ── Étape 3 : Qualification patrimoniale ──
  let qualification;
  if (volatility === null || spread_ratio === null) {
    // Données insuffisantes pour qualification rigoureuse
    qualification = 'ple';
  } else if (
    w.ebay_sales >= THRESHOLDS.PAT_MIN_SALES &&
    volatility   <= THRESHOLDS.PAT_MAX_VOLATILITY &&
    spread_ratio <= THRESHOLDS.PAT_MAX_SPREAD &&
    confidence   >= THRESHOLDS.PAT_MIN_CONFIDENCE
  ) {
    qualification = 'pat';
  } else if (
    volatility   >  THRESHOLDS.SPEC_MIN_VOLATILITY ||
    spread_ratio >  THRESHOLDS.SPEC_MIN_SPREAD
  ) {
    qualification = 'spec';
  } else if (
    w.ebay_sales >= THRESHOLDS.NEU_MIN_SALES &&
    volatility   <= THRESHOLDS.NEU_MAX_VOLATILITY
  ) {
    qualification = 'neu';
  } else {
    qualification = 'ple';
  }

  // ── Étape 4 : Risque patrimonial ──
  let risk;
  if (w.ebay_sales < THRESHOLDS.RISK_HIGH_MAX_SALES || (volatility !== null && volatility > THRESHOLDS.RISK_HIGH_MIN_VOL)) {
    risk = 'high';
  } else if (volatility === null || volatility > THRESHOLDS.RISK_MOD_MIN_VOL || w.ebay_sales < THRESHOLDS.PAT_MIN_SALES) {
    risk = 'mod';
  } else {
    risk = 'low';
  }

  // ── Étape 5 : Scénarios ──
  const pessimiste   = market_value * 0.9;
  const optimiste    = market_value * 1.1;
  const projection_5y = market_value * Math.pow(1 + THRESHOLDS.GROWTH_RATE, THRESHOLDS.PROJECTION_YEARS);

  // ── Étape 6 : P&L ──
  const pnl     = w.purchase_price > 0 ? market_value - w.purchase_price : null;
  const pnl_pct = (pnl !== null && w.purchase_price > 0) ? pnl / w.purchase_price : null;

  // ── Étape 7 : Hash blockchain (calculé une fois, stable) ──
  const blockchainHash = w.blockchain
    ? deterministicHash(`${w.id}:${w.name}:${w.ref}`)
    : null;

  return {
    ...w,
    chrono_adj,
    market_value,
    confidence,
    volatility,
    spread_ratio,
    qualification,
    risk,
    pessimiste,
    optimiste,
    projection_5y,
    pnl,
    pnl_pct,
    blockchainHash,
  };
}

// ─── DÉCISION STRATÉGIQUE ─────────────────────────────────────────────────────

/**
 * assignDecision(watchWithWeight) → { dec, decLabel, justif, role }
 *
 * Source unique de vérité pour la décision stratégique.
 * Utilisé par computePortfolio() ET runAnalysis() — jamais dupliqué.
 *
 * @param {object} w - Montre avec weight calculé
 * @returns {{ dec, decLabel, justif, role }}
 */
export function assignDecision(w) {
  // Rôle dans le portefeuille
  let role;
  if (w.qualification === 'spec')                     role = 'Opportunité';
  else if (w.qualification === 'ple')                 role = 'Hors stratégie';
  else if (w.weight >= THRESHOLDS.PILIER_MIN_WEIGHT)  role = 'Pilier';
  else if (w.weight >= THRESHOLDS.STAB_MIN_WEIGHT)    role = 'Stabilisateur';
  else                                                role = 'Diversificateur';

  // Décision
  let dec, decLabel;
  if (w.qualification === 'ple') {
    dec = 'hors'; decLabel = 'Hors stratégie';
  } else if (w.qualification === 'spec') {
    dec = 'neutre'; decLabel = 'Neutre';
  } else if (w.risk === 'high' || w.weight > THRESHOLDS.CONCENTRATION_ALERT) {
    dec = 'alleger'; decLabel = 'Alléger';
  } else if (w.qualification === 'pat' && w.weight < THRESHOLDS.STAB_MIN_WEIGHT) {
    dec = 'renforcer'; decLabel = 'Renforcer';
  } else if (w.qualification === 'pat') {
    dec = 'conserver'; decLabel = 'Conserver';
  } else {
    dec = 'neutre'; decLabel = 'Neutre';
  }

  // Justification textuelle
  const volStr = w.volatility !== null ? `${(w.volatility * 100).toFixed(0)}%` : 'N/A';
  const weightStr = w.weight !== undefined ? `${(w.weight * 100).toFixed(1)}%` : 'N/A';

  const justifs = {
    conserver: `Actif patrimonial solide — liquidité élevée (${w.ebay_sales} ventes), volatilité maîtrisée (${volStr}). Aucun signal d'arbitrage défavorable détecté.`,
    renforcer: `Sous-pondéré (${weightStr}) malgré une qualification patrimoniale. Décote potentielle observée. Opportunité de renforcement.`,
    alleger: w.weight > THRESHOLDS.CONCENTRATION_ALERT
      ? `Concentration excessive (${weightStr}). Sur-exposition à un actif unique. Allègement progressif recommandé.`
      : `Risque élevé (volatilité ${volStr}, liquidité faible). Réduction d'exposition conseillée.`,
    neutre: `Qualification intermédiaire. Aucun signal directionnel fort. Maintien de la position actuelle.`,
    hors:   `Actif d'agrément. Valorisation de marché peu fiable. Hors cadre d'analyse patrimoniale stricte.`,
  };

  return { dec, decLabel, justif: justifs[dec], role };
}

// ─── CALCUL PORTEFEUILLE ──────────────────────────────────────────────────────

/**
 * computePortfolio(rawWatches) → portfolioState
 *
 * Point d'entrée principal. Prend le tableau brut des montres,
 * retourne un état complet du portefeuille avec toutes les métriques dérivées.
 * Source unique — remplace les recalculs dupliqués dans renderHero/renderKPI.
 *
 * @param {object[]} rawWatches
 * @returns {object} portfolioState
 */
export function computePortfolio(rawWatches) {
  if (!rawWatches || rawWatches.length === 0) {
    return {
      watches: [],
      totalVal: 0,
      totalPurchase: 0,
      totalPnL: 0,
      totalPnLPct: 0,
      totalProj: 0,
      patCount: 0,
      neuCount: 0,
      specCount: 0,
      pleCount: 0,
      maxWeight: 0,
      maxWeightWatch: null,
      highRiskCount: 0,
      riskGlobal: 'Faible',
      bcCount: 0,
    };
  }

  // Calcul unitaire
  const computed = rawWatches.map(computeWatch);
  const totalVal = computed.reduce((s, w) => s + w.market_value, 0);

  // Enrichissement avec poids + décision (nécessite totalVal)
  const watches = computed.map(w => {
    const weight = totalVal > 0 ? w.market_value / totalVal : 0;
    return { ...w, weight, ...assignDecision({ ...w, weight }) };
  });

  // Métriques globales — calculées une seule fois ici
  const totalPurchase = watches.reduce((s, w) => s + (w.purchase_price || 0), 0);
  const totalPnL      = totalVal - totalPurchase;
  const totalPnLPct   = totalPurchase > 0 ? totalPnL / totalPurchase : 0;
  const totalProj     = totalVal * Math.pow(1 + THRESHOLDS.GROWTH_RATE, THRESHOLDS.PROJECTION_YEARS);

  const patCount   = watches.filter(w => w.qualification === 'pat').length;
  const neuCount   = watches.filter(w => w.qualification === 'neu').length;
  const specCount  = watches.filter(w => w.qualification === 'spec').length;
  const pleCount   = watches.filter(w => w.qualification === 'ple').length;

  const maxWeightWatch = watches.reduce((a, b) => a.weight > b.weight ? a : b, watches[0]);
  const maxWeight      = maxWeightWatch?.weight ?? 0;

  const highRiskCount = watches.filter(w => w.risk === 'high').length;
  const riskGlobal    = highRiskCount >= 2 ? 'Élevé' : highRiskCount === 1 ? 'Modéré' : 'Faible';

  const bcCount = watches.filter(w => w.blockchain).length;

  return {
    watches,
    totalVal,
    totalPurchase,
    totalPnL,
    totalPnLPct,
    totalProj,
    patCount,
    neuCount,
    specCount,
    pleCount,
    maxWeight,
    maxWeightWatch,
    highRiskCount,
    riskGlobal,
    bcCount,
  };
}
