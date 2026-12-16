<sub>[Version anglaise](README.md)</sub>

# Geodrill

**Sachez où se trouvent les régions, provinces et grandes villes de 167 pays.**

![Une partie rapide : trouver des États américains sur la carte](docs/demo-fr.gif)

## Essayer

**[Jouer dans le navigateur](https://svalbard211-source.github.io/geodrill/)**, ou téléchargez le ZIP (bouton vert *Code*) et double-cliquez sur `index.html`. Rien à installer, ça marche hors ligne.

- Apprenez un pays entier en quelques courtes séances, quelques lieux à la fois.
- Ce que vous allez oublier revient au bon moment.
- Vos erreurs servent : une mauvaise réponse vous montre où est vraiment ce lieu.
- Gratuit, sans compte, sans pub. Votre progression reste sur votre appareil.

<p align="center"><img src="docs/phone-choice-fr.png" alt="Choix multiple sur les régions d’Italie, sur téléphone" width="260"> <img src="docs/phone-dark-fr.png" alt="Les villes d’Allemagne, thème sombre" width="260"></p>

---

## En détail

### Ce qu’on peut travailler

Chaque pays a ses grandes divisions (États, régions, provinces…). Beaucoup ont aussi un second niveau : départements français, provinces italiennes et espagnoles, districts fédéraux russes, régions japonaises… Et la plupart ont leurs grandes villes, en trois sélections (essentielles, principales, toutes).

- **Apprendre** : quelques lieux sont montrés avec leur nom, puis il faut les retrouver. Un lieu raté revient jusqu’à trois bonnes réponses. Petits récapitulatifs, puis un test final.
- **S’entraîner** : trouver sur la carte, choix multiple, taper le nom, tout nommer, ou simplement explorer la carte.
- **J’en connais déjà** : un tour rapide marque ce que vous savez déjà, pour ne pas le réapprendre.
- **Réviser** : une séance pour tous vos pays, à intervalles croissants (1 jour, 3 jours, une semaine, puis plus).

Les réponses tapées acceptent le nom local, anglais ou français, avec ou sans accents. Une lettre fausse est pardonnée quand vous appuyez sur Entrée.

L’interface existe en français et en anglais, avec un thème clair et un thème sombre. Les couleurs sont choisies pour les daltoniens, et chaque réponse est aussi dite en toutes lettres.

### Votre progression

Elle est enregistrée dans votre navigateur. Pour en garder une copie ou la passer sur un autre appareil : *Réglages → Exporter la progression*, puis *Importer une progression* de l’autre côté.

### Sources et licences

- Code : [MIT](LICENSE).
- Formes et noms des régions : [Natural Earth](https://www.naturalearthdata.com/), domaine public.
- Villes : [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr). Modifiées : choisies selon la population, reprojetées, noms complétés par Natural Earth.
- Drapeaux : [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons), MIT.
- La Crimée et Sébastopol sont montrées en Ukraine, selon sa frontière internationalement reconnue.

Crédits complets et ligne à reprendre si vous réutilisez les données : [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

### Limites

- Natural Earth n’est pas toujours à jour. Certains pays montrent un ancien découpage, et l’onglet le dit : Indonésie (33 provinces, avant 2012), Norvège (avant 2018), Vietnam (avant 2025), Kenya, Ghana, Kazakhstan, Népal, Lettonie, provinces italiennes, et quelques autres.
- Quelques pays mélangent les niveaux (Finlande, Nouvelle-Zélande, Hongrie et Irlande avec leurs villes, Macédoine du Nord).
- Les micro-États insulaires et les pays sans découpage utile sont laissés de côté (Kiribati, Maldives, Singapour…). Les pays qui ont moins de 4 villes de 15 000 habitants n’ont pas d’onglet Villes (Islande, Suriname…).
- Les villes viennent d’un instantané GeoNames avec les populations de 2020. Les capitales suivent GeoNames : Israël et Malte n’en ont pas de marquée (La Valette est trop petite pour la liste).
- Les noms des régions viennent de Natural Earth. Quelques noms faux ou tronqués sont corrigés à la main ; il peut en rester. Les corrections sont bienvenues.

### Régénérer les données

`data/` et `flags/` sont générés et versionnés : ce n’est utile que pour les modifier.

```sh
npm install
npm run build-data          # tous les pays
npm run build-data -- FR IT # seulement certains
```

Le script télécharge Natural Earth à un commit fixé et donne toujours le même résultat. Les choix éditoriaux (seconds niveaux, noms des regroupements, corrections de noms) sont dans `tools/config.mjs`.

### Tests

```sh
npm test
```

Tests unitaires, contrôle des données, et une partie complète dans Chrome sans interface, en taille téléphone et ordinateur. Indiquez `CHROME=/chemin/vers/chrome` si Chrome n’est pas trouvé, ou `SKIP_E2E=1` pour sauter cette partie. `npm run screenshots` et `npm run demo-gif` (il faut ffmpeg) refont les images ci-dessus.

### Contribuer

Signalements et pull requests bienvenus, surtout pour corriger des noms ou des découpages. Uniquement des données sous licence libre, de la géographie seulement, aucun pistage.
