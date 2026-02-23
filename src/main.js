/**
 * main.js — Point d'entrée (version Supabase)
 */

import { initAuth } from './lib/auth.js';
import { initUI }   from './ui/ui.js';

// UI d'abord (attache les listeners), puis auth (peut déclencher un render immédiat)
initUI();
initAuth();
