# Encaisser en CAD et expédier au Canada

## Où arrive l’argent ?

| Moyen choisi au checkout | Où vérifier la vente | Où recevoir les fonds |
| --- | --- | --- |
| Carte, Apple Pay, Google Pay ou Link via Stripe | [Paiements Stripe](https://dashboard.stripe.com/payments) | [Solde Stripe](https://dashboard.stripe.com/balance), puis virement au compte bancaire lié |
| PayPal | [Activité PayPal](https://www.paypal.com/myaccount/transactions/) | Solde PayPal, puis transfert vers le compte bancaire lié |

Pour commencer, utiliser un compte bancaire en CAD dédié à l’activité, après vérification de son admissibilité auprès de la banque et des prestataires. Les délais de disponibilité, les retenues et les frais dépendent du compte. Consulter les [versements Stripe](https://docs.stripe.com/payouts) et les [transferts PayPal Canada](https://www.paypal.com/ca/cshelp/article/how-do-i-get-money-out-of-my-paypal-account-help394).

Dans **Administration > Commandes**, ouvrir une commande et copier la référence Stripe ou PayPal. Pour PayPal, la référence affichée identifie la commande du prestataire. La capture a son propre identifiant. Comparer le montant en CAD, le statut, les remboursements et les frais au relevé du prestataire. Un virement peut regrouper plusieurs ventes.

## Préparer le paiement sans débiter une carte

1. Créer un [compte Stripe Canada](https://dashboard.stripe.com/register) au nom de l’exploitant. Activer la double authentification. Utiliser un environnement de test séparé. Pour l’activation commerciale, suivre les demandes de vérification du compte et renseigner la banque dans les [paramètres de versement](https://dashboard.stripe.com/settings/money-management).
2. Dans les [moyens de paiement](https://dashboard.stripe.com/settings/payment_methods), vérifier les [réseaux acceptés au Canada](https://docs.stripe.com/payments/cards/supported-card-brands), notamment Visa, Mastercard, American Express, Discover et Diners Club. Vérifier Link, Apple Pay et Google Pay. Désactiver tout autre mode tant que ses délais, annulations et remboursements n’ont pas été testés. La réservation de stock dure 30 minutes. Éviter les paiements différés au lancement.
3. Servir la boutique en HTTPS. [Enregistrer chaque domaine](https://docs.stripe.com/payments/payment-methods/pmd-registration) utilisé au checkout, y compris les sous-domaines de test. Vérifier séparément le domaine commercial. Stripe Elements affiche [Apple Pay](https://docs.stripe.com/apple-pay?platform=web) et [Google Pay](https://docs.stripe.com/google-pay?platform=web) lorsque le navigateur, l’appareil, la carte et le compte le permettent. La connexion avec Apple ou Google se configure séparément.
4. Mettre uniquement la clé publique Stripe dans le build du client. Garder les clés privées et secrets de signature côté serveur. Suivre [la configuration Stripe](009-stripe-and-oauth-setup.md) et enregistrer le [webhook](https://docs.stripe.com/webhooks) HTTPS sur `/api/v1/payments/webhook`. Sélectionner `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled` et `charge.refunded`.
5. Ouvrir un [compte PayPal Business Canada](https://www.paypal.com/ca/business). Configurer une application et un acheteur de test distincts. Suivre [la configuration PayPal](013-paypal-and-provider-testing.md) sur `/api/v1/payments/paypal/webhook`. Vérifier l’adresse de retour et les quatre événements de capture. Garder les deux prestataires dans le même environnement.
6. Tester la commande avec et sans compte. Vérifier le refus, la reprise, la 3DS, un retour sans paiement, un webhook retardé et un remboursement. Tester les deux wallets sur des appareils compatibles. Confirmer une seule commande payée, une seule réservation et une seule confirmation. Vérifier les journaux du proxy et du CDN. Exclure les paramètres de retour, les corps de requête et les secrets des traces.

La carte et le cryptogramme se saisissent dans le formulaire du prestataire. Le serveur fixe le montant en cents CAD. Le navigateur reprend la commande auprès du serveur et ne conserve plus le secret Stripe dans le brouillon de l’onglet. Une redirection ne prouve aucun règlement. En cas de doute sur un paiement, vérifier sa référence avant de rembourser, de remettre en stock ou d’expédier. Ne jamais transmettre de clé, de pièce d’identité ni de coordonnées bancaires dans un ticket.

## Livrer sans intégration payante

1. Peser et mesurer une pièce emballée puis un ensemble. Comparer plusieurs destinations canadiennes depuis Montréal. Mesurer aussi le coût de l’emballage.
2. Après paiement confirmé, vérifier la commande et la passer en préparation. Contrôler le numéro d’appartement, le code postal et le contenu du colis.
3. Acheter l’affranchissement auprès du transporteur seulement après validation du prix. À la remise du colis, renseigner le transporteur et le numéro dans la commande. Sélectionner **Expédiée**, puis **Livrée** après confirmation. Les commandes suivies par Postes Canada, UPS et FedEx proposent un lien. Pour un autre transporteur, le numéro reste disponible.
4. Contrôler le suivi en mode invité et dans le profil. Vérifier la file email et les [notifications push](012-launch-configuration.md#expédition-et-notifications). Le tarif facturé au client reste celui configuré pour le Canada. Dans l’inventaire, renseigner la part de livraison prise en charge par la boutique.

## Tester la connexion Shippo

La connexion est facultative. Le serveur de la boutique lit les étiquettes existantes. Il ne commande ni affranchissement ni ramassage. Chaque commande utilise un colis. Pour tester une commande fictive, utiliser uniquement l’environnement de recette.

1. Sauvegarder la base. Appliquer les migrations, dont `20261230010000_shippo_tracking`. Ouvrir un compte [Shippo](https://goshippo.com/) et vérifier les [transporteurs disponibles](https://docs.goshippo.com/api-reference/carriers). Configurer une [clé de test](https://docs.goshippo.com/guides/testing) dans `SHIPPO_API_KEY` côté serveur et dans la session privée de recette. Conserver Stripe en mode test. Redémarrer le serveur.
2. Créer et régler une commande de test puis la passer en préparation. Depuis la racine du dépôt, remplacer le numéro ci-dessous par celui de cette commande fictive.

   ```sh
   node scripts/shippo-sandbox.cjs BLP-TEST-ORDER
   ```

3. L’outil soumet un colis fictif de Montréal à Toronto. Il choisit le tarif de test le plus bas en CAD et crée une étiquette de test. Il ne lit aucune adresse client. Reporter `transactionId` dans **Administration > Commandes > Suivi automatique avec Shippo**. Vérifier le transporteur et le numéro après rechargement. Une étiquette de test ne permet pas de poster un colis. Les tarifs de test peuvent différer. Shippo ne simule pas la progression des scans.
4. Pour une intégration réelle, créer l’étiquette dans un flux Shippo capable de renseigner le champ `metadata` de la [transaction](https://docs.goshippo.com/api-reference/transactions/create-a-shipping-label) avec le numéro exact de commande, sans autre texte. Si le logiciel utilisé ne renseigne pas ce champ, garder le suivi manuel. Le serveur [relit la transaction](https://docs.goshippo.com/api-reference/transactions/retrieve-a-shipping-label) avec sa propre clé. Le coût et la disponibilité des transporteurs sont à vérifier avant toute activation.
5. Avec la maintenance active, une commande est revérifiée au bout de 30 minutes au plus tôt. Une instance traite un colis éligible par cycle de 10 secondes. Le premier scan en transit déclenche l’expédition. Une livraison confirmée déclenche la mise à jour finale. Si la livraison est la première information reçue, seule la notification de livraison est envoyée. Une panne entraîne une nouvelle tentative. Un retour ou un incident demande une intervention manuelle.
6. Pour interrompre le suivi, ouvrir la commande et confirmer **Passer au suivi manuel**. Avant expédition le numéro est retiré. Après expédition il reste consultable. Cette action n’annule pas l’étiquette. Vérifier séparément son éventuel remboursement avec le transporteur. Retirer la clé et redémarrer les instances pour suspendre toute synchronisation. Les colonnes ajoutées sont facultatives et restent en place lors d’un retour à la version précédente.

## Avant toute vente réelle

Vérifier identité commerciale, fiscalité, politiques publiques, domaine, frais et coordonnées de support. Confirmer les configurations de recette et de production avec [le contrôle de lancement](012-launch-configuration.md#contrôle-avant-publication). Faire un essai d’expédition avec suivi après validation du budget. Attendre l’accord explicite de l’exploitant avant la première vente. Vérifier le débit, le reçu, le suivi et le virement bancaire sur pièces.
