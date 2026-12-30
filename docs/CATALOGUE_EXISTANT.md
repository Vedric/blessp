# Catalogue et médias existants

Inventaire du 18 septembre 2026. Les photos des produits sont déjà dans le dépôt ; il n’est pas nécessaire de les redemander pour préparer le catalogue. Cette inspection porte sur les fichiers et leurs références dans le code, pas sur un inventaire physique ni sur une base commerciale.

## Repères dans l’arborescence

| Emplacement | Contenu et rôle |
| --- | --- |
| `client/public/img/` | 29 fichiers : 13 photos distinctes utilisées par les fiches, une photo de marque, logos et éléments graphiques. Source publique effectivement copiée dans le build. |
| `client/public/video/` | Vidéo de marque en MP4 et WebM, utilisée sur l’accueil. |
| `img/` | 27 fichiers historiques, tous identiques octet par octet à leur homonyme dans `client/public/img/`. Aucune photo produit supplémentaire. |
| `video/` | Copie historique du MP4 public, identique octet par octet. |
| `server/prisma/seed.ts` | Huit fiches de démonstration, descriptions, prix, galeries, tailles, couleurs et stock synthétique. Le catalogue est volontairement ignoré en production. |
| `server/prisma/schema.prisma` et `migrations/` | Modèles produits, variantes, commandes et mouvements de stock. |
| `client/src/pages/` et `components/` | Boutique, fiches, galeries, panier, compte et administration. L’accueil réutilise les photos du catalogue et `blessp_story.jpeg`. |
| `server/src/features/` et `core/` | API métier et infrastructure. Les produits renvoyés par l’API proviennent de PostgreSQL. |
| `client/tests/`, `server/tests/` | Parcours navigateur, tests unitaires et intégration. Les données y sont synthétiques. |
| `docs/`, `scripts/`, `config/`, `.github/` | Documentation, outils de lancement, exemple de revue commerciale et workflows. |
| `artifacts/`, rapports, couvertures et répertoires de build | Preuves et fichiers produits par les validations ; leurs captures ne constituent pas un autre shooting produit. |

L’exploration a aussi inclus les copies de travail locales cachées, sans les modifier. Une ancienne version JPEG de `pink_hoody_1` y subsiste : c’est une capture avec bandes noires et barre de téléphone, pas une nouvelle vue produit. Le PNG public actuel reprend le détail sans ces bordures.

Le parcours des fichiers locaux a exclu le contenu des dépendances `node_modules` et des objets internes `.git`. Aucun fichier CSV, Excel ou ODS d’inventaire commercial n’a été trouvé dans ce périmètre.

## Fiches déjà préparées

Les montants ci-dessous sont ceux du **seed de démonstration**, pas des prix de vente validés.

| Fiche existante | Photos associées | Prix de démonstration, CAD |
| --- | --- | --- |
| Classic Black Hoodie | `black_hoody_1`, `black_hoody_2`, `black_hoody_3` | 89,99 |
| Ocean Blue Hoodie | `blue_hoody_1`, `blue_hoody_2` | 89,99 |
| Rose Pink Hoodie | `pink_hoody_2`, `pink_hoody_1.png` | 89,99 |
| Rose Pink Pants | `pink_hoody_1.png` | 69,99 |
| Essential Blue Pants | `blue_pants_1` | 69,99 |
| Black Hoodie & Pants Set | `black_hoody_n_pants_1`, `black_hoody_n_pants_2` | 149,99 |
| Blue Hoodie & Pants Set | `blue_hoody_n_pants_1` | 149,99 |
| Pink Hoodie & Pants Set | `pink_hoody_n_pants_1`, `pink_hoody_n_pants_2` | 149,99 |

Chaque fiche propose actuellement S, M, L et XL dans sa couleur, avec 20 unités initiales par variante au premier seed. Cela représente 32 variantes de démonstration. Ces quantités et tailles ne prouvent pas le stock disponible. Aucun pantalon noir vendu seul n’est défini dans ce seed, même si le pantalon apparaît sur les photos d’ensemble.

## Photos vérifiées

Les 13 photos produit ont été ouvertes et examinées visuellement. Tous les fichiers raster publics ont passé une vérification de décodage. Aucun chemin d’image du seed ne manque ; les 13 fichiers produits sont également présents à l’identique dans le build local inspecté.

| Fichier public | Dimensions, pixels | Taille, octets |
| --- | --- | --- |
| [black_hoody_1.jpeg](../client/public/img/black_hoody_1.jpeg) | 1365 × 2047 | 63,533 |
| [black_hoody_2.jpeg](../client/public/img/black_hoody_2.jpeg) | 946 × 1372 | 89,222 |
| [black_hoody_3.jpeg](../client/public/img/black_hoody_3.jpeg) | 1365 × 2047 | 83,238 |
| [black_hoody_n_pants_1.jpeg](../client/public/img/black_hoody_n_pants_1.jpeg) | 946 × 1345 | 75,716 |
| [black_hoody_n_pants_2.jpeg](../client/public/img/black_hoody_n_pants_2.jpeg) | 1365 × 2047 | 78,486 |
| [blue_hoody_1.jpeg](../client/public/img/blue_hoody_1.jpeg) | 1365 × 2047 | 127,385 |
| [blue_hoody_2.jpeg](../client/public/img/blue_hoody_2.jpeg) | 1404 × 2047 | 139,270 |
| [blue_hoody_n_pants_1.jpeg](../client/public/img/blue_hoody_n_pants_1.jpeg) | 1364 × 2046 | 766,657 |
| [blue_pants_1.jpeg](../client/public/img/blue_pants_1.jpeg) | 1430 × 2046 | 163,974 |
| [pink_hoody_1.png](../client/public/img/pink_hoody_1.png) | 599 × 773 | 435,033 |
| [pink_hoody_2.jpeg](../client/public/img/pink_hoody_2.jpeg) | 1336 × 2048 | 123,838 |
| [pink_hoody_n_pants_1.jpeg](../client/public/img/pink_hoody_n_pants_1.jpeg) | 1282 × 1867 | 84,827 |
| [pink_hoody_n_pants_2.jpeg](../client/public/img/pink_hoody_n_pants_2.jpeg) | 1332 × 2048 | 56,593 |

## Points à compléter à partir de l’existant

- Valider les prix et compter les quantités par taille et couleur ; reprendre les photos existantes.
- Confirmer les noms commerciaux, la composition, les mesures, l’entretien et les caractéristiques. Les mentions actuelles « coton biologique », « 400/380 GSM », broderie et résistance à la décoloration ne sont pas démontrées par les photos.
- Pour chaque taille et couleur, identifier les lots emballés à part et les ensembles préparés avec les pièces du rayon. Appliquer le [guide des stocks](runbooks/011-inventory.md).
- Améliorer les vues si possible : le pantalon rose dispose surtout d’un détail, partagé avec le hoodie ; le pantalon bleu n’a qu’un détail et l’ensemble bleu une seule vue arrière. Les autres photos existantes peuvent déjà enrichir les galeries, sans attendre un nouveau shooting.
- Le PNG rose est plus petit (599 × 773) mais pèse environ 425 Kio ; l’ensemble bleu pèse environ 749 Kio. Préparer ultérieurement des formats et tailles adaptés à l’affichage en conservant les originaux.
- Rapprocher les fiches avec les produits réellement vendus, puis les enregistrer par le parcours administratif. Ne pas lancer le seed de démonstration pour remplir la production.

Les médias locaux sont livrés avec l’application ; un service externe de stockage d’images n’est pas nécessaire pour exploiter ce catalogue existant.

## Parcours des recommandations (20 septembre 2026)

La section « Compléter le look » présente désormais le prix de chaque article et un lien vers sa fiche pour sélectionner taille et couleur. Elle ne promet plus une réduction de 10 % absente du calcul serveur et n’ajoute plus silencieusement deux premières variantes au panier. Une panne de recommandations ne bloque pas la fiche principale. Les noms longs reviennent à la ligne sur mobile, y compris dans les produits associés.

Les photos ne suffisent pas à confirmer les prix, les quantités ni la composition des ensembles.

## Calculer les marges dans l’inventaire privé

Saisir le coût d’achat unitaire en CAD sur chaque fiche. Le prix et le coût valent pour toutes ses tailles. Le point et la virgule sont acceptés, avec deux décimales au maximum. Laisser la case vide si le coût reste à vérifier. Un zéro indique un coût nul confirmé.

Pour un ensemble, laisser le coût du lot vide pour additionner le chandail et le pantalon de la même couleur. Saisir le coût du pantalon noir sur la fiche de l’ensemble noir. Si le fournisseur facture le lot à un autre prix, saisir le coût total du lot. Effacer ce montant pour revenir à la somme des pièces. Cette règle vaut pour les stocks partagés et séparés.

La [fonction de calcul](../scripts/inventory-margins.cjs) soustrait le coût du prix de vente avant taxes. Elle divise cette marge brute par le prix de vente pour obtenir le pourcentage. Un ensemble vendu 119 CAD avec un coût de 52 CAD dégage 67 CAD, soit 56,30 %. Si le prix ou le coût manque, la marge reste en attente.

La **marge nette estimée par vente** déduit trois frais de la marge brute. Renseigner les trois montants en CAD, y compris les zéros. Un montant manquant ou invalide laisse le net en attente.

* **Paiement**. Saisir la commission réelle dans le champ fixe et laisser le taux vide. Pour une estimation, saisir le forfait et le taux en pourcentage. Le taux facultatif s’applique au prix du produit avant taxes. La commission variable est arrondie au centime. Si la commission porte sur un total incluant taxes et port, utiliser le montant réel.
* **Emballage**. Indiquer le coût des fournitures pour cette vente.
* **Livraison**. Indiquer la part restant à payer après la contribution du client. Si la livraison est offerte, saisir le coût entier du transport.

Un ensemble supporte les frais de sa propre fiche une seule fois. Répartir les frais communs d’un colis entre les articles vendus séparément. Avec 9 CAD de frais sur l’ensemble de l’exemple, il reste 58 CAD, soit 48,74 % des 119 CAD. Les remises, retours, frais généraux et impôts restent hors de cette estimation.

Les sauvegardes et la copie JSON contiennent les coûts et les frais. Garder cette copie privée. L’export CSV exclut les champs de coût, les frais et les marges. Éviter aussi d’inscrire ces montants dans les notes, qui figurent dans le CSV.

## Préparer et contrôler les données commerciales

Le modèle versionné [catalogue.example.csv](../config/catalogue.example.csv) reprend les huit noms de référence et 32 variantes d’exemple. Les décisions, prix et quantités sont volontairement vides. Il ne contient aucune valeur commerciale approuvée. Le tableau local du 20 septembre utilise le même format et reste compatible.

Créer une copie de travail (commande à exécuter une seule fois, sans écraser un fichier déjà renseigné) :

```sh
mkdir -p artifacts
cp -n config/catalogue.example.csv artifacts/catalogue-a-renseigner.csv
npm run catalogue:check -- artifacts/catalogue-a-renseigner.csv
```

Ouvrir le CSV en UTF-8, avec le point-virgule comme séparateur. Conserver les huit en-têtes et leur ordre ; une cellule de notes peut contenir un point-virgule ou un retour à la ligne si le logiciel l’entoure correctement de guillemets.

| Colonne | Saisie attendue |
| --- | --- |
| `produit_existant_a_valider` | Conserver le nom de référence pour le rapprochement. Le nom commercial final reste à confirmer dans l’administration. Une nouvelle fiche absente du modèle nécessite d’étendre cette revue. |
| `couleur_exemple_a_valider`, `taille_exemple_a_valider` | Remplacer les exemples par les variantes réelles ; supprimer ou ajouter des lignes selon le besoin. Garder au moins une ligne pour chaque produit, même exclu. |
| `variante_reellement_vendue_oui_non` | Écrire `oui` ou `non`. Seule la ligne complémentaire `Black Pants` prend la valeur `interne`. |
| `prix_unitaire_CAD_a_confirmer` | Pour une variante vendue : prix positif, par exemple `85,50` ou `85.50`, sans symbole ni séparateur de milliers. Même prix pour toutes les variantes d’un produit. |
| `quantite_physique_vendable` | Entier de 0 à 1000000 pour une pièce vendue, interne ou un lot séparé. Zéro signifie rupture. Laisser vide pour un ensemble partagé. |
| `ensemble_stock_separe_ou_partage` | Pour un ensemble vendu, choisir `separe` si les lots sont réservés ou `partage` si les pièces sont communes. Laisser vide pour une pièce. |
| `notes` | Informations de préparation, sans secrets ; 2000 caractères au maximum. |

Pour une variante exclue (`non`), laisser prix, quantité et règle de stock vides. Un ensemble partagé a son propre prix. La quantité disponible est la plus petite des deux quantités des pièces de même taille et couleur. Compter chaque pièce une seule fois.

| Ensemble | Hoodie | Pantalon |
| --- | --- | --- |
| Bleu | Ocean Blue Hoodie | Essential Blue Pants |
| Rose | Rose Pink Hoodie | Rose Pink Pants |
| Noir | Classic Black Hoodie | Black Pants |

Pour le noir partagé, ajouter une ligne `Black Pants` par taille concernée avec `interne`, sans prix ni règle de stock. Cette pièce reste inactive à la vente seule. Dans la boutique, créer la fiche interne avec un prix technique conforme au formulaire et la garder inactive. Pour le bleu et le rose partagés, renseigner les deux fiches à l’unité. Le CSV contrôle ces correspondances. Configurer ensuite les liens dans [Gestion des stocks](runbooks/011-inventory.md).

Le contrôle détecte notamment les cellules manquantes, variantes dupliquées, prix contradictoires, montants invalides, limites incompatibles avec l’administration et décisions d’ensemble non résolues. Les numéros signalés sont ceux des **enregistrements CSV**, en-tête compris ; une note sur plusieurs lignes ne compte que pour un enregistrement. Une erreur donne le code de sortie 1 (usage incorrect : 2). Les tests de cet outil sont exécutés par `npm run test:scripts` et par la CI.

Pour obtenir une préparation JSON avec les prix convertis exactement en cents :

```sh
node scripts/check-catalogue.cjs artifacts/catalogue-a-renseigner.csv --json
```

Les variantes normalisées ne sont émises que si tous les contrôles réussissent. Le statut reste `preparation_only` : l’outil ne se connecte à aucune base, ne modifie aucun fichier et ne publie aucun produit. Une réussite ne confirme ni l’exactitude du comptage ni les caractéristiques, photos, règles fiscales ou mentions légales.

Après revue, saisir les données dans l’administration et vérifier les fiches publiques. Sur une base avec des commandes, **ne pas recopier le stock physique par-dessus le stock disponible** : rapprocher les réservations et suivre le [parcours de gestion des stocks](runbooks/011-inventory.md). Cet outil n’est pas un import ni un ajustement d’inventaire en production.
