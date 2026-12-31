# Expenses

Application web de suivi de dépenses personnelles, accessible sur Mac et iPhone via le navigateur.

## Fonctionnalités

- Tableaux des dépenses et revenus par mois
- Tableau de bord : graphiques de synthèse (6 derniers mois) et résumé par catégorie
- Catégories modifiables avec couleurs (dépenses et revenus)
- Comptes courant et épargne avec solde calculé
- Dépenses isolées par voyage / vacances
- Import semi-automatique des dépenses Tricount via fichier CSV
- Synchronisation des données entre appareils via Supabase

## Configuration Supabase (une seule fois)

1. Créez un projet gratuit sur [supabase.com](https://supabase.com).
2. Renseignez l'URL du projet et la clé **publishable** dans `config.js` (cette clé est publique par conception ; les données sont protégées par les règles de sécurité RLS du schéma).
3. Dans le dashboard du projet Supabase, ouvrez **SQL Editor**, collez le contenu de `supabase/schema.sql` et cliquez sur **Run**.
4. Dans l'application, créez un compte avec votre e-mail (confirmez-le si Supabase vous le demande), puis connectez-vous.

## Mise en ligne (GitHub Pages)

1. Fusionnez la pull request dans `main`.
2. Sur GitHub, dans le dépôt : **Settings → Pages → Build and deployment → Deploy from a branch → Branch : `main` /(root) → Save**.
3. L'application est alors accessible sur `https://<votre-pseudo>.github.io/Expenses/`.

## Import Tricount

Tricount ne propose plus d'export CSV officiel. Utilisez un outil tiers comme [tricount-exporter](https://tricount-exporter.pages.dev/) pour produire un CSV, puis importez-le dans l'onglet **Importer** de l'application.

## Développement

- HTML / CSS / JavaScript sans framework, graphiques SVG maison.
- Test du parseur CSV : `node tests/csv.test.js`.
