/**
 * main.js — Point d'entrée de l'application
 *
 * Responsabilités :
 *   1. Initialise AppState (charge localStorage)
 *   2. Initialise l'UI (attache les listeners, auto-login)
 *
 * C'est le seul fichier importé depuis index.html.
 * Vite le détecte et construit le graph de dépendances complet.
 */

import { AppState } from './state/AppState.js';
import { initUI }   from './ui/ui.js';

// Ordre strict : state avant UI
AppState.init();
initUI();
