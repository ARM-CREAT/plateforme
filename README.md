# BOUA Admin

Plateforme de gestion : clients, devis et factures, dépenses, agenda, pointage, documents, médias (photos, vidéos, liens YouTube, Facebook et TikTok), page publique, voyages, carburant, DeCA, véhicules, scanner de documents, équipe et réservation.
Site : https://plateforme-gold.vercel.app

Langues : français, espagnol, arabe, anglais.

## Où se trouve quoi

Vercel publie le dossier `public/` (le site) et le dossier `api/` (le téléchargement des DeCA). Les deux sont nécessaires.

| Fichier | Rôle |
|---|---|
| `public/index.html` | Page d'accueil, connexion, structure de l'espace privé |
| `public/app.js` | Démarrage, navigation, installation |
| `public/cloud.js` | Firebase : comptes, données, fichiers |
| `public/modules/` | Un fichier par domaine (factures, gestion, médias, courriers…) |
| `public/page.html`, `public/page.js` | Page publique vue par les visiteurs (`/p/adresse`) |
| `public/langues/` | Traductions : texte français à gauche, traduction à droite |
| `public/style.css` | Couleurs et mise en page |
| `public/tailwind.css` | Styles de la page d'accueil, générés : ne pas modifier à la main |
| `public/sw.js` | Fonctionnement hors ligne (augmenter le numéro `CACHE` si un fichier est ajouté) |
| `api/deca.js` | Téléchargement direct du PDF d'un DeCA (`/d/…`), ouvert par le QR |
| `api/rappels.js` | Notifications du matin (facultatif) |
| `firestore.rules`, `storage.rules` | Sécurité : à publier dans la console Firebase |

| `public/lien.html`, `public/lien.js` | Pages avec lien secret : signature (`/s/…`) et espace client (`/c/…`) |

## Réglages Firebase (projet `plateforme-ee894`)

1. Authentication → Méthode de connexion → activer **Email/Mot de passe**.
2. Firestore Database → Règles → coller `firestore.rules` → Publier. **À refaire pour la version 11**, sinon le prix et le gain des voyages sont refusés.
3. Storage → Règles → coller `storage.rules` → Publier. Sans Storage, les fichiers sont limités à 700 Ko.

## Factures

- Un brouillon est modifiable et n'a pas de numéro. Le numéro est attribué à l'émission.
- Une facture émise ne se modifie plus : elle s'annule par une facture rectificative (`REC-…`).
- Émettre les factures depuis un seul appareil à la fois, connecté à internet, pour éviter deux numéros identiques.
- L'application n'est pas un système Verifactu.

## Comptes employés

- Équipe et accès → Inviter un employé : le lien marche une fois, pendant 7 jours.
- Les droits (aucun, voir, modifier) sont contrôlés par Firebase, pas seulement par l'écran.
- L'historique est écrit par l'application de chaque personne ; il n'est pas modifiable ensuite.

## Voyages et DeCA

- Voyages : « Commencer » au départ, « Terminer » à l'arrivée. La durée et les kilomètres sont calculés, et le compteur du véhicule est mis à jour.
- DeCA : obligatoire en Espagne pour le transport public national de marchandises (Orden FOM/2861/2012, Resolución de 5 de junio de 2026). Le PDF est créé dans le navigateur, gardé dans Firestore (`decapub`) et téléchargé directement par le QR.
- Un changement en route garde le même QR ; les anciennes données restent dans le PDF, marquées « SIN VALIDEZ ».
- Ne pas changer l'adresse du site : les QR déjà imprimés ne marcheraient plus.
- Un DeCA émis ne se supprime pas (conservation d'un an au minimum), il s'annule.

## Scanner et carburant

- Chaque champ « fichier » a un bouton **Scanner** : caméra (ou photo), recadrage par les 4 coins, effet document, plusieurs pages, PDF. Tout se fait sur le téléphone (`public/modules/scanner.js`).
- Carburant : un plein par ticket, avec le ticket scanné. Il compte aussi dans les dépenses (catégorie Carburant) et met à jour le compteur du véhicule. La consommation (L/100 km) se calcule entre deux pleins complets.
- Voyages : la feuille de route se scanne au départ ou à l'arrivée.
- DeCA : « Scanner un DeCA reçu » garde une copie d'un DeCA fait par quelqu'un d'autre.

## Version 11

- Nouveau style (bleu et orange du logo), menu avec icônes, bouton « + » sur téléphone, tableau de bord avec graphiques.
- Prix et gain par voyage (collection `couts`, montants hors TVA). Un chauffeur ne voit pas les prix, sauf si vous lui donnez ce droit dans Équipe et accès.
- Carte des voyages (menu « Carte ») : Leaflet. Les villes sont dans `public/donnees-carte/` (GeoNames, CC BY 4.0 ; frontières Natural Earth), sans service extérieur. Le fond détaillé vient d'OpenStreetMap ; sinon un fond simple s'affiche.
- Bilan du mois en PDF, en espagnol ou en français. Document interne, pas une déclaration.
- Notifications : une par jour à l'ouverture du site, sans réglage.

### Notifications même quand le site est fermé (facultatif)

1. Firebase → Paramètres du projet → Comptes de service → « Générer une nouvelle clé privée ». Un fichier JSON se télécharge.
2. Vercel → projet → Settings → Environment Variables → nom `FIREBASE_SERVICE_ACCOUNT`, valeur : tout le contenu du fichier JSON → Save, puis Redeploy.
3. Dans le site : Paramètres → Notifications → « Activer sur cet appareil », puis « Envoyer un essai ».

**Cette clé donne accès à toutes les données. Ne la mettez jamais dans GitHub et ne l'envoyez à personne.** Supprimez le fichier de l'ordinateur ensuite.
Vercel lance `api/rappels.js` une fois par jour, entre 6 h et 7 h UTC (7 h – 8 h en Espagne l'hiver, 8 h – 9 h l'été).

## Version 10

- Défilement infini dans toutes les listes (voyages, médias, pointage, historique, documents…) : 30 lignes, puis la suite en descendant.
- Documents → « Tous les scans du site » regroupe tous les scans (tickets, feuilles de route, DeCA, justificatifs, médias). Les fichiers scannés s'appellent `scan-…`.
- Scanner : prise de photo automatique quand la feuille est trouvée et immobile (bouton « Auto »), et bords trouvés automatiquement.

## Anciens modules (retirés en version 8 et 9)

Version 8 : rapports, employés, congés, projets, tâches et notes. Version 9 : clients, courriers, catalogue et contrats (le client s'écrit maintenant sur la facture ; Paramètres → « Fermer les anciens liens » ferme les anciens espaces clients). Leurs anciennes données restent dans Firebase (`users/…/taches`, `notes`, `projets`, `employes`, `conges`, `clients`, `courriers`, `catalogue`, `contrats`) mais ne sont plus lisibles par le site.

## Signature en ligne

Signature électronique simple : nom, dessin et date fixée par le serveur. Le document envoyé ne peut plus être changé.

## Application Android (facultatif)

`npm install`, puis `npx cap add android` et `npx cap open android`.

## Connexion (version 13)
- Le propriétaire tape seulement son mot de passe. Il est vérifié par Firebase sur les comptes listés dans `public/modules/config.js` (`COMPTES`). Ne jamais écrire le mot de passe dans le code.
- Changer le mot de passe : Paramètres → Mon compte. Oublié : console Firebase → Authentication → Users → ⋮ → Reset password.
- Les employés déjà inscrits entrent par `/?equipe=1` avec leur propre compte.
