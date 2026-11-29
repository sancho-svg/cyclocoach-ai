# CycloCoach — prototype moteur sportif 0.2
Exécution : node sport-test.mjs /chemin/vers/fichier.fit
Aucune dépendance externe. Le rapport result.json provient du FIT COROS du 29 novembre 2026. Le FIT original n'est pas inclus.
Résumé issu de la session FIT. Pente estimée sur fenêtre centrée de 50 m, classes arrondies au pourcentage entier. Descente (< -0,5 %) exclue. VAM estimée par intégration de pente positive, pas nécessairement égale au D+ COROS. FC et cadence pondérées par durée; cadence nulle exclue du respect de cible (roue libre ou capteur). Cibles ponctuelles comparées exactement, sans tolérance. Ratio VAM/FC sur intervalles avec FC valide. Seuil de 120 s purement indicatif, ne garantit pas la fiabilité. Les valeurs aux seuils de changement de braquet sont actuellement comptées comme dans la marge; seuls dépassements stricts sont comptés. Pas de validation CRC FIT, ni prise en charge complète des champs développeur, ni sessions multiples. Le test vérifie quelques invariants et le résumé, pas l'exactitude indépendante des pentes. Aucun APK, stockage ou coach à ce stade.

V0.3: advanced.mjs adds provisional HR reserve zones, paired speed/HR, approximate climbs. Score intentionally null until rubric validated. storage.mjs provides IndexedDB prototype, syntax checked only; not tested on Android. Run node advanced-test.mjs PATH_TO_FIT. No APK.

V0.4: coach.mjs adds conservative rule-based recommendations, A/B/C plans, distance/elevation estimates and cadence grid. Test: node coach-test.mjs PATH_TO_FIT. Thresholds provisional; no medical validation, no UI/APK, no historical import yet.

V0.5 : interface HTML/CSS/JS reliée aux moteurs. Lancer depuis ce dossier `python3 -m http.server 8000`, puis ouvrir http://localhost:8000 sur le même appareil. IndexedDB et SHA-256 nécessitent un contexte compatible (localhost ou HTTPS). Pas encore de manifeste PWA, sauvegarde ni installation Android. Interface non testée sur navigateur réel. Les données de référence ne sont pas préchargées.

V0.6 : laboratoire par cadence (tranches 5 rpm), FC (5 bpm) et pente entière, records de distance/D+/durée par sortie. Minimum provisoire 180 s et 3 sorties par cadence, au moins deux cadences admissibles. Pas de correction météo ni reconnaissance de parcours. Réimporter les FIT antérieurs pour calculer les nouvelles données. Test : node lab-test.mjs PATH_TO_FIT. Interface non testée sur Android.

V0.7 : calendrier glissant 28 jours, disponibilités IndexedDB, recalcul sur import. Alternance prudente provisoire, pas de rattrapage automatique. Dates UTC, tests navigateur Android à faire.
V0.8 : export JSON avec FIT hexadécimal, rapports et paramètres. Restauration après validation SHA-256, recalcul des rapports avec le profil sauvegardé, remplacement transactionnel après confirmation. Non chiffré. Test Node : node backup-test.mjs PATH_TO_FIT. Téléchargement et IndexedDB à tester sur Android.

V0.9 : manifeste PWA, icônes PNG, cache hors connexion des ressources applicatives et bouton d'installation lorsque Chrome le propose. Héberger le dossier sur une origine HTTPS stable (hébergement statique gratuit possible), ouvrir dans Chrome Android, attendre la préparation hors connexion, puis menu Installer l'application / Ajouter à l'écran d'accueil. Aucun serveur de données ni API. Ne pas changer d'origine sans sauvegarde : IndexedDB est lié à l'origine. Le navigateur peut effacer les données, conserver des sauvegardes hors téléphone. Pas d'APK ni de déploiement effectué. Tests statiques et moteurs Node uniquement ; installation et hors connexion réels à vérifier sur Android.

## V0.10
Graphiques mensuels distance, D+, durée, vitesse pondérée ; tableau de respect cadence. Historique FIT uniquement ; barème et comparaison parcours non validés.

V0.11 : évaluation des seuils de braquet pondérée par le temps mesuré (minimum 120 s par pente, 80 % de couverture, 300 s cumulées). Ce score partiel n'est pas une note globale. Comparaison à la médiane de trois sorties antérieures au minimum, même plage de pente et FC moyenne à ±5 bpm. Indice vitesse/FC brut, non normalisé. Vent, parcours et fatigue non contrôlés. Aucun changement de prescription du coach à ce stade. Tests Node, interface Android non testée.

## V0.12
Historique manuel et import CSV séparé par point-virgule (date;km;gain;minutes). Date ISO, distance obligatoire, D+ et durée facultatifs. Les doublons exacts manuels sont fusionnés ; les sorties manuelles proches d'un FIT (date UTC et distance à moins de 200 m) sont masquées des agrégats et du coach, mais conservées. Cette heuristique peut masquer deux sorties distinctes. Profil physique et objectif endurance/cadence sauvegardés. Pas de courbe de poids ni d'historique préchargé. Les dix scripts de tests Node passent ; interface et IndexedDB non testés sur Android.

## V0.13
Signature GPS ordonnée de 201 points, distance ±3  0.000000e+00t proximité de 95 % des points à 200 m, médiane ≤80 m. Comparaisons descriptives, pas de correction météo ni de modification des décisions du coach. Anciens FIT à réimporter pour créer la signature. Tests sur trace réelle et variantes artificielles.

## V0.14
Journal quotidien, objectifs par horizon, coach adaptatif avec sommeil et comparaisons GPS. Sauvegarde compatible avec les versions précédentes. Seuils provisoires, calendrier non relié au journal, pas de test Android.

V0.15 : météo manuelle par FIT, comparaison descriptive, avertissements coach, sauvegarde. Aucun service météo externe. Tests Android non réalisés.

## V0.16
Rapport enrichi, classement FIT, historique comparable et coefficient relatif base 100 (minimum trois références, météo non contrôlée). Note globale non attribuée. Tests Node uniquement.

## V0.17
Le coefficient relatif affiché exige désormais une météo déclarée similaire pour les références. Les comparaisons descriptives restent indicatives. Tests Node réexécutés. Essai Chromium bloqué par la politique de navigation de l'environnement (ERR_BLOCKED_BY_ADMINISTRATOR), aucun test Android validé. Pour installer : publier uniquement les ressources applicatives sur un hébergement HTTPS statique gratuit, ouvrir l'adresse dans Chrome Android et utiliser Installer l'application. Aucun FIT personnel dans cette archive. Ne pas effacer les données du navigateur sans sauvegarde. Note globale toujours non validée.

## V0.18 — publication
Exécuter `python3 deploy.py` pour créer une archive contenant uniquement les ressources publiques nécessaires. Décompresser CycloCoach_installation_v018.zip, créer un dépôt GitHub public dédié (cyclocoach), téléverser les fichiers à sa racine, puis Settings > Pages > Deploy from a branch > main > / (root). Ouvrir l'adresse HTTPS affichée par Pages dans Chrome Android, puis menu > Ajouter à l'écran d'accueil / Installer. Ne jamais téléverser de FIT ni de sauvegarde. Tester un import FIT, fermer et rouvrir, vérifier les données, exporter une sauvegarde, puis tester le mode avion après chargement complet. Conserver la sauvegarde hors du navigateur. La publication et les tests Android restent à effectuer. Le dépôt public expose le code et les paramètres par défaut : remplacer les valeurs personnelles par des valeurs génériques avant publication.

## V0.19
Demande explicite de stockage persistant via navigator.storage.persist(), affichage du statut et estimation de l'espace utilisé. Le navigateur peut refuser ; même en cas d'accord, conserver des sauvegardes externes. Validation du profil alignée sur celle des sauvegardes. Tests Android toujours nécessaires.
V0.20 : suivi des pesées datées et objectifs chiffrés dans Progression, sauvegardés localement. Poids du profil indépendant. Objectifs chiffrés non reliés au coach. Tests Android non réalisés.

V0.21 : poids de référence issu de la dernière pesée non future ; objectifs actifs affichés dans les motifs du coach, sans augmentation automatique de charge. Note globale toujours non attribuée faute de barème validé.

V0.22 : consignes par bloc, FC indicative par bloc, nutrition affichée. Comparaison prescrit/réalisé non intégrée.

V0.23 : enregistrement local du plan A, comparaison manuelle avec FIT, durée ±10%, distance et D+, FC indicative. Pas de comparaison par bloc ni adaptation automatique.

V0.24 : association FIT explicite persistante et prudence sur les écarts de durée récents. Seuils provisoires ; aucun rattrapage automatique. Tests Android non réalisés.

V0.25 : note provisoire de conformité au plan associé (durée 5, distance 3, D+ 2 ; tout ou rien par critère). Aucune note sans trois mesures évaluables. FC et cadence séparées ; aucune note de forme physique.

V0.26 : coefficient relatif indisponible sans météo comparable, y compris lors des appels internes sans fournisseur météo. Les courbes brutes restent descriptives.

## V0.27
Motifs précis du coach, volume récent, dernier départ (pas la fin de sortie), mode libre respectant les garde-fous, home-trainer en météo dangereuse, repos sans consignes cyclistes, formulaires verticaux, laboratoire filtré. Schéma de stockage inchangé. Courbes mensuelles et réglage des seuils de récupération à poursuivre. Tests Android après mise à jour nécessaires.
