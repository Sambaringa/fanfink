# Styles et packs de styles

## De quoi s'agit-il ?

Un style est une mise en forme que l'auteur peut appliquer à son texte. Par exemple, un style peut transformer un texte en fiche de notes, en chuchotement ou en message.

L'auteur sélectionne du texte, clique sur **✦ Styles** et choisit l'option souhaitée. fanf.ink ajoute le HTML et le CSS nécessaires pour appliquer cette mise en forme.

Un pack de styles est un fichier contenant un ou plusieurs styles. Vous pouvez créer votre propre pack et le partager avec d'autres auteurs. Ils pourront l'importer et utiliser vos styles.

Tous les styles intégrés à fanf.ink utilisent le même format que les styles personnalisés. Les styles intégrés ne disposent d'aucune fonctionnalité particulière. Tout ce qu'un style intégré permet de faire peut également être créé manuellement.

## Créer un style

Il existe deux façons de créer un style.

**Créer un style dans eo3 :**

1. Dans l'éditeur de texte enrichi, cliquez sur **✦ Styles**.
2. Cliquez sur **+ Créer / Exporter**.
3. Ouvrez l'onglet **Créer et exporter**.
4. Renseignez les différents éléments du style. Le résultat apparaît immédiatement dans l'aperçu.
5. Consultez les vérifications de compatibilité avec AO3 : elles indiquent les éléments qu'AO3 supprimera lors de la publication.

**Créer un style à partir d'un style intégré :**

1. Cliquez sur **✦ Styles**, puis sur **+ Créer / Exporter**.
2. Ouvrez l'onglet **Bibliothèque et exportation**.
3. Repérez la section **Styles intégrés**.
4. Sélectionnez un style et cliquez sur **Copier et modifier**. Vous obtiendrez une copie que vous pourrez personnaliser.

Vous pouvez également créer manuellement un fichier `.eo3styles.json`. Son format est décrit dans la section suivante.

Pour partager vos styles, utilisez l'onglet **Bibliothèque et exportation**. Les autres auteurs pourront ajouter votre pack depuis l'onglet **Importer un pack**.

## Fichier d'un pack de styles

Un fichier de pack est au format JSON. L'exemple suivant présente un pack contenant un seul style :

```json
{
    "eo3": "styles",
    "version": 1,
    "title": "Styles douillets",
    "author": "Vous",
    "styles": [
        {
            "label": "Parchemin",
            "description": "Une fiche de notes aux tons chaleureux",
            "kind": "block",
            "className": "cozy-parchment",
            "css": ".cozy-parchment { background-color: #fbf7ee; padding: 1em; }"
        }
    ]
}
```

Chaque style peut contenir les propriétés suivantes :

| Propriété | Fonction |
| --- | --- |
| `label`, `description` | Nom et brève description affichés dans le menu **✦ Styles**. |
| `kind` | `inline` enveloppe le texte dans un élément `<span>`. `block` enveloppe les paragraphes dans un `<div>`. `template` insère un modèle HTML. |
| `className` | Classe principale du style. Ne commencez pas son nom par `eo3-` ou `fx-` : ces préfixes sont réservés à fanf.ink. |
| `css` | CSS destiné au Work Skin. N'ajoutez pas `#workskin` : fanf.ink l'ajoutera lors de l'exportation. |
| `templateHtml` | Pour `template`, le HTML à insérer. Pour `inline`, le HTML du modèle intégré (voir ci-dessous). |
| `fields` | Questions auxquelles l'auteur doit répondre lorsqu'il applique le style. |
| `previewSample` | Exemple de texte destiné au petit aperçu. Pour un modèle, ce texte sert de sélection initiale. |
| `previewHtml`, `previewCss` | HTML et CSS utilisés uniquement pour l'aperçu. Ces propriétés sont facultatives. |
| `extraClasses` | Classes supplémentaires utilisées dans votre CSS. Si vous ne les indiquez pas, fanf.ink les détectera automatiquement. |

## Syntaxe des modèles

Un modèle est un document HTML contenant des balises spéciales. fanf.ink remplace chacune de ces balises par la valeur correspondante. Elles peuvent être placées n'importe où, y compris à l'intérieur des attributs. Par exemple : `class="{{alt:in|out}}"`.

Avant d'insérer les valeurs dans le HTML, fanf.ink les sécurise. Le résultat est ensuite traité selon les règles d'AO3. L'aperçu n'affiche donc que ce qui sera conservé après le traitement d'AO3.

| Balise | Ce que fanf.ink produit |
| --- | --- |
| `{{selection}}` | Le texte sélectionné. S'il contient plusieurs lignes, fanf.ink les relie à l'aide de `<br>`. |
| `{{selection\|Texte initial}}` | Le texte sélectionné. Si rien n'est sélectionné, le texte initial est utilisé. |
| `<p class="x">{{selection}}</p>` | Un paragraphe distinct pour chaque ligne sélectionnée. |
| `{{key}}`, `{{key\|Valeur par défaut}}` | La valeur du champ correspondant. |
| `{{#if key}}…{{else}}…{{/if}}` | La première partie si le champ textuel n'est pas vide ou si l'interrupteur est activé. Sinon, la deuxième partie. |
| `{{#if !key}}…{{/if}}` | La condition inverse de `{{#if key}}`. |
| `{{#lines\|Ligne un⏎Ligne deux}}…{{/lines}}` | Le contenu situé entre les balises pour chaque ligne sélectionnée ou pour chaque ligne initiale. |

Entre `{{#lines}}` et `{{/lines}}`, vous pouvez utiliser les balises suivantes :

| Balise | Ce que fanf.ink produit |
| --- | --- |
| `{{line}}` | La ligne entière. |
| `{{text}}`, `{{speaker}}` | Pour une ligne au format `Nom: message`, respectivement le texte du message et le nom de son auteur. |
| `{{index}}` | Numéro de la ligne : 1, 2, 3, etc. |
| `{{alt:a\|b\|…}}` | L'option suivante de la liste, dans l'ordre. Si chaque ligne contient le nom de l'un des deux interlocuteurs ou davantage, les options alternent entre les interlocuteurs. Sinon, elles alternent à chaque ligne. |
| `{{#if speaker}}` | Vrai si la ligne contient un nom d'interlocuteur. |
| `{{#if many-speakers}}` | Vrai si chaque ligne contient un nom d'interlocuteur et qu'il y a au moins trois interlocuteurs différents. |
| `{{#if first}}`, `{{#if last}}` | Vrai respectivement pour la première et la dernière ligne. |

Si le modèle contient une erreur, fanf.ink vous en informe. Par exemple, il peut signaler le nom d'un champ inexistant ou une construction `{{#if}}` dont la balise fermante `{{/if}}` est absente. Ces messages apparaissent à côté des vérifications de compatibilité avec AO3.

## Champs

Un champ est une question à laquelle l'auteur répond lorsqu'il applique votre style. Par exemple :

```json
"fields": [
    { "key": "summary", "label": "Résumé (toujours affiché)", "default": "Divulgâcheur" },
    { "key": "loud", "label": "Mettre le texte en évidence", "type": "toggle", "default": false },
    { "key": "who", "label": "Interlocuteur", "placeholder": "par exemple, Alex", "required": true }
]
```

Si un style comporte des champs, fanf.ink affiche un petit formulaire avant de l'appliquer.

- Un champ textuel peut avoir une valeur `default`, une indication `placeholder` et un paramètre `required`.
- Un interrupteur (`"type": "toggle"`) peut être activé ou désactivé. Vous pouvez l'utiliser avec `{{#if}}`.
- La propriété `key` ne peut contenir que des lettres latines, des chiffres, des tirets `-` et des traits de soulignement `_`.
- N'utilisez pas les clés `line`, `text`, `speaker` ou `index` : elles sont réservées à la construction `{{#lines}}`.
- Un champ dont la clé est `selection` ne crée pas de question distincte. Dans un modèle intégré, il définit le libellé et l'indication associés au texte sélectionné.

## Modèles intégrés

Un modèle intégré est un style de type `inline` dont la propriété `templateHtml` est définie. fanf.ink l'insère sous la forme d'un élément unique. L'auteur peut sélectionner à nouveau cet élément pour modifier ses champs. Il peut également le supprimer tout en conservant son texte.

Le HTML du modèle intégré doit commencer par un élément `<span>` auquel est attribuée la valeur `className` de ce style. Lorsque l'auteur rouvre son œuvre, fanf.ink utilise cette classe pour retrouver le modèle.

Le style intégré **Translate on hover** (« Traduction au survol ») est un exemple de ce type de modèle :

```json
{
    "label": "Traduction au survol",
    "kind": "inline",
    "className": "fx-translate",
    "templateHtml": "<span class=\"fx-translate\">{{selection}}<span class=\"fx-translate-tip\">{{#if parens}}<span class=\"fx-translate-paren\"> (</span>{{/if}}{{translation}}{{#if parens}}<span class=\"fx-translate-paren\">)</span>{{/if}}</span></span>",
    "fields": [
        { "key": "selection", "label": "Texte original", "required": true },
        { "key": "translation", "label": "Traduction (affichée au survol)", "required": true },
        {
            "key": "parens",
            "label": "Afficher la traduction entre parenthèses lorsque les styles sont désactivés",
            "type": "toggle",
            "default": true
        }
    ]
}
```

## Comment fanf.ink crée les styles intégrés

| Style intégré | Fonctionnement |
| --- | --- |
| Texte barré, petites capitales, chuchotement et autres | Styles de type `inline` : une classe CSS et les règles CSS correspondantes. |
| Encadré, lettre, terminal et autres | Styles de type `block` : une classe CSS et les règles CSS correspondantes. |
| Traduction au survol | Modèle intégré avec deux champs textuels et un interrupteur (voir ci-dessus). |
| Messages | Modèle utilisant `{{#lines}}`, `{{alt:fx-msg-in\|fx-msg-out}}` et `{{#if many-speakers}}`. |
| Divulgâcheur rétractable | Modèle basé sur `<details>` avec un champ `summary`. |

## Concevoir des styles accessibles à tous les lecteurs

- Attribuez à chaque champ un libellé `label` explicite. Les lecteurs d'écran le prononcent à l'utilisateur.
- Tenez compte du fait que les lecteurs peuvent désactiver les styles personnalisés sur AO3. Assurez-vous que le texte reste compréhensible même sans ces styles. Par exemple, le style « Traduction au survol » conserve la version « (traduction) » directement dans le texte. Le style de divulgâcheur utilise `<details>`, qui fonctionne également sans CSS.
- Assurez un bon contraste entre la couleur du texte et celle de l'arrière-plan. Vérifiez le rendu avec les thèmes clair et sombre du site.