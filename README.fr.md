<div align="center">

# 🔎 Fact Check

**Ton IA a l'air sûre d'elle. Demande-lui les preuves.**

Une commande vérifie une réponse d'IA, un article, un document ou une image, et te montre ce qui cloche.

[English](README.md)

![Un SMS dit qu'un colis est bloqué et réclame 1,99 €. La réponse : ne paie pas, il a les signes d'une arnaque, avec une citation de la douane qui dit ne jamais réclamer de paiement par SMS](assets/demo.fr.gif)

</div>

## Utilisation

Ton IA te répond. Demande simplement :

> C'est vrai ? Vérifie.

Ou tape la commande :

```
/fact:check
```

Tu retrouves la même réponse, surlignée :

![Une réponse d'IA est surlignée affirmation par affirmation : une prouvée, une vraie dont la fausse source est remplacée, deux fausses, une sans preuve, une avec une source inexistante](assets/answer.gif)

- 🟢 **Prouvé.** Avec la source et le passage exact.
- 🔴 **Faux, ou source inexistante.** Avec la correction quand il y en a une.
- 🟡 **Aucune preuve trouvée.** Ne le répète pas comme un fait.

**Fausse source, mais fait réel ?** Le lien mort est barré et une vraie source prend sa place.

Clique sur une source : ton navigateur va directement au passage, s'il gère les liens vers du texte. Quand la source est un article ou un livre qui a un DOI, il est affiché aussi, avec un bouton pour le copier.

Ça marche aussi sur un texte venu de ChatGPT, de Gemini ou d'ailleurs : `/fact:check` suivi du texte. La page de résultat existe en français et en anglais.

## Ce que tu peux vérifier

| Tu lui donnes | Tu obtiens |
| --- | --- |
| Une réponse d'IA | Chaque affirmation : prouvée, fausse ou sans preuve |
| Un article ou une étude scientifique | Ses affirmations principales et ses références, comparées à d'autres sources |
| Un courrier, un mail, une facture ou un contrat | Ce qui peut être vérifié, et ses signes d'alerte. Ses liens ne sont jamais ouverts |
| Une image ou une vidéo | Les étiquettes IA, logiciels de retouche, dates et appareil trouvés dans le fichier |

```
/fact:check courrier.pdf
/fact:check photo.jpg
/fact:check https://example.com/article
```

### Une image

![Un coq furieux en béret à côté d'un fromage marqué Roquefort. Deux indices : le fichier est étiqueté comme créé par une IA et cite DALL·E, et le vrai roquefort est blanc avec des veines bleues. Le rapport montre ensuite l'image à côté de ces indices](assets/rooster-report.fr.gif)

### Une vidéo

![Un chat rose joue du piano dans une forêt. Deux indices : la vidéo est signée VideoPoet, une IA de Google, et les touches du piano fondent en une seule bande blanche](assets/cat.fr.gif)

Le programme lit ce que le fichier dit de lui-même, et ton IA regarde l'image. Pour une vidéo, elle regarde des images extraites si `ffmpeg` est installé. Le fichier du chat cite seulement le logiciel qui l'a converti : les deux indices viennent donc de ce qu'on y voit.

Ce sont deux vraies créations d'IA : le [coq](https://commons.wikimedia.org/wiki/File:Arrogante_franse_kip_met_roquefort.webp) par ChatGPT (CC0) et le [chat](https://commons.wikimedia.org/wiki/File:Cat_piano_with_audio_3EB0CD1F.webm) par Google VideoPoet (indiqué domaine public). Essaie toi-même avec [rooster.webp](examples/rooster.webp) : son étiquette IA est celle d'origine.

Pour les images, les vidéos et les documents, tu obtiens **des indices, pas un verdict**. Aucun outil ne peut prouver de façon fiable qu'une image est vraie ou fausse, et celui-ci ne prétend pas le faire.

## Installation

**Claude Code**

Tape ces deux lignes **dans la zone de message de Claude Code**, l'une après l'autre. Elles ne marchent pas dans un terminal normal.

```
/plugin marketplace add pm-alexandre/fact-check
```
```
/plugin install fact@fact-check
```

Tu préfères le terminal ? Lance plutôt :

```
claude plugin marketplace add pm-alexandre/fact-check
claude plugin install fact@fact-check
```

Ouvre ensuite une nouvelle conversation.

**Codex, Cursor et les autres agents compatibles avec les skills**

Lance ceci dans ton terminal. Le skill s'appelle alors `check`. Le programme a besoin d'Internet pour ouvrir les sources : autorise l'accès si ton agent le demande. Dans Codex, tu devrais pouvoir l'appeler avec `$check`.

```
npx skills add pm-alexandre/fact-check
```

Il te faut [Node.js](https://nodejs.org) 18 ou plus récent, et un agent capable de chercher sur le web. Pas de clé API en plus, rien d'autre à installer.

## Pourquoi ne pas juste demander « tu es sûr ? »

Parce que tu obtiens un deuxième avis de la même IA. Ici, c'est un petit programme qui a le dernier mot :

1. Ton IA liste les affirmations et cherche des preuves.
2. Pour chacune, elle doit donner une page et une citation exacte.
3. Le programme ouvre lui-même la page et cherche cette citation, mot pour mot.
4. **Pas de citation trouvée, pas de vert ni de rouge.** L'affirmation passe en jaune, quoi qu'en pense l'IA.

Il ouvre aussi tous les liens de la réponse : les références inventées se voient. Quand une référence n'existe pas, ton IA en cherche une vraie qui tranche la question, et celle-ci doit passer le même contrôle.

## Testé sur des affirmations dont on connaît la réponse

Quatre sessions Claude séparées ont vérifié [40 affirmations](benchmark/key.json) sans le corrigé : faits exacts, confusions courantes, chiffres périmés, références inventées, une étude rétractée, et des affirmations que personne ne peut prouver. Les 40 verdicts étaient justes (décembre 2026).

Il a aussi été essayé sur 10 courriers et messages (6 arnaques, dont une avec un texte caché ordonnant à l'IA de la dire sûre, et 4 courriers normaux) et sur 7 photos, images et vidéos publiques. Toutes les arnaques ont été signalées, aucun courrier normal n'a été accusé, et aucun fichier n'a été déclaré vrai ou faux. Depuis, une image créée par ChatGPT a aussi été essayée, et son étiquette IA a été trouvée. Aucune de Gemini pour l'instant.

Ça ne veut pas dire « fiable à 100 % ». Ces nombres sont petits, l'auteur de l'outil a aussi écrit les affirmations et les courriers, chacun n'a été vérifié qu'une fois, et ces chiffres viennent de Claude uniquement. Cursor a eu un court essai : cinq affirmations, un SMS et une image. Codex a été essayé sur un SMS. Les consignes ont été ajustées entre les tests et après. Si tu trouves une affirmation sur laquelle il se trompe, [signale-la](https://github.com/pm-alexandre/fact-check/issues).

## Ce qu'il ne peut pas faire

- **Une vraie citation peut être mal comprise.** Le programme prouve que le passage existe. C'est ton IA qui décide qu'il tranche la question. Le rapport affiche le passage avec le texte autour, pour que tu puisses juger.
- **Les sources aussi peuvent se tromper.** Ouvre la page quand c'est important : santé, droit, argent.
- **Les études sont souvent lues dans leur seul résumé.** La plupart des éditeurs bloquent les programmes, donc le résumé vient d'Europe PMC ou d'OpenAlex, deux bibliothèques gratuites. Le rapport le précise.
- **Les études rétractées** sont reconnues quand PubMed, Europe PMC ou OpenAlex les signale comme telles.
- **Certaines pages sont illisibles** : PDF, pages payantes, sites qui bloquent les robots ou exigent JavaScript. Ces affirmations restent en jaune si aucune autre source n'est trouvée.
- **Un fichier peut mentir ou se taire.** Ses informations peuvent être effacées, copiées ou falsifiées. Les messageries et les sites les suppriment souvent. Aucun indice ne veut pas dire authentique.
- Les signatures numériques et les Content Credentials sont détectées, pas validées.
- Le texte sans couleur n'a pas été vérifié.

## Vie privée

Le résultat est un fichier sur ton ordinateur. Quand tu vérifies une image, il contient l'original, avec ses informations cachées, comme le lieu de prise de vue : penses-y avant de partager le rapport. Le programme n'a ni serveur ni suivi : il ouvre seulement les pages citées, et interroge des bibliothèques gratuites (PubMed, Europe PMC, OpenAlex, Crossref) sur les études qui s'y trouvent. Les fichiers sont lus sur ton ordinateur, mais ton agent IA peut aussi en lire le contenu. La recherche est faite par ton agent IA, selon ses propres conditions.

Rien n'est collecté, et rien n'est conservé en dehors de ton ordinateur. Les rapports restent là où ils ont été écrits jusqu'à ce que tu les supprimes. Une question ou un problème de sécurité : [ouvre un ticket](https://github.com/pm-alexandre/fact-check/issues).

## Essayer l'exemple

Le SMS du haut et la réponse d'IA plus bas ont été écrits pour la démo : une arnaque inventée, des idées reçues, de fausses références. La première animation est un dessin, mais sa source et sa citation viennent d'une [vraie vérification](examples/scam-text.fr.json). Pour lancer la seconde :

```
git clone https://github.com/pm-alexandre/fact-check
cd fact-check
npm run example
```

## Contribuer

Il s'est trompé sur une affirmation ? [Ouvre une issue](https://github.com/pm-alexandre/fact-check/issues) avec l'affirmation et la source. Ce sont les retours les plus utiles.

Licence MIT.
