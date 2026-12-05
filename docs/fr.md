# DansMaRue / FixMyStreet

Cette intégration amène dans Gladys les signalements de voirie faits autour de chez vous : déchets,
tags, objets abandonnés, nids-de-poule, éclairage en panne… Deux sources sont disponibles :

- **DansMaRue**, l'application de signalement de la Ville de Paris, par son open data ;
- **FixMyStreet** (mySociety, Royaume-Uni), ou tout autre serveur de ville qui parle **Open311**
  (GeoReport v2).

Gladys obtient un appareil avec le nombre de signalements des 7 et 30 derniers jours dans le rayon,
le dernier, et un compteur par type suivi. Un déclencheur de scène se lance à chaque nouveau
signalement, une action de scène lit les chiffres en une phrase, et un widget du tableau de bord
liste les derniers signalements. L'intégration ne fait que lire : elle ne dépose jamais de
signalement.

Non affiliée à la Ville de Paris ni à mySociety.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Un accès Internet depuis Gladys : l'intégration lit `opendata.paris.fr` ou le serveur Open311 en
  HTTPS. Ni compte ni clé.
- Une position pour votre maison dans Gladys (**Paramètres → Maisons**), ou des coordonnées saisies
  dans la configuration.

## Configuration

Installez l'intégration (**Intégrations → Installer depuis GitHub**, adresse
`https://github.com/guim31/gladys-dansmarue-fixmystreet`), ouvrez son onglet **Configuration** et
remplissez :

| Champ                      | Effet                                                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Source                     | **DansMaRue (Paris)** ou **FixMyStreet / Open311**.                                                                         |
| Serveur Open311            | Open311 seulement : l'adresse du `requests.json`, avec son `jurisdiction_id` si besoin. FixMyStreet par défaut.             |
| Latitude / longitude       | Laissez les deux vides pour utiliser la position de votre maison. Point ou virgule décimale.                                |
| Rayon                      | De 100 m à 5 km. À Paris, 500 m comptent déjà des centaines de signalements par mois. Par défaut : 500 m.                   |
| Types DansMaRue suivis     | DansMaRue seulement. Vide : tous les types. Chaque type choisi filtre les signalements et a son compteur sur 30 jours.      |
| Catégories Open311 suivies | Open311 seulement : mots de la catégorie (`pothole, fly-tip`), 8 au plus. Chaque mot filtre et a son compteur.              |
| Intervalle de mise à jour  | De 15 minutes à 3 heures. Par défaut : 30 minutes.                                                                          |
| Langue des noms            | Langue des noms de l'appareil et des fonctionnalités, du dernier signalement et des textes de scène. Par défaut : français. |

Enregistrez, puis créez l'appareil dans l'onglet **Découverte**. Changer le rayon, les types ou le
centre garde l'appareil : ses compteurs sont relus de zéro, sans lancer le déclencheur.

## Appareils

Un appareil, au nom de la source :

| Fonctionnalité          | Type     | Valeur                                                                           |
| ----------------------- | -------- | -------------------------------------------------------------------------------- |
| Signalements (7 jours)  | Compteur | Signalements des 7 derniers jours dans le rayon.                                 |
| Signalements (30 jours) | Compteur | Signalements des 30 derniers jours dans le rayon.                                |
| Dernier signalement     | Texte    | Type, adresse, date et distance du signalement le plus récent.                   |
| Date des données        | Texte    | DansMaRue seulement : le jour le plus récent des données (trois mois de retard). |
| _Type_ (30 j)           | Compteur | Un par type DansMaRue ou mot Open311 suivi.                                      |

L'appareil est mis à jour par l'intégration elle-même (sans interrogation par Gladys).

## Widget

**Signalements de voirie** affiche le nombre de signalements des 7 derniers jours, les 8 plus
récents avec date, distance et adresse (touchez une ligne pour le détail et, sur FixMyStreet, le
lien vers le signalement), et la source avec un bouton vers son site. Un réglage masque la source et
le bouton.

## Déclencheur de scène

**Nouveau signalement à proximité** se lance une fois pour chaque signalement pas encore vu dans le
rayon. Le filtre facultatif **Type** garde un type DansMaRue (les signalements Open311 sont tous
« Autre »). Variables : la source, le type, le détail, l'adresse, la date, la distance en mètres, un
résumé et la page FixMyStreet.

La première lecture après l'installation ou un changement de zone ne lance rien : elle apprend
seulement ce qui existe.

## Action de scène

**Signalements : lire les chiffres** renvoie `text` (une phrase : « 12 signalements en 7 jours et 48
en 30 jours dans un rayon de 500 m. Le dernier : … »), `count_7d` et `count_30d`. Elle échoue, en
rouge, quand rien n'a encore pu être lu.

## Exemples de scènes

- Quand arrive un nouveau signalement de type **Éclairage et électricité**, envoyer un message avec
  le résumé.
- Chaque lundi à 8 h, lancer l'action de scène et envoyer son `text` par message.

## Dépannage

- **« Aucun centre pour le rayon »** : indiquez la position de votre maison dans **Paramètres →
  Maisons**, ou saisissez des coordonnées.
- **« L'adresse Open311 n'est pas valide »** : saisissez l'adresse complète du `requests.json`, en
  commençant par `https://`.
- **Les compteurs restent vides avec Open311** : l'intégration lit d'abord l'historique des 30
  derniers jours (une heure environ sur FixMyStreet). Les compteurs apparaissent une fois l'historique
  lu en entier.
- **Rien de nouveau pendant des jours avec DansMaRue** : normal. Les données sont publiées avec trois
  mois de retard, une fois par jour.
- Journaux : **Intégrations → DansMaRue / FixMyStreet → Journaux**. Mettez `LOG_LEVEL=debug` pour
  voir chaque cycle.

## Limites

- **DansMaRue a trois mois de retard** : la Ville de Paris publie ses signalements « à J − 3 mois ».
  Les fenêtres de 7 et 30 jours se terminent au jour le plus récent des données, affiché par la
  fonctionnalité « Date des données », et le déclencheur se lance quand un nouveau jour de données
  apparaît. Cela dit ce qui a été signalé dans votre rue, pas ce qui se passe aujourd'hui. Paris
  seulement. Les signalements sont datés au jour, sans heure.
- **Open311 n'a pas de filtre géographique** : l'intégration lit tous les signalements du serveur
  (environ 1 500 par jour sur FixMyStreet) et garde ceux du rayon. Elle lit avec modération (une page
  par cycle, quelques-unes à la fois pour l'historique) et fait une pause quand le serveur le demande.
- L'état d'un signalement (ouvert, réparé) est celui du moment où il a été lu ; il n'est pas suivi.
- Les positions sont celles des personnes qui signalent : un signalement à quelques mètres du bord
  du rayon peut être laissé de côté, ou l'inverse.

## Crédits

- Données DansMaRue : [Ville de Paris](https://opendata.paris.fr/explore/dataset/dans-ma-rue/),
  licence Open Database License (ODbL).
- FixMyStreet : [mySociety](https://www.fixmystreet.com/), par son API Open311 publique.
- Logos : DansMaRue (Ville de Paris, tiré de son application libre) et FixMyStreet (mySociety, tiré de
  son dépôt libre), utilisés pour nommer les sources.
