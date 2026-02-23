/**
 * ui.js — Interactions utilisateur (version Supabase)
 */

import { AppState }                              from '../state/AppState.js';
import { loginWithEmail, registerWithEmail,
         loginWithGoogle, logout }               from '../lib/auth.js';
import { computeWatch, assignDecision, escHtml } from '../engine/engine.js';
import { renderAll, renderDetail, fmt, QL, RL }  from '../renderers/renderers.js';

function toast(msg, type = 'success') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast ${type} show`;
  setTimeout(() => el.classList.remove('show'), 2800);
}

function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  if (loading) { btn.dataset.orig = btn.textContent; btn.textContent = '...'; }
  else btn.textContent = btn.dataset.orig || btn.textContent;
}

function switchTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t,i) =>
    t.classList.toggle('active',(i===0&&tab==='login')||(i===1&&tab==='register')));
  document.getElementById('loginForm')?.classList.toggle('hidden', tab!=='login');
  document.getElementById('registerForm')?.classList.toggle('hidden', tab!=='register');
}

async function doLogin() {
  const email    = document.getElementById('loginEmail')?.value?.trim();
  const password = document.getElementById('loginPwd')?.value;
  if (!email||!password){toast('Email et mot de passe requis','error');return;}
  setLoading('loginBtn',true);
  const{error}=await loginWithEmail(email,password);
  setLoading('loginBtn',false);
  if(error){
    const msg=error.message||'';
    if(msg.includes('Invalid login credentials')) toast('Email ou mot de passe incorrect','error');
    else if(msg.includes('Email not confirmed'))  toast('Confirmez votre email avant de vous connecter','error');
    else if(msg.includes('Too many requests'))    toast('Trop de tentatives — réessayez dans quelques minutes','error');
    else toast(msg||'Erreur de connexion','error');
  }
}

async function doRegister() {
  const name     = document.getElementById('regName')?.value?.trim()||'Utilisateur';
  const email    = document.getElementById('regEmail')?.value?.trim();
  const password = document.getElementById('regPwd')?.value;
  if(!email||!password){toast('Email et mot de passe requis','error');return;}
  if(password.length<8){toast('Mot de passe : 8 caractères minimum','error');return;}
  setLoading('registerBtn',true);
  const{error}=await registerWithEmail(email,password,name);
  setLoading('registerBtn',false);
  if(error) toast(error.message||"Erreur d'inscription",'error');
  else toast('Compte créé ! Vérifiez votre email.');
}

async function doGoogleLogin() {
  const{error}=await loginWithGoogle();
  if(error) toast('Erreur Google OAuth','error');
}

async function doLogout() {
  await logout();
  toggleDropdown(false);
  renderDetail(null);
}

function showPage(id, btn) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('page-'+id)?.classList.add('active');
  if(btn) btn.classList.add('active');
}

function toggleDropdown(force) {
  const el=document.getElementById('userDropdown');
  if(!el) return;
  if(force!==undefined) el.classList.toggle('open',force);
  else el.classList.toggle('open');
}

function selectWatch(id) {
  document.querySelectorAll('.wtable tbody tr').forEach(r=>r.classList.remove('sel'));
  document.querySelector(`[data-id="${id}"]`)?.classList.add('sel');
  const w=AppState.getPortfolio()?.watches.find(x=>x.id===id);
  renderDetail(w);
}

async function removeWatch(id) {
  const{error}=await AppState.removeWatch(id);
  if(error){toast('Erreur lors de la suppression','error');return;}
  renderDetail(null);
  toast('Montre retirée du portefeuille');
}

async function toggleBlockchain(id) {
  const{error}=await AppState.toggleBlockchain(id);
  if(error){toast('Erreur blockchain','error');return;}
  const w=AppState.getPortfolio()?.watches.find(x=>x.id===id);
  if(w?.blockchain) toast('Passeport blockchain créé ✓');
  selectWatch(id);
}

function handleResetData() {
  toast('Gérez vos données directement dans Supabase.','error');
  toggleDropdown(false);
}

let _lastAnalyzed=null;

async function runAnalysis() {
  const g=id=>document.getElementById(id);
  const name=g('fName')?.value||'Montre inconnue';
  const ref=g('fRef')?.value||'—';
  const purchase=parseFloat(g('fPurchase')?.value)||0;
  const ebayMed=parseFloat(g('fEbayMed')?.value);
  const ebayMin=parseFloat(g('fEbayMin')?.value);
  const ebayMax=parseFloat(g('fEbayMax')?.value);
  const ebaySales=parseInt(g('fEbaySales')?.value)||0;
  const chrono=parseFloat(g('fChrono')?.value);
  const discount=parseFloat(g('fDiscount')?.value);
  const doBlockchain=g('fBlockchain')?.checked??false;
  const resultEl=document.getElementById('analysisResult');
  const contentEl=document.getElementById('resultContent');

  if(!ebayMed||!chrono){
    contentEl.innerHTML=`<p style="color:var(--rose)">Renseignez au minimum le prix médian eBay et Chrono24.</p>`;
    resultEl?.classList.add('show');return;
  }

  const warnings=[];
  if(ebayMin&&ebayMax&&ebayMin>=ebayMax) warnings.push('⚠ Prix min ≥ Prix max — vérifiez vos données eBay.');
  if(!ebayMin||!ebayMax) warnings.push('ℹ Prix min/max non renseignés — valeurs imputées.');
  if(!purchase) warnings.push("ℹ Prix d'achat absent — P&L non calculable.");
  if(ebaySales===0) warnings.push('⚠ Aucune vente eBay — confiance minimale.');

  const raw={id:99,name,ref,
    ebay_median:ebayMed,ebay_min:ebayMin||ebayMed*0.85,ebay_max:ebayMax||ebayMed*1.2,
    ebay_sales:ebaySales,chrono_median:chrono,discount_rate:discount,
    purchase_price:purchase,blockchain:doBlockchain};

  const c=computeWatch(raw);
  if(!isFinite(c.market_value)||c.market_value<=0){
    contentEl.innerHTML=`<p style="color:var(--rose)">Erreur de calcul — vérifiez vos prix.</p>`;
    resultEl?.classList.add('show');return;
  }

  const totalVal=AppState.getPortfolio()?.totalVal??0;
  const weight=c.market_value/(totalVal+c.market_value);
  const decision=assignDecision({...c,weight});
  _lastAnalyzed={...raw};

  await AppState.saveAnalysis({name,ref,ebay_median:ebayMed,ebay_min:ebayMin||ebayMed*0.85,
    ebay_max:ebayMax||ebayMed*1.2,ebay_sales:ebaySales,chrono_median:chrono,
    discount_rate:discount,purchase_price:purchase,market_value:c.market_value,
    qualification:c.qualification,risk:c.risk,volatility:c.volatility,
    confidence:c.confidence,decision:decision.dec,projection_5y:c.projection_5y,
    blockchain:doBlockchain,added_to_portfolio:false});

  const volClass=c.volatility===null?'warn':c.volatility>0.4?'dn':c.volatility>0.25?'warn':'up';
  const volLabel=c.volatility===null?'N/A':c.volatility>0.4?'Élevée':c.volatility>0.25?'Modérée':'Stable';

  contentEl.innerHTML=`
    ${warnings.length?`<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:16px">
      ${warnings.map(w=>`<div class="warning-row">${escHtml(w)}</div>`).join('')}</div>`:''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">
      <div>
        <div class="detail-name">${escHtml(c.name)}</div>
        <div class="detail-ref" style="margin-bottom:16px">${escHtml(c.ref)}</div>
        <div class="mrow"><span class="mkey">eBay médiane</span><span class="mval gold">${fmt(c.ebay_median)}</span></div>
        <div class="mrow"><span class="mkey">Chrono24 ajusté</span><span class="mval">${fmt(c.chrono_adj)}</span></div>
        <div class="mrow"><span class="mkey">Valeur patrimoniale</span><span class="mval gold val-large">${fmt(c.market_value)}</span></div>
        ${purchase?`<div class="mrow"><span class="mkey">P&amp;L vs achat</span><span class="mval ${c.pnl>=0?'up':'dn'}">${c.pnl>=0?'+':''}${fmt(c.pnl)}</span></div>`:''}
      </div>
      <div>
        <div class="mrow"><span class="mkey">Qualification</span><span class="chip ${c.qualification}">${QL[c.qualification]}</span></div>
        <div class="mrow"><span class="mkey">Risque</span><span class="risk-pill"><span class="rdot ${c.risk}"></span>${RL[c.risk]}</span></div>
        <div class="mrow"><span class="mkey">Volatilité</span><span class="mval ${volClass}">${c.volatility!==null?(c.volatility*100).toFixed(0)+'% — ':''}${volLabel}</span></div>
        <div class="mrow"><span class="mkey">Décision</span><span class="decision-lbl ${decision.dec}" style="font-size:13px">${decision.decLabel}</span></div>
        <div class="mrow"><span class="mkey">Projection 5 ans</span><span class="mval up">${fmt(c.projection_5y)}</span></div>
      </div>
    </div>
    <div class="scenario-row" style="margin-top:16px">
      <div class="sc-box pess"><div class="sc-lbl">Pessimiste</div><div class="sc-val">${fmt(c.pessimiste)}</div></div>
      <div class="sc-box base"><div class="sc-lbl">Valeur marché</div><div class="sc-val">${fmt(c.market_value)}</div></div>
      <div class="sc-box opti"><div class="sc-lbl">Optimiste</div><div class="sc-val">${fmt(c.optimiste)}</div></div>
    </div>`;

  resultEl?.classList.add('show');
  document.getElementById('addToPortfolioSection').style.display='block';
}

async function addCurrentToPortfolio() {
  if(!_lastAnalyzed) return;
  setLoading('addPortfolioBtn',true);
  const{error}=await AppState.addWatch(_lastAnalyzed);
  setLoading('addPortfolioBtn',false);
  if(error){toast("Erreur lors de l'ajout",'error');return;}
  _lastAnalyzed=null;
  document.getElementById('addToPortfolioSection').style.display='none';
  document.getElementById('analysisResult')?.classList.remove('show');
  ['fName','fRef','fPurchase','fEbayMed','fEbayMin','fEbayMax','fEbaySales','fChrono']
    .forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  showPage('dashboard',document.querySelectorAll('.nav-btn')[0]);
  toast('Montre ajoutée au portefeuille ✓');
}

window.UI={
  switchTab,doLogin,doRegister,doGoogleLogin,doLogout,
  showPage,toggleDropdown,
  selectWatch,removeWatch,toggleBlockchain,handleResetData,
  runAnalysis,addCurrentToPortfolio,
};

export function initUI() {
  AppState.onChange(portfolio=>{
    renderAll(portfolio);
    const d=document.getElementById('heroDate');
    if(d) d.textContent=new Date().toLocaleDateString('fr-FR',{year:'numeric',month:'long',day:'numeric'});
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('.user-avatar')&&!e.target.closest('.user-dropdown'))
      toggleDropdown(false);
  });
}
