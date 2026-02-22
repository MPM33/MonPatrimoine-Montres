/**
 * renderers.js — Fonctions de rendu DOM
 *
 * Responsabilités :
 *   - Lire le portfolioState fourni par AppState
 *   - Mettre à jour le DOM en conséquence
 *   - Ne jamais modifier les données (lecture seule)
 *
 * Pas d'import AppState ici — les renderers reçoivent les données en paramètre.
 * Cela évite les imports circulaires et rend chaque renderer testable isolément.
 */

import { escHtml } from '../engine/engine.js';

// ─── FORMATTERS ───────────────────────────────────────────────────────────────
export const fmt  = n => new Intl.NumberFormat('fr-FR', { style:'currency', currency:'EUR', maximumFractionDigits:0 }).format(n);
export const fmtN = n => new Intl.NumberFormat('fr-FR', { maximumFractionDigits:0 }).format(n);

export const QL = { pat:'Patrimonial', neu:'Neutre', spec:'Spéculatif', ple:'Plaisir' };
export const RL = { low:'Faible', mod:'Modéré', high:'Élevé' };

// ─── HELPER : écriture DOM sécurisée ─────────────────────────────────────────
function setHtml(id, html)    { const el = document.getElementById(id); if (el) el.innerHTML = html; }
function setText(id, text)    { const el = document.getElementById(id); if (el) el.textContent = text; }
function setClass(id, cls)    { const el = document.getElementById(id); if (el) el.className = cls; }

// ─── RENDER ALL ───────────────────────────────────────────────────────────────
/**
 * renderAll(portfolio) — point d'entrée principal.
 * Appelé par AppState.onChange() après chaque mutation.
 */
export function renderAll(portfolio) {
  renderHero(portfolio);
  renderKPI(portfolio);
  renderTable(portfolio);
  renderRep(portfolio);
  renderPassport(portfolio);
  setText('heroDate', new Date().toLocaleDateString('fr-FR', { year:'numeric', month:'long', day:'numeric' }));
}

// ─── HERO ─────────────────────────────────────────────────────────────────────
export function renderHero(p) {
  setText('heroTotal', fmtN(p.totalVal));
  const pnlSign = p.totalPnL >= 0 ? '+' : '';
  setText('heroPnl', `${pnlSign}${fmt(p.totalPnL)} (${(p.totalPnLPct * 100).toFixed(1)}%)`);
  setClass('heroPnl', `hero-stat-val ${p.totalPnL >= 0 ? 'up' : 'down'}`);
  setText('heroProj', fmt(p.totalProj));
  setText('heroMeta', `${p.watches.length} actif${p.watches.length > 1 ? 's' : ''} · données eBay + Chrono24`);
}

// ─── KPI CARDS ────────────────────────────────────────────────────────────────
export function renderKPI(p) {
  const kpis = [
    {
      label: 'Projection 5 ans',
      val:   fmt(p.totalProj),
      sub:   'Hypothèse 2,5%/an',
      delta: `+${fmt(p.totalProj - p.totalVal)}`,
      dir:   'up',
    },
    {
      label: 'Actifs patrimoniaux',
      val:   `${p.patCount}/${p.watches.length}`,
      sub:   `${p.watches.length > 0 ? (p.patCount / p.watches.length * 100).toFixed(0) : 0}% du lot`,
      delta: `${p.neuCount} neutres`,
      dir:   'neutral',
    },
    {
      label: 'Concentration max',
      val:   `${(p.maxWeight * 100).toFixed(1)}%`,
      sub:   escHtml(p.maxWeightWatch?.name ?? '—'),
      delta: 'Seuil : 35%',
      dir:   p.maxWeight > 0.35 ? 'dn' : 'up',
    },
    {
      label: 'Passeports blockchain',
      val:   `${p.bcCount}/${p.watches.length}`,
      sub:   `${p.watches.length - p.bcCount} à enregistrer`,
      delta: `Risque global : ${p.riskGlobal}`,
      dir:   p.riskGlobal === 'Élevé' ? 'dn' : 'up',
    },
  ];

  setHtml('kpiRow', kpis.map(k => `
    <div class="kpi-card">
      <div class="kpi-card-accent"></div>
      <div class="kpi-card-label">${k.label}</div>
      <div class="kpi-card-val">${k.val}</div>
      <div class="kpi-card-sub">${k.sub}</div>
      <div class="kpi-card-delta ${k.dir}">${k.dir === 'up' ? '↑' : k.dir === 'dn' ? '↓' : '—'} ${k.delta}</div>
    </div>`).join(''));
}

// ─── TABLE ────────────────────────────────────────────────────────────────────
export function renderTable(p) {
  if (p.watches.length === 0) {
    setHtml('wtableBody', `<tr><td colspan="8">
      <div class="empty-portfolio">
        <div class="empty-portfolio-icon">⌚</div>
        <div class="empty-portfolio-text">Aucune montre dans votre portefeuille.</div>
      </div></td></tr>`);
    return;
  }

  setHtml('wtableBody', p.watches.map(w => `
    <tr data-id="${w.id}" onclick="UI.selectWatch(${w.id})">
      <td>
        <div class="wname">${escHtml(w.name)}</div>
        <div class="wref">${escHtml(w.ref)}</div>
      </td>
      <td>
        <div class="wval-primary">${fmt(w.market_value)}</div>
        <div class="wval-pnl ${w.pnl !== null ? (w.pnl >= 0 ? 'up' : 'dn') : ''}">
          ${w.pnl !== null ? (w.pnl >= 0 ? '+' : '') + fmt(w.pnl) : '—'}
        </div>
      </td>
      <td><span class="chip ${w.qualification}">${QL[w.qualification]}</span></td>
      <td><span class="risk-pill"><span class="rdot ${w.risk}"></span>${RL[w.risk]}</span></td>
      <td>
        <div class="wt-bar">
          <div class="wt-track"><div class="wt-fill" style="width:${Math.min(100, w.weight * 200)}%"></div></div>
          <span class="wt-pct">${(w.weight * 100).toFixed(1)}%</span>
        </div>
      </td>
      <td><span class="decision-lbl ${w.dec}">${w.decLabel}</span></td>
      <td>${w.blockchain
        ? `<span class="bc-badge"><span class="bc-dot"></span>Certifié</span>`
        : `<span class="bc-unregistered">Non enregistré</span>`
      }</td>
      <td class="td-action">
        <button class="btn-remove" onclick="event.stopPropagation(); UI.removeWatch(${w.id})">Retirer</button>
      </td>
    </tr>`).join(''));
}

// ─── RÉPARTITION ──────────────────────────────────────────────────────────────
export function renderRep(p) {
  const colors = { pat:'var(--pat)', neu:'var(--neu)', spec:'var(--spec)', ple:'var(--ple)' };
  setHtml('repBars', [...p.watches]
    .sort((a, b) => b.market_value - a.market_value)
    .map(w => `
      <div class="rep-item">
        <div class="rep-header">
          <span class="rep-name">${escHtml(w.name)}</span>
          <span class="rep-meta">${fmt(w.market_value)} · ${(w.weight * 100).toFixed(1)}%</span>
        </div>
        <div class="rep-bar">
          <div class="rep-fill" style="width:${(w.weight * 100).toFixed(1)}%;background:${colors[w.qualification]}"></div>
        </div>
      </div>`).join(''));
}

// ─── PASSEPORTS ───────────────────────────────────────────────────────────────
export function renderPassport(p) {
  setHtml('passportGrid', p.watches.map(w => `
    <div class="passport-card">
      <div class="passport-img">
        <div class="passport-dial">${escHtml(w.name.split(' ')[0])}</div>
        ${w.blockchain ? `<div class="passport-onchain"><span class="bc-badge"><span class="bc-dot"></span>On-chain</span></div>` : ''}
      </div>
      <div class="passport-body">
        <div class="passport-wname">${escHtml(w.name)}</div>
        <div class="passport-ref">${escHtml(w.ref)}</div>
        <div style="margin-top:14px">
          <div class="chain-line">
            <div class="chain-dot ${w.blockchain ? 'filled' : 'empty'}"></div>
            <div class="chain-label">Enregistrement blockchain</div>
            <div class="chain-val">${w.blockchain ? '✓' : '—'}</div>
          </div>
          <div class="chain-line">
            <div class="chain-dot ${w.blockchain ? 'filled' : 'empty'}"></div>
            <div class="chain-label">Hash série</div>
            <div class="chain-val">${w.blockchainHash ?? '—'}</div>
          </div>
          <div class="chain-line">
            <div class="chain-dot empty"></div>
            <div class="chain-label">Propriétaires précédents</div>
            <div class="chain-val">${w.blockchain ? '1' : '—'}</div>
          </div>
        </div>
        <div class="passport-footer">
          <span class="chip ${w.qualification}">${QL[w.qualification]}</span>
          <span class="passport-value">${fmt(w.market_value)}</span>
        </div>
        ${!w.blockchain
          ? `<button class="bc-register-btn" onclick="UI.toggleBlockchain(${w.id})">Créer le passeport →</button>`
          : ''
        }
      </div>
    </div>`).join(''));
}

// ─── WATCH DETAIL ─────────────────────────────────────────────────────────────
export function renderDetail(w) {
  if (!w) {
    setHtml('detailCard', '<div class="detail-empty">Sélectionnez une montre<br>pour son analyse détaillée</div>');
    return;
  }

  const segs = Array.from({ length:5 }, (_, i) =>
    `<div class="cseg ${i < Math.round(w.confidence * 5) ? 'on' : ''}"></div>`).join('');
  const confLabel = w.confidence >= 0.7
    ? `<span class="mval up">Élevée</span>`
    : w.confidence >= 0.4
      ? `<span class="mval warn">Modérée</span>`
      : `<span class="mval dn">Faible</span>`;
  const volClass = w.volatility === null ? 'warn' : w.volatility > 0.4 ? 'dn' : w.volatility > 0.25 ? 'warn' : 'up';
  const volLabel = w.volatility === null ? 'N/A' : w.volatility > 0.4 ? 'Élevée' : w.volatility > 0.25 ? 'Modérée' : 'Stable';

  setHtml('detailCard', `
    <div class="detail-name">${escHtml(w.name)}</div>
    <div class="detail-ref">${escHtml(w.ref)}</div>
    <div class="separator"></div>

    <div class="detail-section-title">Valorisation</div>
    <div class="mrow"><span class="mkey">eBay médiane</span><span class="mval gold">${fmt(w.ebay_median)}</span></div>
    <div class="mrow"><span class="mkey">Chrono24 ajusté −${(w.discount_rate * 100).toFixed(0)}%</span><span class="mval">${fmt(w.chrono_adj)}</span></div>
    <div class="mrow"><span class="mkey">Valeur patrimoniale</span><span class="mval gold">${fmt(w.market_value)}</span></div>
    <div class="mrow"><span class="mkey">P&amp;L vs achat</span>
      <span class="mval ${w.pnl !== null ? (w.pnl >= 0 ? 'up' : 'dn') : ''}">
        ${w.pnl !== null
          ? (w.pnl >= 0 ? '+' : '') + fmt(w.pnl) + ` (${(w.pnl_pct * 100).toFixed(1)}%)`
          : 'Prix d\'achat non renseigné'}
      </span>
    </div>

    <div class="separator"></div>
    <div class="detail-section-title">Marché</div>
    <div class="mrow"><span class="mkey">Ventes eBay</span><span class="mval">${w.ebay_sales} transactions</span></div>
    <div class="mrow"><span class="mkey">Spread Chrono / eBay</span><span class="mval">${w.spread_ratio !== null ? w.spread_ratio.toFixed(2) + '×' : 'N/A'}</span></div>
    <div class="mrow"><span class="mkey">Volatilité</span>
      <span class="mval ${volClass}">${w.volatility !== null ? (w.volatility * 100).toFixed(0) + '% — ' : ''}${volLabel}</span>
    </div>
    <div class="mrow"><span class="mkey">Confiance data</span>${confLabel}</div>
    <div class="conf-row">${segs}</div>

    <div class="separator"></div>
    <div class="detail-section-title">Scénarios</div>
    <div class="scenario-row">
      <div class="sc-box pess"><div class="sc-lbl">Pessimiste</div><div class="sc-val">${fmt(w.pessimiste)}</div></div>
      <div class="sc-box base"><div class="sc-lbl">Neutre</div><div class="sc-val">${fmt(w.market_value)}</div></div>
      <div class="sc-box opti"><div class="sc-lbl">Optimiste</div><div class="sc-val">${fmt(w.optimiste)}</div></div>
    </div>
    <div class="mrow" style="margin-top:8px">
      <span class="mkey">Projection 5 ans</span>
      <span class="mval up">${fmt(w.projection_5y)}</span>
    </div>

    <div class="separator"></div>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <span class="chip ${w.qualification}">${QL[w.qualification]}</span>
      <span class="decision-lbl ${w.dec}" style="font-size:12px">${w.decLabel}</span>
      <span style="font-size:10px;color:var(--text-muted)">${w.role}</span>
    </div>
    <div class="justif">${w.justif}</div>

    <div class="separator"></div>
    ${w.blockchain ? `
      <div class="bc-panel">
        <div class="bc-panel-title">⛓ Passeport blockchain</div>
        <div class="bc-status">
          <span class="bc-status-label">Statut</span>
          <span class="bc-badge"><span class="bc-dot"></span>Certifié on-chain</span>
        </div>
        <div class="bc-hash">${w.blockchainHash}</div>
      </div>` : `
      <div style="padding:12px;background:rgba(45,212,191,.04);border:1px solid rgba(45,212,191,.1);border-radius:8px">
        <div style="font-size:10px;color:var(--text-muted);margin-bottom:10px">Cette montre n'est pas encore enregistrée sur la blockchain.</div>
        <button class="bc-register-btn" onclick="UI.toggleBlockchain(${w.id})">Créer le passeport numérique →</button>
      </div>`}
  `);
}
