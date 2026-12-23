# Modifier les blocs directement dans le chapitre

## De quoi s'agit-il ?

En mode simple, fanf.ink affiche chaque bloc du chapitre sous la forme d'un aperçu interactif. Un bloc est un groupe de nœuds, par exemple une lettre ou un journal de conversation.

Habituellement, l'auteur modifie un bloc à l'aide du bouton **Modifier** (*Edit*). Un formulaire s'ouvre alors. Cette méthode fonctionne, mais l'auteur ne voit pas le résultat de ses modifications directement pendant la saisie.

Il est possible de rendre cette expérience plus pratique : permettre à l'auteur de cliquer directement sur l'aperçu et de modifier le texte sur place. C'est un peu comme un formulaire sur papier : l'auteur remplit les champs directement dans le document plutôt que sur une feuille séparée.

Pour cela, vous devez ajouter des attributs `data-edit…` au HTML généré par votre bloc. Ces attributs indiquent à fanf.ink d'où provient chaque élément de l'aperçu.

Quelques points importants concernant ces attributs :

- Ils fonctionnent uniquement dans l'éditeur fanf.ink.
- Lors de l'exportation vers AO3, fanf.ink les supprime. Ils ne sont donc pas transmis à AO3 et n'entraînent aucune surcharge supplémentaire.
- Si un attribut est incorrect, fanf.ink l'ignore. La partie correspondante de l'aperçu ne pourra alors pas être modifiée en cliquant dessus.

## Les quatre types d'attributs

Il existe quatre types d'attributs. Le premier est le plus simple, tandis que le dernier offre le plus de possibilités.

| Attribut | Ce que l'élément affiche | Ce qui se passe au clic |
| --- | --- | --- |
| `data-edit` | Le texte propre de l'élément dans un bloc créé à partir de HTML ordinaire | L'auteur modifie directement ce texte sur place. |
| `data-edit-field="key"` | Une valeur provenant du nœud Settings de ce bloc | L'auteur modifie le paramètre correspondant directement sur place. |
| `data-edit-input="name"` | L'ensemble du texte d'une entrée du bloc | L'auteur modifie l'intégralité du texte de cette entrée. |
| `data-edit-line="n"` | La ligne `n` d'une entrée textuelle utilisée par votre modèle | L'auteur modifie cette ligne à l'aide de la barre d'outils. |

## `data-edit` : les blocs constitués de HTML ordinaire

Utilisez cet attribut pour un bloc dont le résultat est un élément textuel HTML ordinaire, sans Svelte ni scripts.

Ajoutez `data-edit` aux parties que l'auteur pourra modifier :

```html
<p><strong data-edit="text">Alex</strong> <span data-edit="rich">Are you there?</span></p>
```

- `data-edit="text"` autorise uniquement la modification du texte brut.
- `data-edit="rich"` conserve également le gras, l'italique, les liens et les attributs `style`.

fanf.ink enregistre les modifications directement dans le HTML du bloc.

## `data-edit-field` : les valeurs provenant des paramètres

Utilisez cette méthode si votre bloc possède un nœud Settings (voir [Paramètres des blocs](group-settings.md)).

Indiquez la clé du champ sur l'élément qui affiche la valeur correspondante :

```svelte
<h3 data-edit-field="Title">{settings.Title}</h3>
<span data-edit-field="Number" data-edit-prefix="No. ">No. {settings.Number}</span>
```

- Cette méthode fonctionne avec les champs de texte, les champs multiligne, les champs numériques et les champs de sélection.
- `data-edit-prefix` définit le texte que le modèle affiche avant la valeur. Ce texte ne fait pas partie de la valeur elle-même. Dans l'exemple ci-dessus, l'auteur ne modifie que le numéro, et non le libellé « No. ».

## `data-edit-input` : l'ensemble d'une entrée textuelle

Indiquez le nom de l'entrée textuelle sur l'élément qui l'affiche. Utilisez le nom sous lequel cette entrée est transmise à votre modèle.

Lorsque l'auteur clique sur l'élément, fanf.ink ouvre le texte source de l'entrée directement à son emplacement :

```svelte
<div data-edit-input="draft">{@html renderBody(draft)}</div>
```

Cette méthode fonctionne avec tous les modèles. Toutefois, l'auteur modifie le texte source, par exemple `mylo:: hello`, et non le résultat de son traitement qu'il voit dans l'aperçu.

Si votre modèle crée des éléments distincts à partir de chaque ligne de l'entrée, utilisez plutôt la modification ligne par ligne, décrite dans la section suivante.

## `data-edit-line` : modification ligne par ligne

De nombreux modèles lisent une entrée textuelle ligne par ligne. Il peut s'agir, par exemple, d'un journal de conversation avec des lignes au format `name:: message`, d'un scénario de pièce de théâtre ou d'une liste.

Le modèle peut indiquer à fanf.ink quelle ligne du texte source a généré chaque élément du résultat. L'auteur peut alors modifier directement le contenu dans l'aperçu :

- Cliquer sur un message et modifier son texte.
- Choisir un autre interlocuteur dans une liste déroulante.
- Appuyer sur Entrée pour créer une nouvelle ligne.

### Identifier les lignes

Ajoutez les attributs suivants à l'élément qui affiche la ligne :

- `data-edit-line="n"` : numéro de la ligne dans l'entrée source. La première ligne porte le numéro `0`.
- `data-edit-input="name"` : nom de l'entrée textuelle. Vous pouvez indiquer cet attribut directement sur la ligne ou sur l'élément qui l'englobe. Si le bloc ne possède qu'une seule entrée textuelle, cet attribut est facultatif.

### Identifier les différentes parties d'une ligne

Une ligne peut être composée de plusieurs parties, par exemple le nom de l'interlocuteur et son message. Ajoutez `data-edit-part="name"` à chacune de ces parties.

Utilisez ensuite `data-edit-format` pour indiquer à fanf.ink comment reconstituer la ligne à partir de ces différentes parties :

```svelte
<script>
    const FORMAT = '{speaker}:: {text}';
</script>

{#each lines as line}
    <p data-edit-input="conversation" data-edit-line={line.index} data-edit-format={FORMAT}>
        <b data-edit-part="speaker" data-edit-value={line.speaker} data-edit-options={speakers}>
            {line.speakerName}
        </b>
        <span data-edit-part="text" data-edit-placeholder="Say something">{line.text}</span>
    </p>
{/each}
```

Lorsque l'auteur modifie une partie, fanf.ink insère les valeurs de toutes les parties dans le format indiqué. Le résultat remplace ensuite la ligne correspondante dans l'entrée source.

Par exemple, la ligne d'origine est `mylo:: what the helly`. L'auteur remplace le message par `hi`. fanf.ink enregistre alors `mylo:: hi`.

### Tous les attributs de modification ligne par ligne

| Attribut | Où l'ajouter | Fonction |
| --- | --- | --- |
| `data-edit-line` | Sur la ligne | Numéro de la ligne dans l'entrée source. La première ligne porte le numéro `0`. |
| `data-edit-input` | Sur la ligne ou sur l'élément qui l'englobe | Nom de l'entrée à laquelle appartient la ligne. |
| `data-edit-format` | Sur la ligne | Règle de reconstitution de la ligne à partir de ses différentes parties. `{name}` représente la valeur d'une partie. `{{` et `}}` représentent de véritables accolades. Si aucun format n'est indiqué, fanf.ink assemble simplement les valeurs des parties dans leur ordre d'apparition. |
| `data-edit-part` | Sur une partie individuelle de la ligne | Nom de la partie. C'est ce nom qui est utilisé dans le format. Si la ligne ne comporte aucune partie distincte, elle est considérée comme une seule partie nommée `text`. |
| `data-edit-value` | Sur une partie individuelle de la ligne | Valeur de la partie dans le texte source, si elle diffère de celle affichée par le modèle. Par exemple, le texte source contient `mylo`, mais le modèle affiche `MYLO`. Si cet attribut est absent, le texte de la partie elle-même est utilisé. |
| `data-edit-options` | Sur une partie individuelle de la ligne | Transforme la partie en champ de sélection. L'auteur choisit une valeur dans une liste déroulante. Indiquez un tableau JSON de valeurs ou d'objets au format `{ "value": …, "label": … }`. Vous pouvez également énumérer les valeurs en les séparant par `\|`. |
| `data-edit-label` | Sur une partie individuelle de la ligne | Libellé de la liste déroulante. S'il n'est pas indiqué, fanf.ink utilise le nom de la partie avec une majuscule initiale. |
| `data-edit-placeholder` | Sur une partie individuelle de la ligne | Texte affiché par fanf.ink lorsque la partie est vide. |
| `data-edit-mode` | Sur une partie individuelle de la ligne | La valeur `rich` autorise la modification de la partie en tant que texte enrichi (voir ci-dessous). Sans cet attribut, le texte ordinaire est utilisé. |

### Ce que l'auteur peut faire avec une ligne

- **Cliquer sur une partie textuelle** pour la modifier. fanf.ink enregistre les modifications au fur et à mesure de la saisie.
- **Appuyer sur Entrée** pour diviser la ligne en deux à l'emplacement du curseur. Le texte situé après le curseur passe dans une nouvelle ligne en dessous. Cette nouvelle ligne conserve les mêmes options de sélection, notamment le même interlocuteur. Une fois l'aperçu mis à jour, l'auteur peut modifier la nouvelle ligne.
- **Appuyer sur Retour arrière (Backspace)** dans une ligne vide pour la supprimer.
- **Appuyer sur Échap (Escape)** pour annuler toutes les modifications en cours. La touche **Tab** déplace le focus vers la partie modifiable suivante.
- **Utiliser la barre d'outils de la ligne.** Elle apparaît au-dessus de la ligne survolée par le pointeur ainsi qu'au-dessus de celle que l'auteur est en train de modifier. Elle contient une liste déroulante pour chaque champ de sélection et des boutons permettant d'ajouter une ligne en dessous, de déplacer la ligne vers le haut ou vers le bas et de la supprimer.

Les listes déroulantes fonctionnent même lorsque le modèle masque la partie correspondante de la ligne. Par exemple, le modèle peut masquer le nom de l'interlocuteur tout en le laissant accessible aux technologies d'assistance.

### Compter les lignes comme le fait fanf.ink

fanf.ink modifie la ligne indiquée par `data-edit-line`. Vous devez donc compter les lignes de la même manière que le fait eo3.

- **Entrées HTML** (texte enrichi et nœuds textuels en mode HTML) : chaque élément de premier niveau est considéré comme une ligne distincte. Il s'agit généralement d'un élément `p` par paragraphe.

  Dans votre modèle, vous pouvez procéder ainsi :

  ```js
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = Array.from(doc.body.children).map((el) => el.textContent);
  ```

  `doc.querySelectorAll('p')` renverra les mêmes lignes si l'entrée ne contient que des paragraphes. Toutefois, si elle comporte une liste ou un paragraphe à l'intérieur d'un autre élément, le résultat sera incorrect.

- **Autres entrées** (texte brut) : chaque ligne séparée par le caractère `\n` est considérée comme une ligne distincte. Vous pouvez obtenir ces lignes avec `text.split('\n')`.

  Comptez également les lignes vides, même si vous ne les affichez pas dans l'aperçu.

### Texte enrichi : `data-edit-mode="rich"`

Par défaut, une partie de ligne est considérée comme du texte ordinaire. Lorsque l'auteur la modifie, fanf.ink réenregistre la ligne sous forme de texte brut. Le gras et l'italique sont alors perdus.

Votre modèle peut afficher du HTML de ligne avec sa mise en forme. Pour autoriser ce type de modification, ajoutez `data-edit-mode="rich"` à la partie correspondante :

```svelte
<span data-edit-part="text" data-edit-mode="rich">{@html line.html}</span>
```

Lorsque l'auteur clique sur cette partie, fanf.ink ouvre un éditeur de texte enrichi directement à cet emplacement. L'éditeur a la même apparence que la partie modifiable. Lorsqu'un texte est sélectionné, la même barre d'outils que pour le texte du chapitre apparaît : ✦ Styles, gras et italique, liens, ruby, couleurs et autres outils.

- Entrée divise la ligne à l'emplacement du curseur. La mise en forme accompagne le texte déplacé dans la nouvelle ligne.
- Maj+Entrée ajoute un saut de ligne à l'intérieur de la même ligne.
- Un clic en dehors de la partie en cours de modification termine l'édition. Un clic sur la barre d'outils ou sur ses fenêtres contextuelles ne met pas fin à l'édition.

Si une ligne contient au moins une partie en texte enrichi, fanf.ink réenregistre la ligne entière sous forme de HTML :

- La partie mise en forme est enregistrée en HTML.
- Les autres parties et le texte ordinaire du format sont enregistrés sous forme de texte. fanf.ink les sécurise pour leur insertion dans du HTML.
- fanf.ink traite le HTML selon les règles d'AO3, tout en conservant les attributs `style`. Lors de l'exportation, fanf.ink transfère les styles dans le Work Skin.
- Les paragraphes à l'intérieur d'une partie sont convertis en sauts de ligne, puisque cette partie se trouve sur une seule ligne.
- L'éditeur enregistre le HTML selon ses propres règles. Par exemple, il peut convertir `color: red` en `color: red;`. Le même comportement se produit lors de la modification du texte d'un chapitre.

Le HTML affiché par votre modèle doit contenir uniquement le HTML de cette ligne, sans les fragments affichés par les autres parties.

Par exemple, pour une ligne au format `name:: text`, vous devez supprimer `name::` du début du HTML du paragraphe :

```js
const html = paragraph.innerHTML.replace(/^.*?::/s, '').trim();
```

### Points à retenir

- **Dans Svelte, le format doit être défini comme une expression.** Dans une construction telle que `data-edit-format="{speaker}: {text}"`, Svelte interprétera `{speaker}` comme du code. Utilisez une constante contenant une chaîne de caractères, comme dans l'exemple ci-dessus. Vous pouvez également écrire `data-edit-format={'{speaker}:: {text}'}`.
- **Le format doit permettre de reconstituer la ligne d'origine.** Si le modèle supprime les espaces ou convertit les lettres en minuscules, fanf.ink enregistre la valeur indiquée dans `data-edit-value`. Cela fonctionne correctement si le modèle traite cette valeur de la même manière.
- **Chaque ligne doit avoir son propre numéro.** Il arrive qu'une ligne ne contienne pas de nom d'interlocuteur et que le modèle l'ajoute au message de l'interlocuteur précédent. Même dans ce cas, elle doit posséder son propre `data-edit-line`. Indiquez dans `data-edit-value` l'interlocuteur de la ligne précédente. fanf.ink enregistrera alors la nouvelle ligne avec le nom de cet interlocuteur. L'apparence du résultat restera inchangée.
- **Un interlocuteur absent de la liste peut également être utilisé.** La liste déroulante affichera sa valeur actuelle avec la mention « absent de la liste » (*not in the list*). L'auteur pourra ensuite choisir un interlocuteur parmi ceux proposés.