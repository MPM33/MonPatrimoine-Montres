/**
 * ui.js — Interactions utilisateur
 *
 * Responsabilités :
 *   - Auth (login, logout, register)
 *   - Navigation entre pages
 *   - Actions utilisateur (sélection montre, suppression, toggle blockchain)
 *   - Formulaire d'analyse
 *   - Toasts de notification
 *
 * Exposé sur window.UI pour les handlers onclick inline du HTML.
 * (En production avec un framework, on utiliserait des event listeners.)
 */

import { AppState }   from '../state/AppState.js';
import { computeWatch, assignDecision, escHtml } from '../engine/engine.js';
import { renderAll, renderDetail, fmt, QL, RL }  from '../renderers/renderers.js';

// ─── TOAST ────────────────────────────────────────────────────────────────────
function toast(msg, type = 'success') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast ${type} show`;
  setTimeout(() => el.classList.remove('show'), 2800);
}

// ─── AUTH ─────────────────────────────────────────────────────────────────────
function _enterApp(name) {
  document.getElementById('authOverlay').classList.add('hidden');
  document.getElementById('app').classList.add('visible');
  document.getElementById('userNameDisplay').textContent = name;
  document.getElementById('userAvatar').textContent = name[0].toUpperCase();
  renderAll(AppState.getPortfolio());
}

function switchTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t, i) =>
    t.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'register')));
  document.getElementById('loginForm').classList.toggle('hidden', tab !== 'login');
  document.getElementById('registerForm').classList.toggle('hidden', tab !== 'register');
}

function doLogin() {
  const email = document.getElementById('loginEmail').value || 'demo@monpatrimoine.fr';
  const name  = email.split('@')[0].replace(/\./g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  AppState.login(name, email);
  _enterApp(name);
}

function doRegister() {
  const name  = document.getElementById('regName').value  || 'Utilisateur';
  const email = document.getElementById('regEmail').value || 'demo@monpatrimoine.fr';
  AppState.login(name, email);
  _enterApp(name);
  toast('Compte créé — bienvenue !');
}

function doLogout() {
  AppState.logout();
  document.getElementById('authOverlay').classList.remove('hidden');
  document.getElementById('authOverlay').style.opacity = '1';
  document.getElementById('app').classList.remove('visible');
  toggleDropdown(false);
}

// ─── NAVIGATION ───────────────────────────────────────────────────────────────
function showPage(id, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + id)?.classList.add('active');
  if (btn) btn.classList.add('active');
}

function toggleDropdown(force) {
  const el = document.getElementById('userDropdown');
  if (!el) return;
  if (force !== undefined) el.classList.toggle('open', force);
  else el.classList.toggle('open');
}

// ─── ACTIONS MONTRES ──────────────────────────────────────────────────────────
function selectWatch(id) {
  document.querySelectorAll('.wtable tbody tr').forEach(r => r.classList.remove('sel'));
  document.querySelector(`[data-id="${id}"]`)?.classList.add('sel');
  const w = AppState.getPortfolio().watches.find(x => x.id === id);
  renderDetail(w);
}

function removeWatch(id) {
  AppState.removeWatch(id);
  renderDetail(null);
  toast('Montre retirée du portefeuille');
}

function toggleBlockchain(id) {
  AppState.toggleBlockchain(id);
  const w = AppState.getPortfolio().watches.find(x => x.id === id);
  if (w?.blockchain) toast('Passeport blockchain créé ✓');
  selectWatch(id);
}

function handleResetData() {
  AppState.resetToDefaults();
  toggleDropdown(false);
  renderDetail(null);
  toast('Données réinitialisées');
}

// ─── FORMULAIRE D'ANALYSE ─────────────────────────────────────────────────────
let _lastAnalyzed = null;

function runAnalysis() {
  const get    = id => document.getElementById(id);
  const name   = get('fName').value    || 'Montre inconnue';
  const ref    = get('fRef').value     || '—';
  const purchase  = parseFloat(get('fPurchase').value)  || 0;
  const ebayMed   = parseFloat(get('fEbayMed').value);
  const ebayMin   = parseFloat(get('fEbayMin').value);
  const ebayMax   = parseFloat(get('fEbayMax').value);
  const ebaySales = parseInt(get('fEbaySales').value)   || 0;
  const chrono    = parseFloat(get('fChrono').value);
  const discount  = parseFloat(get('fDiscount').value);
  const doBlockchain = get('fBlockchain').checked;

  const resultEl = document.getElementById('analysisResult');
  const contentEl = document.getElementById('resultContent');

  if (!ebayMed || !chrono) {
    contentEl.innerHTML = `<p style="color:var(--rose)">Veuillez renseigner au minimum le prix médian eBay et Chrono24.</p>`;
    resultEl.classList.add('show');
    return;
  }

  // Validations explicites
  const warnings = [];
  if (ebayMin && ebayMax && ebayMin >= ebayMax)
    warnings.push('⚠ Prix min ≥ Prix max — vérifiez vos données eBay.');
  if (!ebayMin || !ebayMax)
    warnings.push('ℹ Prix min/max non renseignés — valeurs imputées (−15% / +20%).');
  if (!purchase)
    warnings.push('ℹ Prix d\'achat absent — P&L non calculable.');
  if (ebaySales === 0)
    warnings.push('⚠ Aucune vente eBay — confiance data minimale.');

  const raw = {
    id: 99, name, ref,
    ebay_median: ebayMed,
    ebay_min:    ebayMin  || ebayMed * 0.85,
    ebay_max:    ebayMax  || ebayMed * 1.20,
    ebay_sales:  ebaySales,
    chrono_median: chrono,
    discount_rate: discount,
    purchase_price: purchase,
    blockchain: doBlockchain,
  };

  const c = computeWatch(raw);

  if (!isFinite(c.market_value) || c.market_value <= 0) {
    contentEl.innerHTML = `<p style="color:var(--rose)">Erreur de calcul — vérifiez que vos prix sont des nombres positifs.</p>`;
    resultEl.classList.add('show');
    return;
  }
  if (!isFinite(c.volatility)) warnings.push('⚠ Volatilité incalculable (prix min = max).');

  const totalVal = AppState.getPortfolio().totalVal;
  const weight   = c.market_value / (totalVal + c.market_value);
  const decision = assignDecision({ ...c, weight });
  _lastAnalyzed  = { ...raw };

  const volClass = c.volatility === null ? 'warn' : c.volatility > 0.4 ? 'dn' : c.volatility > 0.25 ? 'warn' : 'up';
  const volLabel = c.volatility === null ? 'N/A'  : c.volatility > 0.4 ? 'Élevée' : c.volatility > 0.25 ? 'Modérée' : 'Stable';

  contentEl.innerHTML = `
    ${warnings.length ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:16px">
        ${warnings.map(w => `<div class="warning-row">${escHtml(w)}</div>`).join('')}
      </div>` : ''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">
      <div>
        <div class="detail-name">${escHtml(c.name)}</div>
        <div class="detail-ref" style="margin-bottom:16px">${escHtml(c.ref)}</div>
        <div class="mrow"><span class="mkey">Valeur eBay (médiane)</span><span class="mval gold">${fmt(c.ebay_median)}</span></div>
        <div class="mrow"><span class="mkey">Chrono24 ajusté</span><span class="mval">${fmt(c.chrono_adj)}</span></div>
        <div class="mrow"><span class="mkey">Valeur patrimoniale</span><span class="mval gold val-large">${fmt(c.market_value)}</span></div>
        ${purchase ? `<div class="mrow"><span class="mkey">P&amp;L vs achat</span><span class="mval ${c.pnl >= 0 ? 'up' : 'dn'}">${c.pnl >= 0 ? '+' : ''}${fmt(c.pnl)}</span></div>` : ''}
      </div>
      <div>
        <div class="mrow"><span class="mkey">Qualification</span><span class="chip ${c.qualification}">${QL[c.qualification]}</span></div>
        <div class="mrow"><span class="mkey">Risque</span><span class="risk-pill"><span class="rdot ${c.risk}"></span>${RL[c.risk]}</span></div>
        <div class="mrow"><span class="mkey">Volatilité</span><span class="mval ${volClass}">${c.volatility !== null ? (c.volatility * 100).toFixed(0) + '% — ' : ''}${volLabel}</span></div>
        <div class="mrow"><span class="mkey">Décision</span><span class="decision-lbl ${decision.dec}" style="font-size:13px">${decision.decLabel}</span></div>
        <div class="mrow"><span class="mkey">Projection 5 ans</span><span class="mval up">${fmt(c.projection_5y)}</span></div>
      </div>
    </div>
    <div class="scenario-row" style="margin-top:16px">
      <div class="sc-box pess"><div class="sc-lbl">Pessimiste</div><div class="sc-val">${fmt(c.pessimiste)}</div></div>
      <div class="sc-box base"><div class="sc-lbl">Valeur marché</div><div class="sc-val">${fmt(c.market_value)}</div></div>
      <div class="sc-box opti"><div class="sc-lbl">Optimiste</div><div class="sc-val">${fmt(c.optimiste)}</div></div>
    </div>
    ${doBlockchain ? `
      <div style="margin-top:16px;padding:14px;background:rgba(45,212,191,.06);border:1px solid rgba(45,212,191,.15);border-radius:8px;display:flex;align-items:center;gap:12px">
        <span class="bc-badge"><span class="bc-dot"></span>Passeport activé</span>
        <span style="font-size:11px;color:var(--text-muted)">Hash généré — en attente d'enregistrement on-chain</span>
      </div>` : ''}`;

  resultEl.classList.add('show');
  document.getElementById('addToPortfolioSection').style.display = 'block';
}

function addCurrentToPortfolio() {
  if (!_lastAnalyzed) return;
  AppState.addWatch(_lastAnalyzed);
  _lastAnalyzed = null;
  document.getElementById('addToPortfolioSection').style.display = 'none';
  document.getElementById('analysisResult').classList.remove('show');
  ['fName','fRef','fPurchase','fEbayMed','fEbayMin','fEbayMax','fEbaySales','fChrono']
    .forEach(id => { document.getElementById(id).value = ''; });
  const dashBtn = document.querySelectorAll('.nav-btn')[0];
  showPage('dashboard', dashBtn);
  toast('Montre ajoutée au portefeuille ✓');
}

// ─── EXPORT window.UI ────────────────────────────────────────────────────────
// Exposition sur window pour compatibilité onclick HTML sans bundler.
// Avec un framework (React, Vue), ces handlers seraient attachés directement.
window.UI = {
  switchTab,
  doLogin,
  doRegister,
  doLogout,
  showPage,
  toggleDropdown,
  selectWatch,
  removeWatch,
  toggleBlockchain,
  handleResetData,
  runAnalysis,
  addCurrentToPortfolio,
};

// ─── INIT ─────────────────────────────────────────────────────────────────────
export function initUI() {
  // Abonnement AppState → re-render automatique après chaque mutation
  AppState.onChange(portfolio => renderAll(portfolio));

  // Fermeture dropdown au clic extérieur
  document.addEventListener('click', e => {
    if (!e.target.closest('.user-avatar') && !e.target.closest('.user-dropdown'))
      toggleDropdown(false);
  });

  // Auto-login si session persistée
  const savedUser = AppState.getUser();
  if (savedUser) {
    document.getElementById('authOverlay').classList.add('hidden');
    document.getElementById('app').classList.add('visible');
    document.getElementById('userNameDisplay').textContent = savedUser.name;
    document.getElementById('userAvatar').textContent = savedUser.name[0].toUpperCase();
    renderAll(AppState.getPortfolio());
  }
}
