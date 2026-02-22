# MonPatrimoine Montres

Outil de gestion patrimoniale horlogère — analyse, qualification et suivi de collection.

## Stack

- **Vite** — build tool + dev server
- **Vitest** — tests unitaires
- **Vanilla JS ESM** — pas de framework, imports natifs
- **localStorage** — persistance locale (conformité RGPD)

## Structure

```
monpatrimoine/
├── src/
│   ├── engine/
│   │   └── engine.js        # Moteur de calcul pur (testable sans DOM)
│   ├── state/
│   │   └── AppState.js      # État centralisé + localStorage
│   ├── renderers/
│   │   └── renderers.js     # Fonctions de rendu DOM
│   ├── ui/
│   │   └── ui.js            # Interactions utilisateur
│   └── main.js              # Point d'entrée
├── tests/
│   └── engine.test.js       # 65 tests unitaires
├── index.html
├── vite.config.js
├── netlify.toml             # Déploiement Netlify
└── vercel.json              # Déploiement Vercel
```

## Installation

```bash
# Prérequis : Node.js ≥ 18
node --version

# Installer les dépendances
npm install
```

## Développement local

```bash
npm run dev
# → http://localhost:3000
```

## Tests

```bash
npm test              # Run une fois
npm run test:watch    # Mode watch (relance à chaque sauvegarde)
```

## Build de production

```bash
npm run build
# → génère le dossier dist/
npm run preview       # Prévisualiser le build avant déploiement
```

## Déploiement

### Netlify (recommandé — gratuit)

1. Créer un compte sur [netlify.com](https://netlify.com)
2. "Add new site" → "Import an existing project" → connecter GitHub
3. Settings détectés automatiquement via `netlify.toml` :
   - Build command : `npm run build`
   - Publish directory : `dist`
4. Deploy ✓

### Vercel (alternative)

1. Créer un compte sur [vercel.com](https://vercel.com)
2. "New Project" → importer le repo GitHub
3. Settings détectés via `vercel.json`
4. Deploy ✓

### GitHub Pages

```bash
npm run build
# Pousser le dossier dist/ sur la branche gh-pages
# Ou utiliser l'action GitHub : peaceiris/actions-gh-pages
```

## Workflow Git recommandé

```bash
git init
git add .
git commit -m "feat: initial MonPatrimoine architecture"
git remote add origin https://github.com/votre-compte/monpatrimoine.git
git push -u origin main
# → Netlify/Vercel déploie automatiquement à chaque push sur main
```
