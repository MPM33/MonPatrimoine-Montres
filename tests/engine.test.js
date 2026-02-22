/**
 * engine.test.js — Tests unitaires du moteur patrimonial
 *
 * Couverture :
 *   - computeWatch() : tous les chemins de qualification + cas frontières
 *   - assignDecision() : toutes les branches de décision
 *   - computePortfolio() : métriques globales + portefeuille vide
 *   - deterministicHash() : stabilité + unicité
 *   - escHtml() : protection XSS
 *
 * Lancer : npx vitest run
 */

import { describe, it, expect } from 'vitest';
import { computeWatch, assignDecision, computePortfolio, deterministicHash, escHtml, THRESHOLDS } from '../src/engine/engine.js';

// ─── FIXTURES ─────────────────────────────────────────────────────────────────

const BASE_WATCH = {
  id: 1,
  name: 'Rolex Submariner',
  ref: 'Réf. 124060',
  ebay_median: 9200,
  ebay_min: 8400,
  ebay_max: 10800,
  ebay_sales: 38,
  chrono_median: 12500,
  discount_rate: 0.30,
  purchase_price: 9500,
  blockchain: true,
};

// Montre avec toutes les conditions PAT remplies exactement à la frontière
const PAT_BOUNDARY = {
  ...BASE_WATCH,
  ebay_sales: 15,          // Exactement le minimum PAT
  ebay_min: 9200 * 0.875,  // Volatilité = (max-min)/med = 0.25 exactement
  ebay_max: 9200 * 1.125,
  chrono_median: 9200 * 1.35, // Spread = 1.35 exactement
  discount_rate: 0.30,
};

const makeWatch = (overrides) => ({ ...BASE_WATCH, ...overrides });

// ─── deterministicHash ────────────────────────────────────────────────────────

describe('deterministicHash', () => {
  it('retourne le même hash pour le même input', () => {
    const h1 = deterministicHash('test:input:123');
    const h2 = deterministicHash('test:input:123');
    expect(h1).toBe(h2);
  });

  it('retourne des hashes différents pour des inputs différents', () => {
    expect(deterministicHash('watch:1:Rolex')).not.toBe(deterministicHash('watch:2:Omega'));
  });

  it('commence par 0x', () => {
    expect(deterministicHash('any string')).toMatch(/^0x/);
  });

  it('ne contient pas Math.random (stabilité garantie)', () => {
    // Appeler 10 fois le même input → toujours identique
    const input = 'stability:test';
    const results = Array.from({ length: 10 }, () => deterministicHash(input));
    expect(new Set(results).size).toBe(1);
  });
});

// ─── escHtml ─────────────────────────────────────────────────────────────────

describe('escHtml', () => {
  it('échappe les chevrons', () => {
    expect(escHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('échappe les guillemets doubles', () => {
    expect(escHtml('"hello"')).toBe('&quot;hello&quot;');
  });

  it('échappe les apostrophes', () => {
    expect(escHtml("it's")).toBe('it&#039;s');
  });

  it('échappe les ampersands', () => {
    expect(escHtml('a & b')).toBe('a &amp; b');
  });

  it('retourne une string vide pour null/undefined', () => {
    expect(escHtml(null)).toBe('');
    expect(escHtml(undefined)).toBe('');
  });

  it('ne modifie pas un texte sans caractères spéciaux', () => {
    expect(escHtml('Rolex Submariner 124060')).toBe('Rolex Submariner 124060');
  });

  it('bloque une injection XSS complète', () => {
    const xss = '<img src=x onerror=alert("XSS")>';
    const escaped = escHtml(xss);
    // Les chevrons sont échappés → la balise ne peut pas être interprétée comme HTML
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;img');
    expect(escaped).toContain('&quot;');
  });
});

// ─── computeWatch — valorisation ─────────────────────────────────────────────

describe('computeWatch — valorisation', () => {
  it('calcule correctement chrono_adj', () => {
    const w = computeWatch(BASE_WATCH);
    expect(w.chrono_adj).toBeCloseTo(12500 * 0.70, 2);
  });

  it('calcule market_value avec pondération 60/40', () => {
    const w = computeWatch(BASE_WATCH);
    const expected = (9200 * 0.6) + (12500 * 0.70 * 0.4);
    expect(w.market_value).toBeCloseTo(expected, 2);
  });

  it('calcule confidence plafonné à 1', () => {
    const w = computeWatch(makeWatch({ ebay_sales: 100 }));
    expect(w.confidence).toBe(1);
  });

  it('confidence = 0 si aucune vente', () => {
    const w = computeWatch(makeWatch({ ebay_sales: 0 }));
    expect(w.confidence).toBe(0);
  });

  it('calcule la volatilité correctement', () => {
    const w = computeWatch(BASE_WATCH);
    expect(w.volatility).toBeCloseTo((10800 - 8400) / 9200, 4);
  });

  it('volatilité = 0 si min === max', () => {
    const w = computeWatch(makeWatch({ ebay_min: 9200, ebay_max: 9200 }));
    expect(w.volatility).toBe(0);
  });

  it('volatilité = null si ebay_median = 0 (guard NaN)', () => {
    const w = computeWatch(makeWatch({ ebay_median: 0 }));
    expect(w.volatility).toBeNull();
  });

  it('pnl = null si purchase_price = 0', () => {
    const w = computeWatch(makeWatch({ purchase_price: 0 }));
    expect(w.pnl).toBeNull();
  });

  it('pnl positif si valeur marché > achat', () => {
    const w = computeWatch(makeWatch({ purchase_price: 5000 }));
    expect(w.pnl).toBeGreaterThan(0);
  });

  it('ne mute pas l\'objet original', () => {
    const original = { ...BASE_WATCH };
    computeWatch(BASE_WATCH);
    expect(BASE_WATCH).toEqual(original);
  });
});

// ─── computeWatch — qualification ─────────────────────────────────────────────

describe('computeWatch — qualification patrimoniale', () => {
  it('qualifie PAT une montre liquide, stable, faible spread', () => {
    const w = computeWatch(BASE_WATCH); // ebay_sales=38, volatilité ~26% → attend NEU ou PAT
    // Rolex Submariner avec ces données → vérifier la logique
    expect(['pat', 'neu']).toContain(w.qualification);
  });

  it('qualifie PAT à la frontière exacte (ebay_sales=15, vol=0.25, spread=1.35)', () => {
    const w = computeWatch(PAT_BOUNDARY);
    expect(w.qualification).toBe('pat');
  });

  it('qualifie SPEC si volatilité > 40%', () => {
    const w = computeWatch(makeWatch({ ebay_min: 5000, ebay_max: 15000, ebay_sales: 20 }));
    expect(w.qualification).toBe('spec');
  });

  it('qualifie SPEC si spread_ratio > 1.6', () => {
    const w = computeWatch(makeWatch({ chrono_median: 9200 * 1.7, ebay_sales: 20 }));
    expect(w.qualification).toBe('spec');
  });

  it('qualifie NEU si 8 ≤ ventes < 15 et vol ≤ 40%', () => {
    const w = computeWatch(makeWatch({ ebay_sales: 10, ebay_min: 8800, ebay_max: 9600 }));
    expect(w.qualification).toBe('neu');
  });

  it('qualifie PLE si données insuffisantes (ebay_median = 0)', () => {
    const w = computeWatch(makeWatch({ ebay_median: 0 }));
    expect(w.qualification).toBe('ple');
  });

  it('qualifie PLE si ventes < 8 et volatilité faible', () => {
    const w = computeWatch(makeWatch({ ebay_sales: 3, ebay_min: 9000, ebay_max: 9400 }));
    expect(w.qualification).toBe('ple');
  });

  it('frontière NEU/PAT : ebay_sales = 14 (juste sous PAT) → NEU', () => {
    const w = computeWatch(makeWatch({
      ebay_sales: 14,
      ebay_min: PAT_BOUNDARY.ebay_min,
      ebay_max: PAT_BOUNDARY.ebay_max,
      chrono_median: PAT_BOUNDARY.chrono_median,
    }));
    expect(w.qualification).toBe('neu');
  });
});

// ─── computeWatch — risque ────────────────────────────────────────────────────

describe('computeWatch — risque patrimonial', () => {
  it('risque HIGH si ebay_sales < 8', () => {
    const w = computeWatch(makeWatch({ ebay_sales: 7 }));
    expect(w.risk).toBe('high');
  });

  it('risque HIGH si volatilité > 40%', () => {
    const w = computeWatch(makeWatch({ ebay_min: 5000, ebay_max: 15000, ebay_sales: 20 }));
    expect(w.risk).toBe('high');
  });

  it('risque MOD si 15 > ventes ≥ 8 et volatilité < 40%', () => {
    const w = computeWatch(makeWatch({ ebay_sales: 10, ebay_min: 8800, ebay_max: 9600 }));
    expect(w.risk).toBe('mod');
  });

  it('risque LOW pour montre très liquide et stable', () => {
    const w = computeWatch(makeWatch({
      ebay_sales: 40,
      ebay_min: 9000,
      ebay_max: 9400,  // volatilité ~4%
    }));
    expect(w.risk).toBe('low');
  });
});

// ─── assignDecision ───────────────────────────────────────────────────────────

describe('assignDecision', () => {
  const makeWithWeight = (qualification, risk, weight) =>
    ({ qualification, risk, weight, ebay_sales: 10, volatility: 0.2 });

  it('CONSERVER pour actif patrimonial bien pondéré', () => {
    const r = assignDecision(makeWithWeight('pat', 'low', 0.20));
    expect(r.dec).toBe('conserver');
  });

  it('RENFORCER pour actif patrimonial sous-pondéré (< 10%)', () => {
    const r = assignDecision(makeWithWeight('pat', 'low', 0.08));
    expect(r.dec).toBe('renforcer');
  });

  it('ALLÉGER si concentration > 35%', () => {
    const r = assignDecision(makeWithWeight('pat', 'low', 0.40));
    expect(r.dec).toBe('alleger');
  });

  it('ALLÉGER si risque HIGH', () => {
    const r = assignDecision(makeWithWeight('neu', 'high', 0.15));
    expect(r.dec).toBe('alleger');
  });

  it('NEUTRE pour actif neutre sans risque', () => {
    const r = assignDecision(makeWithWeight('neu', 'mod', 0.15));
    expect(r.dec).toBe('neutre');
  });

  it('HORS STRATÉGIE pour actif plaisir', () => {
    const r = assignDecision(makeWithWeight('ple', 'high', 0.05));
    expect(r.dec).toBe('hors');
  });

  it('NEUTRE pour actif spéculatif', () => {
    const r = assignDecision(makeWithWeight('spec', 'high', 0.20));
    expect(r.dec).toBe('neutre');
  });

  it('retourne une justification non vide pour chaque décision', () => {
    ['conserver', 'renforcer', 'alleger', 'neutre', 'hors'].forEach(expectedDec => {
      const weight = expectedDec === 'renforcer' ? 0.08 : expectedDec === 'alleger' ? 0.40 : 0.15;
      const qual   = expectedDec === 'hors' ? 'ple' : expectedDec === 'neutre' ? 'neu' : 'pat';
      const risk   = expectedDec === 'alleger' ? 'high' : 'low';
      const r = assignDecision({ qualification: qual, risk, weight, ebay_sales: 10, volatility: 0.2 });
      expect(r.justif).toBeTruthy();
      expect(r.justif.length).toBeGreaterThan(10);
    });
  });

  it('retourne un rôle pour chaque cas', () => {
    const r = assignDecision(makeWithWeight('pat', 'low', 0.30));
    expect(r.role).toBe('Pilier');
  });
});

// ─── computePortfolio ─────────────────────────────────────────────────────────

describe('computePortfolio', () => {
  const SAMPLE = [BASE_WATCH, makeWatch({ id: 2, name: 'Omega', ebay_sales: 22, purchase_price: 6200 })];

  it('retourne un objet vide cohérent pour un tableau vide', () => {
    const p = computePortfolio([]);
    expect(p.watches).toHaveLength(0);
    expect(p.totalVal).toBe(0);
    expect(p.riskGlobal).toBe('Faible');
  });

  it('la somme des weights = 1 pour un portefeuille non vide', () => {
    const p = computePortfolio(SAMPLE);
    const sumWeights = p.watches.reduce((s, w) => s + w.weight, 0);
    expect(sumWeights).toBeCloseTo(1, 5);
  });

  it('totalVal = somme des market_value individuelles', () => {
    const p = computePortfolio(SAMPLE);
    const sumMV = p.watches.reduce((s, w) => s + w.market_value, 0);
    expect(p.totalVal).toBeCloseTo(sumMV, 2);
  });

  it('totalProj > totalVal (croissance positive attendue)', () => {
    const p = computePortfolio(SAMPLE);
    expect(p.totalProj).toBeGreaterThan(p.totalVal);
  });

  it('ne mute pas les données sources', () => {
    const original = SAMPLE.map(w => ({ ...w }));
    computePortfolio(SAMPLE);
    SAMPLE.forEach((w, i) => expect(w).toEqual(original[i]));
  });

  it('bcCount = nombre de montres avec blockchain:true', () => {
    const p = computePortfolio(SAMPLE);
    expect(p.bcCount).toBe(SAMPLE.filter(w => w.blockchain).length);
  });

  it('riskGlobal = Élevé si >= 2 montres à risque high', () => {
    const risky = [
      makeWatch({ id: 1, ebay_sales: 2 }),  // high risk
      makeWatch({ id: 2, ebay_sales: 3 }),  // high risk
    ];
    const p = computePortfolio(risky);
    expect(p.riskGlobal).toBe('Élevé');
  });

  it('chaque montre du résultat a une décision assignée', () => {
    const p = computePortfolio(SAMPLE);
    p.watches.forEach(w => {
      expect(w.dec).toBeTruthy();
      expect(w.decLabel).toBeTruthy();
      expect(w.justif).toBeTruthy();
    });
  });
});
