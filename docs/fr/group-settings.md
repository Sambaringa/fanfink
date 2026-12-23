# Paramètres des blocs

## De quoi s'agit-il ?

Un bloc est un groupe de nœuds qui produit un élément de chapitre, par exemple une lettre ou un journal de conversation. Les paramètres sont un formulaire associé au bloc. L'auteur modifie les valeurs du formulaire, et le contenu du bloc se met à jour en conséquence.

Imaginez que le bloc soit un mécanisme et que les paramètres en soient les commandes. L'auteur manipule les commandes sans avoir besoin d'ouvrir le mécanisme lui-même.

Le formulaire est créé à l'aide d'un nœud **Paramètres** (*Settings*). Vous ajoutez ce nœud au bloc et définissez les questions qu'il doit poser.

## Ajouter des paramètres à un bloc

1. Ajoutez un nœud **Paramètres** (*Settings*) au groupe.
2. Transmettez le nœud Settings à un nœud Svelte en tant qu'entrée nommée. Utilisez le nom `settings`.
3. Dans le code Svelte, importez les paramètres :

   ```js
   import settings from './settings';
   // settings.signature, settings.size, etc.
   ```

4. Passez en vue Nœuds. Sur le nœud Settings, ouvrez la section **Champs** (*Fields*).
5. Ajoutez un champ pour chaque question. Pour modifier un champ, ouvrez ses **Options** (*Options for*).
6. Passez en mode simple. Ouvrez **Personnaliser** (*Customize*) et activez **Afficher en premier plan** (*show up front*) sur le nœud Settings.

L'auteur verra alors le formulaire. Les autres nœuds resteront dans la section Personnaliser et ne gêneront pas son travail.

## Données des paramètres

Vous pouvez également définir manuellement les données du nœud Settings. Elles sont au format JSON :

```json
{
    "fields": [
        { "key": "signed", "label": "Ajouter une signature", "type": "toggle", "default": true },
        {
            "key": "signature",
            "label": "Signature",
            "type": "text",
            "default": "Ami",
            "section": "Lettre",
            "hint": "Nom à la fin de la lettre.",
            "showWhen": { "key": "signed", "equals": true }
        },
        {
            "key": "size",
            "label": "Taille du texte",
            "type": "number",
            "default": 16,
            "min": 10,
            "max": 32,
            "step": 1,
            "advanced": true
        }
    ],
    "values": {}
}
```

### Types de champs

| `type` | Ce que l'auteur voit |
| --- | --- |
| `text` | Un champ de texte sur une seule ligne. |
| `paragraph` | Un champ de texte multiligne. |
| `color` | Une palette de sélection de couleurs. Les valeurs sont des chaînes hexadécimales de six caractères, par exemple `#3366cc`. Si vous indiquez `options`, la palette les affichera comme couleurs suggérées. |
| `number` | Un champ numérique. |
| `toggle` | Un interrupteur permettant d'activer ou de désactiver une option. |
| `choice` | Une liste déroulante. Indiquez les choix avec `options`, par exemple `["Premier", "Deuxième"]`. |
| `list` | Une liste d'éléments que l'auteur peut ajouter, déplacer et supprimer. Voir la section « Listes » ci-dessous. |

### Clés et valeurs par défaut

- Chaque champ doit avoir sa propre `key`, qui doit être unique.
- Ne modifiez pas une clé après que des auteurs ont commencé à utiliser votre bloc. Les valeurs enregistrées sont associées à cette clé précise.
- fanf.ink utilise la valeur `default` uniquement si l'auteur ne possède pas encore de valeur enregistrée.
- Une chaîne vide, `0` et `false` sont considérés comme des valeurs enregistrées. Ils remplacent donc la valeur par défaut.
- Modifier la valeur `default` ne modifie pas les valeurs déjà enregistrées par les auteurs.

### Sections et champs supplémentaires

- Le paramètre `section` regroupe les champs sous un même titre. Les sections apparaissent dans l'ordre de leur première occurrence. L'ordre des champs au sein de chaque section est également conservé.
- Le paramètre `"advanced": true` place le champ dans une section supplémentaire distincte du formulaire. Celle-ci est réduite par défaut.

### Affichage conditionnel d'un champ

Le paramètre `showWhen` permet d'afficher un champ uniquement lorsqu'un autre champ possède une valeur déterminée.

Dans l'exemple ci-dessus, le champ **Signature** apparaît uniquement lorsque l'interrupteur **Ajouter une signature** est activé.

- fanf.ink compare les valeurs de manière exacte. Si l'auteur ne possède aucune valeur enregistrée, la valeur par défaut est utilisée.
- Si la clé indiquée n'existe pas, fanf.ink masque le champ.
- Un champ masqué conserve tout de même sa valeur. fanf.ink la stocke et l'exporte. Votre code doit donc également vérifier l'état de l'autre champ. Par exemple, n'affichez la signature que lorsque `settings.signed` vaut `true`.
- Le formulaire n'exécute aucun code. `showWhen` sert uniquement à comparer des valeurs.

### Champs numériques

- `min` et `max` définissent les limites du nombre qui peut être saisi dans le formulaire ainsi que de la valeur produite.
- Si `min` est supérieur à `max`, fanf.ink ignore les deux limites. Si l'une des valeurs n'est pas un nombre valide, seule cette limite est ignorée.
- `step` définit l'incrément appliqué lorsque l'on utilise les flèches du champ numérique. fanf.ink n'arrondit pas les valeurs enregistrées.
- Si aucun de ces paramètres n'est défini pour un champ, celui-ci fonctionne normalement.

### Où sont enregistrés les paramètres ?

Les champs et leurs valeurs font partie des données du nœud. Ils sont donc enregistrés avec l'œuvre et inclus dans les téléchargements, les exportations de groupes, la section **Mes groupes** (*My groups*), les copies de documents et l'historique des annulations.

Dans le fichier d'un groupe, indiquez l'index du nœud Settings dans le tableau `inputs`. Par exemple :

```json
"inputs": [{ "module": 0, "label": "Details" }]
```

## Listes

Un champ de type `list` contient un ensemble d'éléments. L'auteur peut ajouter, déplacer et supprimer ces éléments. Chaque élément possède ses propres `fields`, qui peuvent être de n'importe quel type, y compris un autre champ de type liste.

```json
{
    "key": "people",
    "label": "Participants",
    "type": "list",
    "itemLabel": "Participant",
    "minItems": 1,
    "maxItems": 8,
    "fields": [
        { "key": "name", "label": "Nom", "default": "Quelqu'un" },
        { "key": "color", "label": "Couleur du message", "type": "color", "default": "#3366cc" }
    ],
    "default": [{ "name": "Ann", "color": "#aa3355" }]
}
```

Dans cet exemple, `settings.people` aura la valeur suivante :

```js
[{ name: "Ann", color: "#aa3355" }]
```

- `itemLabel` définit le nom affiché sur le bouton d'ajout d'un élément, par exemple « + Ajouter un participant ».
- `minItems` et `maxItems` définissent respectivement le nombre minimal et maximal d'éléments. Le formulaire conserve toujours au moins `minItems` éléments. Si `minItems` est supérieur à `maxItems`, fanf.ink ignore les deux limites.
- `default` définit l'ensemble initial d'éléments.
- Chaque élément contient toujours tous les champs indiqués. Si une valeur est absente, fanf.ink utilise la valeur `default` du champ correspondant. Vos données ne comportent donc jamais de champs manquants.
- Un `showWhen` placé à l'intérieur d'un élément compare les valeurs des champs de ce même élément.
- Si vous modifiez la clé d'un champ d'élément dans la section **Options**, les valeurs précédemment enregistrées restent associées à l'ancienne clé. Elles ne sont pas transférées vers la nouvelle.

## Écrire les champs à l'aide de code

Vous pouvez créer des champs par programmation. Cette méthode est particulièrement pratique lorsque vous avez besoin de nombreux champs similaires.

Ouvrez **Écrire les champs sous forme de code** (*Write the fields as code*) et écrivez du TypeScript ou du JavaScript. L'exportation par défaut doit contenir un tableau de champs ou une fonction qui renvoie ce tableau :

```ts
const moods = ['calm', 'tense', 'happy'];

export default [
    { key: 'title', label: 'Titre' },
    ...moods.map((m) => ({
        key: `${m}Color`,
        label: `${m} color`,
        type: 'color'
    })),
];
```

Cliquez sur **Appliquer** (*Apply*). fanf.ink exécutera le code dans un environnement de script isolé (voir la section suivante), vérifiera le résultat et remplacera les champs actuels par les nouveaux. Les valeurs déjà saisies par les auteurs resteront inchangées.

fanf.ink enregistre le code dans `fieldsCode`, à côté de `fields`. Le formulaire ne lit que `fields`. Ainsi, lorsque vous ouvrez l'œuvre d'une autre personne, le code n'est pas exécuté à nouveau.

## Créer du CSS, du HTML ou du Svelte à partir des paramètres : le nœud Script

Le nœud **Script** exécute du TypeScript ou du JavaScript et transmet le résultat à d'autres nœuds.

Pour l'ajouter, passez en vue Nœuds, cliquez sur **Ajouter un nœud** (*add node*) et recherchez-le dans la catégorie **Avancé** (*Advanced*).

L'exportation par défaut constitue le résultat du script. Il peut s'agir d'une chaîne de caractères ou d'une fonction qui renvoie une chaîne. Cette fonction peut également être asynchrone (`async`).

Utilisez le paramètre **Format de sortie** (*Output as*) pour indiquer ce que le script renvoie : du CSS, du HTML, un module JavaScript, un composant Svelte, du texte brut ou un autre type MIME.

Les autres nœuds traiteront le résultat en fonction du type indiqué. Par exemple, un résultat CSS peut servir à mettre en forme un chapitre, tandis qu'un résultat HTML peut être utilisé comme son contenu.

```ts
import settings from './settings';

type Person = { name: string; color: string };

export default function (): string {
    return settings.people
        .map((p: Person, i: number) => `.chat .p${i} { color: ${p.color}; }`)
        .join('\n');
}
```

- Transmettez les nœuds au script en tant qu'**entrées nommées**. Importez chacune d'elles avec `./<name>`. Le script ne peut importer que les entrées qui lui ont été transmises.
- La fonction exportée par défaut reçoit également les entrées par leur nom : `export default ({ settings }) => …`.
- Une entrée JavaScript ou TypeScript est transmise sous forme de module. Une entrée textuelle (CSS, HTML ou texte brut) est transmise sous forme de chaîne de caractères, comme une exportation par défaut.
- Sous l'éditeur, la section **Entrées et mode d'utilisation** (*Inputs and how to use them*) affiche les instructions d'importation nécessaires ainsi que les types TypeScript des valeurs. fanf.ink génère ces types à partir des champs Settings.
- Si l'option **Module JavaScript** (*JavaScript module*) est sélectionnée dans **Format de sortie**, le script peut renvoyer des données plutôt que du texte. fanf.ink les transmettra aux autres nœuds sous la forme `export default <data>`. Un nœud Svelte ou un autre script pourra ensuite importer ces données.
- fanf.ink supprime les annotations de type TypeScript, mais ne les vérifie pas. Le navigateur ne dispose d'aucun outil de vérification TypeScript.

Les scripts s'exécutent dans un environnement isolé. Il s'agit d'un espace fermé : une iframe cachée avec sa propre origine et son propre contexte d'exécution. Le script ne peut accéder ni à fanf.ink, ni à la page, ni à votre bibliothèque. fanf.ink interrompt l'exécution du script au bout de 5 secondes.

Vous pouvez également utiliser TypeScript à deux autres endroits :

- Dans un nœud de texte en mode **TypeScript**. fanf.ink transmet son contenu aux autres nœuds sous forme de JavaScript.
- Dans les composants Svelte, à l'aide de `<script lang="ts">`. Cela fonctionne avec toutes les versions de Svelte.

## Types de données des entrées

Les données dans fanf.ink possèdent un type MIME. Une entrée qui reçoit du texte reçoit également le type correspondant à ce texte.

- En mode texte, le nœud **File Data** interprète un fichier `.css` comme du CSS. Vous pouvez donc l'utiliser pour mettre en forme des chapitres.
- De même, ce nœud interprète les fichiers `.html` comme du HTML et les fichiers `.js` comme du JavaScript.
- Un script renvoie des données du type indiqué dans **Format de sortie** (*Output as*).

## Aide à la rédaction pour l'auteur

Une entrée de texte peut contenir des indications destinées à l'auteur. Elles expliquent comment saisir correctement le texte. Par exemple : « Écrivez un message par ligne ».

Cette aide apparaît sous le titre **Aide à la rédaction** (*Writing help*), à côté de l'éditeur. Elle ne fait jamais partie des données de sortie.

Pour l'ajouter, cliquez sur **Ajouter une aide à la rédaction pour les auteurs** (*Add writing help for writers*) sous l'entrée de texte. Indiquez ensuite une brève description et quelques lignes d'exemple.

Vous pouvez également ajouter directement un objet `help` aux données du nœud :

```json
{
    "language": "text",
    "contents": "",
    "help": {
        "summary": "Écrivez un message par ligne.",
        "examples": [
            {
                "syntax": "Alex [09:41]: Hello",
                "description": "Nom de l'interlocuteur, heure facultative et message."
            }
        ]
    }
}
```