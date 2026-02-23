/**
 * supabase.js — Client Supabase singleton
 *
 * Les clés sont lues depuis les variables d'environnement Vite.
 * Ne jamais hardcoder les clés dans le code source.
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Variables d\'environnement Supabase manquantes.\n' +
    'Créez un fichier .env.local avec :\n' +
    'VITE_SUPABASE_URL=https://xxxx.supabase.co\n' +
    'VITE_SUPABASE_ANON_KEY=votre_clé_anon'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession:    true,   // Session persistée dans localStorage
    autoRefreshToken:  true,   // Refresh automatique du JWT
    detectSessionInUrl: true,  // Nécessaire pour OAuth (Google redirect)
  },
});
