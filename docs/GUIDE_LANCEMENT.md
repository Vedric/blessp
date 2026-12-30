# Lancer BLE$$ P en partant de zéro

La boutique est prévue à Montréal. Le lancement vise uniquement le Canada avec paiement en CAD. Les produits sont disponibles. La société, les fournisseurs, les prix et les quantités vendables restent à confirmer.

## Ce que tu peux préparer pour 0 CAD

1. Pars du [tableau des variantes](../config/catalogue.example.csv). Vérifie les huit fiches et les 32 lignes proposées avec les articles devant toi. Corrige les tailles et les couleurs, puis renseigne le prix et la quantité vendable. Note « non » pour les variantes exclues. Garde le fichier rempli hors du dépôt public.
2. Compte chaque exemplaire une seule fois. Pour des lots emballés à part, choisis le stock séparé. Pour un ensemble préparé à la commande, choisis le stock partagé et compte les deux pièces par taille et couleur. Consulte le [guide des stocks](runbooks/011-inventory.md).
3. Pèse un colis léger et un ensemble. Demande des devis depuis Montréal pour plusieurs destinations, y compris les régions éloignées. Les valeurs 9,95 CAD et 100 CAD servent à tester. Choisis ensuite un tarif national viable et un délai que tu peux tenir. Si un tarif unique ne convient pas, prévoir un calcul par zone avant ouverture.
4. Je recommande de préparer un retour sous 30 jours pour les changements d’avis, avec étiquettes et sans usage, après contact par formulaire. Prévoir le retour à la charge de la boutique pour une erreur de préparation et examiner à part les frais des autres retours. Faire valider les conditions, les exceptions, les garanties et les modalités de remboursement avant publication. Le site ne génère pas d’étiquette.
5. Pour le nom, je privilégie **shopblessp.ca**. Vérifie à nouveau sa disponibilité et les [conditions de CIRA](https://www.cira.ca/en/ca-domains/register-your-ca/) le jour de l’achat. Le nom reste une proposition. Attends d’avoir fixé le budget et la propriété du compte. Prévois une adresse de support sur le domaine une fois enregistré.

Pour vérifier la feuille remplie depuis le dépôt, utilise `node scripts/check-catalogue.cjs artifacts/catalogue-a-renseigner.csv`. Ce contrôle ne publie rien. Un prix ou une quantité d’exemple ne constitue jamais une validation du stock.

## 1. Poser les bases de la boutique

À préparer, même si certaines réponses sont encore « à décider » :

- Entreprise encore en projet à Montréal (Québec) : préparer l’identité et les coordonnées qui pourront figurer sur le site.
- Livraison au Canada uniquement et encaissement en CAD confirmés pour le lancement.
- Reprendre les photos et les huit fiches recensées dans [le catalogue existant](CATALOGUE_EXISTANT.md), puis valider prix, stock physique, dimensions/poids des colis et adresse de départ des expéditions.
- Conditions souhaitées de livraison et de retour : tarifs, délais, frais de retour, échanges et remboursement de la livraison.
- Budget mensuel maximal pour les services, en précisant la devise du budget, et ordre de grandeur des commandes attendues.

**Résultat attendu :** une fiche commerciale assez précise pour choisir les services et chiffrer leurs coûts. La province et la situation réelle de l’entreprise permettront aussi de faire vérifier les inscriptions et règles fiscales applicables. La page de l’[Agence du revenu du Canada sur l’inscription à la TPS/TVH](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/when-register-charge.html) est un point de départ ; elle ne tranche pas à elle seule toutes les obligations provinciales de la boutique.

## 2. Choisir les services et le nom de domaine

Nous comparerons les offres au moment du choix, à partir du budget et des besoins de résidence des données. Le projet a besoin d’un hébergement exécutant l’application Node/Docker et PostgreSQL, avec HTTPS, sauvegardes et secrets protégés. Un hébergement des seuls fichiers du frontend ne suffit pas : Express sert aussi l’API et les réponses nécessaires au référencement.

La liste à prévoir est courte :

| Service | Ce que tu fais | Ce que je prépare et vérifie |
| --- | --- | --- |
| Domaine | Choisir le nom, vérifier sa disponibilité et l’enregistrer sur ton compte | Configuration DNS du site et des services d’email, redirection vers le domaine principal |
| Hébergement et base | Choisir l’offre et ouvrir le compte après estimation | Préproduction séparée, image Docker, base privée, secrets, migrations, HTTPS et déploiement |
| Boîte support | Créer une boîte que tu consulteras pour répondre aux clients | Adresse publique cohérente et destinataire du formulaire de contact |
| Emails automatiques | Choisir Resend ou Postmark, transports déjà présents dans le code | Domaine d’envoi, configuration et essais d’inscription/récupération/commande |
| Stripe | Ouvrir le compte et renseigner les informations demandées par Stripe | Clés de test, webhook et parcours de paiement ; configuration commerciale après recette |
| PayPal | Ouvrir le compte de l’exploitant et préparer une application sandbox | Intégration distincte pour le Canada, notifications, capture, annulation et remboursement |
| Médias | Fournir photos et contenus dont tu disposes des droits | URLs durables, formats/poids et contrôle d’affichage du catalogue |

La connexion Apple demande un Services ID associé à un App ID principal activé pour cette capacité, selon la [configuration officielle pour le web](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web). L’[adhésion Apple Developer](https://developer.apple.com/help/account/membership/program-enrollment) est annoncée à 99 USD par an, avec prix local éventuel, au 20 septembre 2026. Prévoir ce poste et la configuration développeur pour activer la connexion demandée. Le paiement Apple Pay possède sa [configuration propre chez Stripe](https://docs.stripe.com/apple-pay?platform=web), notamment l’enregistrement du domaine pour Elements.

Conserve la propriété des comptes, active leur authentification renforcée et conserve leurs moyens de récupération. Les clés privées seront installées dans les paramètres protégés de l’hébergement, jamais collées dans une conversation ou un fichier Git. Pour chaque console choisie, je pourrai ensuite indiquer précisément les écrans et champs à renseigner.

**Résultat attendu :** services choisis, coût initial et récurrent compris, accès disponibles. Le lancement complet inclut Google, Apple, PayPal et les notifications par appareil. Les outils marketing restent facultatifs.

## 3. Monter une boutique de préproduction

Il s’agit d’une copie de recette sur une URL distincte, avec sa propre base, ses secrets et ses données synthétiques. Son accès sera limité aux personnes qui testent ; un simple `noindex` ne constitue pas une protection d’accès.

Je préparerai l’application et les migrations selon le [guide de déploiement](deployment.md). Les domaines publics du site et des liens email devront correspondre à cet environnement. Nous configurerons le premier administrateur et son MFA, puis les tarifs approuvés et la boîte support selon le [guide de configuration](runbooks/012-launch-configuration.md).

**Résultat attendu :** une URL HTTPS de recette accessible, une connexion administrateur fonctionnelle, une base isolée et une révision de code identifiable.

## 4. Brancher paiement et emails

Stripe sera d’abord relié en environnement de test, avec clés publiques, privées et webhook du même environnement. Les essais utiliseront les [moyens de paiement de test Stripe](https://docs.stripe.com/testing). Le [guide Stripe du projet](runbooks/009-stripe-and-oauth-setup.md) indique les variables et les quatre événements pris en charge. Nous garderons ces essais dans la préproduction séparée.

Pour les emails, nous ajouterons les enregistrements DNS fournis par le prestataire et attendrons sa validation du domaine. Avec Resend, cette vérification est décrite dans la [documentation des domaines](https://resend.com/docs/dashboard/domains/introduction). La boîte de réception du support et le service d’envoi automatique remplissent deux fonctions différentes : configurer l’envoi ne crée pas, à lui seul, une boîte de travail pour répondre aux clients.

**Résultat attendu :** paiement de test rapproché de la commande, notification reçue, inscription vérifiée par email et récupération de compte réussie. Nous vérifierons également les refus, remboursements, événements retardés et reprises d’email. Les emails d’authentification sont maintenant disponibles en français et en anglais ; leur langue suit celle choisie au moment de la demande et reste portée par le lien de confirmation. Leur réception chez les vrais destinataires reste à vérifier.

## 5. Finaliser les règles et le catalogue

Le calcul par destination est disponible pour des prix hors taxe et un catalogue au régime uniforme. Aucun taux commercial n’est préinstallé. Fais valider la situation de la future entreprise, les règles par province et territoire, les coupons, le transport et les justificatifs. Suis ensuite le [guide de configuration](runbooks/012-launch-configuration.md).

Complète les textes français et anglais sur les délais, les retours, la confidentialité et l’identité de l’entreprise. La boutique indique encore que les conditions restent à confirmer. Le contrôle de publication détecte ces mentions. L’administration rembourse le solde restant. Tester la procédure sur un colis réel et un retour avant ouverture.

Nous renseignerons ensuite chaque produit et variante avec son prix et son stock réel. La remise en stock après retour nécessite une inspection et une décision explicite. Nous établirons une procédure utilisable pour préparer, expédier et traiter le retour d’une commande, y compris lorsqu’une étape est manuelle.

**Résultat attendu :** prix et taxes cohérents, textes approuvés, stock rapproché du physique, photos disponibles et procédure de commande réalisable de bout en bout.

## 6. Faire la recette avant ouverture

Je rejouerai les parcours sur les vrais services de préproduction : invité et membre, inscription, connexion, mot de passe oublié, panier, coupon, paiement, stocks, support et administration. Nous compléterons les tests automatisés par des essais sur téléphones physiques et avec un lecteur d’écran, ainsi que par la réception effective des emails.

Il faudra aussi restaurer une sauvegarde sur une base isolée, recevoir une alerte de test, vérifier une reprise après redémarrage et mesurer une charge correspondant au trafic attendu. Les essais de charge utiliseront des fournisseurs simulés pour les opérations externes ; ils ne bombarderont pas Stripe ni les destinataires d’emails.

**Résultat attendu :** preuves datées sur une version précise, aucun blocage de lancement ouvert et responsables identifiés pour le support et l’exploitation. Les preuves locales existantes restent consultables dans le [rapport de lancement](audits/2026-09-16/LANCEMENT.md).

## 7. Préparer puis ouvrir la production

Une fois les étapes précédentes validées, nous préparerons une base commerciale propre et les identifiants de production. Les variables publiques de paiement sont intégrées à la compilation : l’image de production devra être construite avec les bonnes valeurs. Je vérifierai les changements entre préproduction et production et le déploiement sur la version finale.

Nous compléterons `config/launch.json` à partir de son exemple seulement lorsque les points de revue sont réellement clos. Le contrôle `npm run check:launch -- --static`, puis le contrôle complet dans l’environnement configuré, devront réussir. Ces commandes contrôlent la configuration ; elles ne remplacent pas les essais des fournisseurs.

L’ouverture publique sera une étape explicite après examen du résultat. Aucun seed de démonstration ne doit alimenter le catalogue commercial. La première période d’exploitation demandera un suivi des commandes, réservations, emails, erreurs et demandes de support.

**Résultat attendu :** domaine public opérationnel, version déployée vérifiée, fonctionnement commercial observé et procédure de reprise connue.

## Notre prochaine étape

Commence par le comptage des produits et les devis de livraison. Les tests externes viendront sur une préproduction protégée. Ne communique ni mot de passe ni clé privée dans le dépôt ou par message.

La [checklist de lancement](LAUNCH_CHECKLIST.md) reste la liste de référence des points ouverts. Ce guide donne leur ordre de traitement et ne coche aucune validation à ta place.
