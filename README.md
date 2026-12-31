# Eagle Expenses

Application web de suivi de dépenses personnelles, accessible sur Mac et iPhone via le navigateur.

## Fonctionnalités

- Tableaux des dépenses et revenus par mois
- Tableau de bord : graphiques de synthèse (6 derniers mois) et résumé par catégorie
- Catégories modifiables avec couleurs ; une opération peut avoir **plusieurs catégories**
- Comptes courant et épargne avec solde calculé
- Dépenses isolées par voyage / vacances
- Types d'opérations : Dépense, Revenu, Transfert (entre vos comptes), Tiers (avances et remboursements)
- Tableau des dettes : suivi automatique des avances et remboursements avec vos proches
- Profil utilisateur : clic sur votre nom pour voir/modifier votre nom et votre e-mail, et vous déconnecter
- Saisie multiple sans CSV dans l'onglet Importer (avec vos catégories et types)
- Import semi-automatique des dépenses Tricount via fichier CSV (avec aperçu, confirmation et ignore des doublons)
- Synchronisation des données entre appareils via Supabase (actualisation à l'ouverture)

## Checklist de configuration (dans l'ordre)

1. **Créer le projet Supabase** sur [supabase.com](https://supabase.com).
2. **Exécuter le schéma** : dans le dashboard du projet, **SQL Editor** → coller le contenu de `supabase/schema.sql` → **Run**. Le script est ré-exécutable (il recrée les policies).
3. **Configurer l'authentification Supabase** : **Authentication → Sign In / Providers** → e-mail activé, confirmation e-mail activée (défaut). Puis **Authentication → URL Configuration** :
   - **Site URL** : `https://arthurjqs.github.io/Expenses/`
   - **Redirect URLs** : ajouter `https://arthurjqs.github.io/Expenses/` (ainsi que `http://localhost:8000` si vous testez en local).
4. **Vérifier `config.js`** : l'URL du projet et la clé **publishable** y sont déjà renseignées (clé publique par conception ; ne jamais y mettre de clé `service_role` ou `sb_secret_…`).
5. **Fusionner la pull request** dans `main`.
6. **Activer GitHub Pages** : dans le dépôt → **Settings → Pages → Build and deployment → Deploy from a branch → Branch : `main` /(root) → Save**.
7. **Ouvrir l'application** : `https://arthurjqs.github.io/Expenses/`.

## Test de bout en bout avant usage

- Créer un compte, cliquer le lien de confirmation e-mail, se connecter puis se déconnecter.
- Créer, modifier et supprimer : un compte, une catégorie, un voyage, une opération.
- Créer un **second compte** : il ne doit voir aucune donnée du premier.
- Importer un CSV représentatif : colonnes manquantes, montants négatifs, dates ambiguës, doublons → vérifier l'aperçu puis confirmer.
- Sur Mac **et** iPhone : vérifier que la session est conservée après actualisation et que les messages d'erreur sont clairs.

## Mise à jour d'une installation existante

Re-exécutez `supabase/schema.sql` dans le **SQL Editor** de Supabase : le script ajoute les types « Transfert » et « Tiers » ainsi que les colonnes nécessaires.

## Notes de conception

- Pas de Realtime : les données sont rechargées à l'ouverture, après connexion et après chaque modification.
- Les transferts entre comptes et les opérations « Tiers » ne comptent pas comme dépenses ou revenus, mais ils mettent à jour les soldes des comptes.
- Dans le résumé par catégorie, une opération avec plusieurs catégories compte dans **chacune** de ses catégories.
- Partage multi-utilisateurs : évolution future (espaces de travail + membres) ; `user_id` reste simple pour l'instant.

## Format d'import CSV

Le fichier CSV doit contenir **un seul tableau** avec les colonnes : `date`, `label`, `amount`, `categories` (facultatif).
- Dates : `JJ/MM/AAAA` ou `AAAA-MM-JJ`
- Montants : `42,50` ou `42.50`
- Plusieurs catégories : séparées par `|` dans la colonne `categories` (ex. `Restaurants|Extra`)
- Les noms de catégories doivent correspondre à ceux de l'onglet **Catégories**

Voir [import-modele.csv](import-modele.csv) pour un exemple.

## Import Tricount

Tricount ne propose plus d'export CSV officiel. Utilisez un outil tiers comme [tricount-exporter](https://tricount-exporter.pages.dev/) pour produire un CSV traité **localement** dans l'application (aperçu avant écriture). Ne transmettez aucun jeton Supabase à un service tiers.

## Développement

- HTML / CSS / JavaScript sans framework, graphiques SVG maison.
- **CI GitHub Actions** : vérification de la syntaxe JavaScript et tests du parseur CSV à chaque push et pull request (aucun secret).
- En local : `node tests/csv.test.js`.
