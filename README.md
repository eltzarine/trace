# Trace

Trace ton parcours au doigt sur la carte : la distance et le dénivelé s'affichent en direct, et le trait se colle aux routes et aux sentiers.

**Ouvrir l'appli :** https://eltzarine.github.io/trace/

## Utilisation

- **✍️ Doigt** : dessine ton parcours avec un doigt ; deux doigts pour déplacer ou zoomer.
- **📍 Points** : touche la carte point par point, le chemin se trace entre les points.
- **✋ Carte** : déplacer la carte sans tracer.
- **🧲 Aimant** : activé, le trait suit les chemins ; coupé, il va en ligne droite (hors sentier).
- **Annuler**, **Boucle** (retour au départ par les chemins), **Effacer**.
- **Plus** : inverser le sens, profil d'altitude, export GPX, parcours enregistrés.

Pour suivre le parcours sur une montre Garmin : *Plus › Exporter en GPX*, puis dans Garmin Connect *Parcours › Importer*.

## Services utilisés (gratuits, sans clé)

| Rôle | Service | Règle d'usage respectée |
| --- | --- | --- |
| Fonds de carte | Plan IGN v2 et photos aériennes (Géoplateforme IGN), OpenStreetMap en secours | usage léger, attribution affichée |
| Coller aux chemins | Valhalla, serveur public FOSSGIS (`trace_route` en *map matching*, `route` en mode points), profil piéton | 1 requête par seconde au plus |
| Secours | BRouter (`brouter.de`), profil `hiking-mountain` | requêtes espacées |
| Altitude | API altimétrie IGN (RGE ALTI), un point tous les 20 m | moins de 5 requêtes par seconde |

Le dénivelé est calculé dans l'appli : lissage léger puis seuil de 3 m (hystérésis), pour ne pas compter le bruit du relief.

## Appli installable et mises à jour

Même brique que Midheim et FGC 2026 : manifeste, icônes et service worker. À chaque publication, la version du service worker change (empreinte des fichiers) et l'appli affiche le bandeau **« Nouvelle version disponible »**. Ici la mise à jour n'est pas obligatoire, et le parcours en cours est enregistré avant de recharger. L'appli vérifie les nouvelles versions toutes les 10 minutes et à chaque retour sur l'écran.

Un lien ouvert depuis Messenger, Facebook ou Instagram propose d'ouvrir l'appli dans le vrai navigateur.

## Développer

```sh
npm install
npm run dev          # serveur local
npm run typecheck    # types TypeScript
npm test             # tests unitaires (Vitest)
npm run test:e2e     # tests de bout en bout (Playwright, iPhone et Android simulés)
npm run smoke        # vérifie les vrais services en ligne
npm run build        # dist/ + service worker versionné
```

Les tests unitaires et de bout en bout n'appellent jamais les vrais services : cartes, Valhalla, BRouter et IGN sont simulés. Le test de nuit (`smoke`) vérifie chaque nuit que les vrais services répondent toujours et acceptent les appels depuis le site.

## Publication

Chaque envoi sur `main` lance les tests ; s'ils passent, GitHub Pages publie `dist/` (réglage du dépôt : *Settings › Pages › Source : GitHub Actions*).

## Structure

| Fichier | Rôle |
| --- | --- |
| `src/main.ts` | Interface, carte, dessin au doigt |
| `src/routing.ts` | Valhalla puis BRouter, enchaînement des secours |
| `src/elevation.ts` | Altimétrie IGN, calcul du dénivelé |
| `src/route.ts` | Modèle du parcours (tronçons, annuler, boucle, inverser) |
| `src/geo.ts`, `src/polyline.ts` | Calculs géographiques |
| `src/gpx.ts`, `src/storage.ts`, `src/profile.ts` | Export GPX, parcours enregistrés, profil d'altitude |
| `src/pwa.ts`, `sw-template.js`, `scripts/build-sw.mjs` | Appli installable et mises à jour |
| `tests/unit`, `tests/e2e` | Tests |
