<div align="center">

# 🧾 Receipts

**Ton IA a l'air sûre d'elle. Demande-lui les preuves.**

Une commande vérifie chaque affirmation d'une réponse d'IA et te montre ce qui est faux.

[English](README.md)

<img src="assets/demo.gif" alt="Une réponse d'IA est surlignée affirmation par affirmation : deux prouvées, deux fausses, une sans preuve, une avec une source inexistante" width="900">

</div>

## Utilisation

Ton IA te répond. Tu tapes :

```
/receipts
```

Tu retrouves la même réponse, surlignée :

- 🟢 **Prouvé.** Avec la source et le passage exact.
- 🔴 **Faux, ou source inexistante.** Avec la correction quand il y en a une.
- 🟡 **Aucune preuve trouvée.** Ne le répète pas comme un fait.

Clique sur une source : ton navigateur va directement au passage, s'il gère les liens vers du texte.

Ça marche aussi sur un texte venu de ChatGPT, de Gemini ou d'ailleurs : `/receipts` suivi du texte. La page de résultat existe en français et en anglais.

## Installation

**Claude Code**

```
/plugin marketplace add pm-alexandre/receipts
/plugin install receipts@receipts
```

Installée comme plugin, la commande peut apparaître sous le nom `/receipts:receipts`.

**Codex, Cursor et les autres agents compatibles avec les skills**

```
npx skills add pm-alexandre/receipts
```

Il te faut [Node.js](https://nodejs.org) 18 ou plus récent, et un agent capable de chercher sur le web. Pas de clé API en plus, rien d'autre à installer.

## Pourquoi ne pas juste demander « tu es sûr ? »

Parce que tu obtiens un deuxième avis de la même IA. Ici, c'est un petit programme qui a le dernier mot :

1. Ton IA liste les affirmations et cherche des preuves.
2. Pour chacune, elle doit donner une page et une citation exacte.
3. Le programme ouvre lui-même la page et cherche cette citation, mot pour mot.
4. **Pas de citation trouvée, pas de vert ni de rouge.** L'affirmation passe en jaune, quoi qu'en pense l'IA.

Il ouvre aussi tous les liens de la réponse : les références inventées se voient.

## Ce qu'il ne peut pas faire

- **Une vraie citation peut être mal comprise.** Le programme prouve que le passage existe. C'est ton IA qui décide qu'il tranche la question. Le passage est toujours affiché, pour que tu puisses juger.
- **Les sources aussi peuvent se tromper.** Ouvre la page quand c'est important : santé, droit, argent.
- **Certaines pages sont illisibles** : PDF, pages payantes, sites qui bloquent les robots ou exigent JavaScript. Ces affirmations restent en jaune si aucune autre source n'est trouvée.
- Le texte sans couleur n'a pas été vérifié.

## Vie privée

Le résultat est un fichier sur ton ordinateur. Le programme n'a ni serveur ni suivi : il ouvre seulement les pages citées. La recherche est faite par ton agent IA, selon ses propres conditions.

## Essayer l'exemple

La réponse de la démo a été écrite exprès avec des idées reçues et une fausse référence. Les vérifications, elles, sont réelles :

```
git clone https://github.com/pm-alexandre/receipts
cd receipts
npm run example
```

## Contribuer

Il s'est trompé sur une affirmation ? [Ouvre une issue](https://github.com/pm-alexandre/receipts/issues) avec l'affirmation et la source. Ce sont les retours les plus utiles.

Licence MIT.
