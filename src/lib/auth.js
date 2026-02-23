/**
 * auth.js — Authentification Supabase
 *
 * Remplace le système démo de ui.js.
 * Gère : email/password, Google OAuth, session persistée, logout.
 */

import { supabase }  from '../lib/supabase.js';
import { AppState }  from '../state/AppState.js';
import { renderAll } from '../renderers/renderers.js';

// ─── ÉTAT AUTH ────────────────────────────────────────────────────────────────

/**
 * initAuth() — à appeler au démarrage.
 * Écoute les changements de session Supabase (login, logout, token refresh).
 */
export function initAuth() {
  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session) {
      await _onSignedIn(session);
    } else if (event === 'SIGNED_OUT') {
      _onSignedOut();
    } else if (event === 'TOKEN_REFRESHED' && session) {
      // Session silencieusement rafraîchie — rien à faire
    }
  });

  // Vérifier si une session existe déjà au chargement
  supabase.auth.getSession().then(({ data: { session } }) => {
    if (session) _onSignedIn(session);
  });
}

// ─── HANDLERS INTERNES ────────────────────────────────────────────────────────

async function _onSignedIn(session) {
  const user = session.user;
  const name = user.user_metadata?.full_name
    || user.email.split('@')[0].replace(/\./g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  // Initialiser AppState avec les données Supabase
  await AppState.initFromSupabase(user.id);

  // Mettre à jour l'UI
  _showApp(name);
  renderAll(AppState.getPortfolio());
}

function _onSignedOut() {
  AppState.clear();
  _showAuth();
}

function _showApp(name) {
  document.getElementById('authOverlay')?.classList.add('hidden');
  document.getElementById('app')?.classList.add('visible');
  const nameEl   = document.getElementById('userNameDisplay');
  const avatarEl = document.getElementById('userAvatar');
  if (nameEl)   nameEl.textContent   = name;
  if (avatarEl) avatarEl.textContent = name[0].toUpperCase();
}

function _showAuth() {
  document.getElementById('authOverlay')?.classList.remove('hidden');
  document.getElementById('authOverlay')?.style && (document.getElementById('authOverlay').style.opacity = '1');
  document.getElementById('app')?.classList.remove('visible');
}

// ─── API PUBLIQUE ─────────────────────────────────────────────────────────────

/**
 * loginWithEmail(email, password) → { error }
 */
export async function loginWithEmail(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error };
}

/**
 * registerWithEmail(email, password, name) → { error }
 */
export async function registerWithEmail(email, password, name) {
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name } },
  });
  return { error };
}

/**
 * loginWithGoogle() — redirige vers Google OAuth
 */
export async function loginWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      queryParams: { access_type: 'offline', prompt: 'consent' },
    },
  });
  return { error };
}

/**
 * logout()
 */
export async function logout() {
  await supabase.auth.signOut();
}

/**
 * getCurrentUser() → user | null
 */
export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}
