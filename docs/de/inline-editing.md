# Blöcke direkt im Kapitel bearbeiten

## Was ist das?

Im vereinfachten Modus zeigt fanf.ink jeden Kapitelblock als interaktive Vorschau an. Ein Block ist eine Gruppe von Nodes, zum Beispiel ein Brief oder ein Chatverlauf.

Normalerweise bearbeitet der Autor einen Block über die Schaltfläche **Edit**. Beim Anklicken öffnet sich ein Formular. Das funktioniert, allerdings sieht der Autor das Ergebnis seiner Änderungen nicht unmittelbar während der Eingabe.

Das lässt sich komfortabler gestalten: Sie können dem Autor ermöglichen, direkt auf die Vorschau zu klicken und den Text an Ort und Stelle zu bearbeiten. Das ist vergleichbar mit einem Papierformular: Der Autor füllt die Felder direkt im Dokument aus, statt auf einem separaten Blatt.

Dazu müssen Sie dem HTML, das Ihr Block erzeugt, `data-edit…`-Attribute hinzufügen. Diese Attribute teilen fanf.ink mit, woher die einzelnen Teile der Vorschau stammen.

Einige wichtige Eigenschaften dieser Attribute:

- Sie funktionieren nur im Editor von fanf.ink.
- Beim Export für AO3 entfernt fanf.ink sie. Sie gelangen nicht zu AO3 und verursachen keinen zusätzlichen Aufwand.
- Wenn ein Attribut ungültig ist, ignoriert fanf.ink es. Der entsprechende Teil der Vorschau kann dann nicht durch Anklicken bearbeitet werden.

## Die vier Attributtypen

Es gibt vier Arten von Attributen. Das erste ist am einfachsten, das letzte bietet die meisten Möglichkeiten.

| Attribut | Was das Element anzeigt | Was beim Anklicken passiert |
| --- | --- | --- |
| `data-edit` | Den eigenen Text des Elements in einem Block, der aus einfachem HTML erstellt wurde | Der Autor bearbeitet diesen Text direkt an Ort und Stelle. |
| `data-edit-field="key"` | Einen Wert aus dem Settings-Node dieses Blocks | Der Autor bearbeitet die entsprechende Einstellung direkt an Ort und Stelle. |
| `data-edit-input="name"` | Den gesamten Texteingang des Blocks | Der Autor bearbeitet den gesamten Text dieses Eingangs. |
| `data-edit-line="n"` | Die Zeile `n` eines Texteingangs, den Ihre Vorlage ausliest | Der Autor bearbeitet diese Zeile über eine Werkzeugleiste. |

## `data-edit`: Blöcke aus einfachem HTML

Verwenden Sie dieses Attribut für einen Block, dessen Ergebnis ein gewöhnliches HTML-Textelement ohne Svelte oder Skripte ist.

Fügen Sie `data-edit` zu den Teilen hinzu, die der Autor bearbeiten können soll:

```html
<p><strong data-edit="text">Alex</strong> <span data-edit="rich">Are you there?</span></p>
```

- `data-edit="text"` erlaubt nur die Bearbeitung von einfachem Text.
- `data-edit="rich"` erhält zusätzlich Fettdruck, Kursivschrift, Links und `style`-Attribute.

fanf.ink schreibt die Änderungen direkt in das HTML des Blocks.

## `data-edit-field`: Werte aus den Einstellungen

Verwenden Sie diese Variante, wenn der Block einen Settings-Node besitzt (siehe [Blockeinstellungen](group-settings.md)).

Geben Sie den Feldschlüssel auf dem Element an, das den entsprechenden Wert anzeigt:

```svelte
<h3 data-edit-field="Title">{settings.Title}</h3>
<span data-edit-field="Number" data-edit-prefix="No. ">No. {settings.Number}</span>
```

- Diese Methode funktioniert mit Textfeldern, mehrzeiligen Textfeldern, Zahlenfeldern und Auswahlfeldern.
- `data-edit-prefix` legt den Text fest, den die Vorlage vor dem Wert anzeigt. Dieser Text ist nicht Bestandteil des eigentlichen Wertes. Im obigen Beispiel bearbeitet der Autor nur die Nummer, nicht die Bezeichnung „No. “.

## `data-edit-input`: Den gesamten Texteingang bearbeiten

Geben Sie den Namen des Texteingangs auf dem Element an, das ihn darstellt. Verwenden Sie dabei den Namen, unter dem dieser Eingang an Ihre Vorlage übergeben wird.

Wenn der Autor auf das Element klickt, öffnet fanf.ink den ursprünglichen Text des Eingangs direkt an dieser Stelle:

```svelte
<div data-edit-input="draft">{@html renderBody(draft)}</div>
```

Diese Methode funktioniert mit allen Vorlagen. Der Autor bearbeitet jedoch den ursprünglichen Text, beispielsweise `mylo:: hello`, und nicht das verarbeitete Ergebnis, das in der Vorschau angezeigt wird.

Wenn Ihre Vorlage für jede Zeile des Eingangs separate Elemente erzeugt, verwenden Sie die zeilenweise Bearbeitung, die im nächsten Abschnitt beschrieben wird.

## `data-edit-line`: Zeilenweise Bearbeitung

Viele Vorlagen lesen einen Texteingang zeilenweise aus. Zum Beispiel ein Chatverlauf mit Zeilen im Format `name:: message`, ein Theaterskript oder eine Liste.

Die Vorlage kann fanf.ink mitteilen, welche Zeile des Originaltexts das jeweilige Ausgabeelement erzeugt hat. Dadurch kann der Autor den Inhalt direkt in der Vorschau bearbeiten:

- Auf eine Nachricht klicken und ihren Text ändern.
- Einen anderen Teilnehmer aus einem Dropdown-Menü auswählen.
- Enter drücken, um eine neue Zeile zu beginnen.

### Zeilen kennzeichnen

Fügen Sie dem Element, das die Zeile darstellt, die folgenden Attribute hinzu:

- `data-edit-line="n"`: Die Zeilennummer im ursprünglichen Eingang. Die erste Zeile hat die Nummer `0`.
- `data-edit-input="name"`: Der Name des Texteingangs. Dieses Attribut kann direkt auf der Zeile oder auf dem Element angegeben werden, das sie umschließt. Wenn der Block nur einen Texteingang hat, ist dieses Attribut optional.

### Bestandteile einer Zeile kennzeichnen

Eine Zeile kann aus mehreren Bestandteilen bestehen, zum Beispiel aus dem Namen eines Teilnehmers und der Nachricht. Fügen Sie jedem dieser Bestandteile `data-edit-part="name"` hinzu.

Verwenden Sie anschließend `data-edit-format`, um fanf.ink mitzuteilen, wie diese Bestandteile wieder zu einer Zeile zusammengesetzt werden sollen:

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

Wenn der Autor einen einzelnen Bestandteil bearbeitet, setzt fanf.ink die Werte aller Bestandteile in das angegebene Format ein. Das Ergebnis ersetzt anschließend die entsprechende Zeile des ursprünglichen Eingangs.

Beispiel: Die ursprüngliche Zeile lautet `mylo:: what the helly`. Der Autor ändert die Nachricht in `hi`. fanf.ink schreibt daraufhin `mylo:: hi` zurück.

### Alle Attribute für die zeilenweise Bearbeitung

| Attribut | Wo es hinzugefügt wird | Zweck |
| --- | --- | --- |
| `data-edit-line` | Auf der Zeile | Zeilennummer im ursprünglichen Eingang. Die erste Zeile hat die Nummer `0`. |
| `data-edit-input` | Auf der Zeile oder dem umschließenden Element | Name des Eingangs, zu dem die Zeile gehört. |
| `data-edit-format` | Auf der Zeile | Regel zum Zusammensetzen der Zeile aus ihren Bestandteilen. `{name}` steht für den Wert eines Bestandteils. `{{` und `}}` stehen für echte geschweifte Klammern. Wenn kein Format angegeben ist, verbindet fanf.ink die Werte der Bestandteile einfach der Reihe nach. |
| `data-edit-part` | Auf einem einzelnen Bestandteil der Zeile | Name des Bestandteils. Dieser Name wird auch im Format verwendet. Wenn die Zeile keine einzelnen Bestandteile hat, wird sie als ein Bestandteil mit dem Namen `text` behandelt. |
| `data-edit-value` | Auf einem einzelnen Bestandteil der Zeile | Wert des Bestandteils im ursprünglichen Eingang, falls er sich von dem durch die Vorlage angezeigten Wert unterscheidet. Beispielsweise steht im Originaltext `mylo`, während die Vorlage `MYLO` anzeigt. Wenn das Attribut nicht angegeben ist, wird der Text des Bestandteils selbst verwendet. |
| `data-edit-options` | Auf einem einzelnen Bestandteil der Zeile | Wandelt den Bestandteil in ein Auswahlfeld um. Der Autor wählt einen Wert aus einem Dropdown-Menü. Geben Sie ein JSON-Array mit Werten oder Objekten im Format `{ "value": …, "label": … }` an. Alternativ können Sie die Werte durch `\|` getrennt auflisten. |
| `data-edit-label` | Auf einem einzelnen Bestandteil der Zeile | Bezeichnung des Dropdown-Menüs. Wenn sie nicht angegeben ist, verwendet fanf.ink den Namen des Bestandteils mit einem Großbuchstaben am Anfang. |
| `data-edit-placeholder` | Auf einem einzelnen Bestandteil der Zeile | Text, den fanf.ink anzeigt, wenn der Bestandteil leer ist. |
| `data-edit-mode` | Auf einem einzelnen Bestandteil der Zeile | Der Wert `rich` erlaubt es, den Bestandteil als formatierten Text zu bearbeiten (siehe unten). Ohne dieses Attribut wird einfacher Text verwendet. |

### Was der Autor mit einer Zeile machen kann

- **Auf einen Textbestandteil klicken**, um ihn zu bearbeiten. fanf.ink speichert die Änderungen während der Eingabe.
- **Enter drücken**, um die Zeile an der Cursorposition in zwei Zeilen aufzuteilen. Der Text nach dem Cursor wird in eine neue Zeile darunter verschoben. Die neue Zeile übernimmt dieselben Auswahlmöglichkeiten, zum Beispiel denselben Teilnehmer. Sobald die Vorschau aktualisiert wurde, kann der Autor auch die neue Zeile bearbeiten.
- **Backspace drücken**, während eine Zeile leer ist, um sie zu löschen.
- **Escape drücken**, um die gesamte Bearbeitung abzubrechen. **Tab** verschiebt den Fokus zum nächsten bearbeitbaren Bestandteil.
- **Die Zeilen-Werkzeugleiste verwenden.** Sie erscheint über der Zeile, auf die der Mauszeiger zeigt, sowie über der Zeile, die der Autor gerade bearbeitet. Sie enthält ein Dropdown-Menü für jedes Auswahlfeld und Schaltflächen, um eine Zeile darunter hinzuzufügen, die Zeile nach oben oder unten zu verschieben oder sie zu löschen.

Dropdown-Menüs funktionieren auch dann, wenn die Vorlage den entsprechenden Bestandteil der Zeile ausblendet. Beispielsweise kann eine Vorlage den Namen eines Teilnehmers verbergen und ihn nur für Screenreader zugänglich lassen.

### Zeilen genauso zählen wie fanf.ink

fanf.ink bearbeitet die Zeile, die in `data-edit-line` angegeben ist. Deshalb müssen Sie die Zeilen genauso zählen wie eo3.

- **HTML-Eingänge** (formatierter Text und Text-Nodes im HTML-Modus): Jedes Element auf oberster Ebene gilt als eigene Zeile. Normalerweise entspricht ein `<p>`-Element einem Absatz.

  In Ihrer Vorlage können Sie Folgendes verwenden:

  ```js
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = Array.from(doc.body.children).map((el) => el.textContent);
  ```

  `doc.querySelectorAll('p')` liefert dieselben Zeilen, wenn der Eingang ausschließlich Absätze enthält. Wenn jedoch eine Liste oder ein Absatz innerhalb eines anderen Elements vorkommt, ist das Ergebnis nicht korrekt.

- **Alle anderen Eingänge** (einfacher Text): Jede Zeile zwischen zwei `\n`-Zeichen gilt als eigene Zeile. Verwenden Sie `text.split('\n')`, um diese Zeilen zu erhalten.

  Zählen Sie auch leere Zeilen mit, selbst wenn Sie sie in der Vorschau nicht anzeigen.

### Formatierter Text: `data-edit-mode="rich"`

Standardmäßig wird ein Zeilenbestandteil als einfacher Text behandelt. Wenn der Autor einen solchen Bestandteil bearbeitet, schreibt fanf.ink die Zeile erneut als einfachen Text. Dabei gehen Fettdruck und Kursivschrift verloren.

Ihre Vorlage kann den HTML-Inhalt einer Zeile einschließlich der Formatierung anzeigen. Um die Bearbeitung solcher Inhalte zu ermöglichen, fügen Sie dem entsprechenden Bestandteil `data-edit-mode="rich"` hinzu:

```svelte
<span data-edit-part="text" data-edit-mode="rich">{@html line.html}</span>
```

Wenn der Autor auf einen solchen Bestandteil klickt, öffnet fanf.ink direkt an dieser Stelle einen integrierten Rich-Text-Editor. Der Editor sieht genauso aus wie der bearbeitete Bestandteil. Wenn Text markiert wird, erscheint dieselbe Werkzeugleiste wie beim Bearbeiten eines Kapitels: ✦ Style, Fettdruck und Kursivschrift, Links, Ruby, Farben und weitere Werkzeuge.

- Enter teilt die Zeile an der Cursorposition. Die Formatierung wird zusammen mit dem Text in die neue Zeile übernommen.
- Shift+Enter fügt einen Zeilenumbruch innerhalb derselben Zeile ein.
- Ein Klick außerhalb des bearbeiteten Bestandteils beendet die Bearbeitung. Ein Klick auf die Werkzeugleiste oder ihre Fenster beendet sie nicht.

Wenn eine Zeile mindestens einen Bestandteil mit formatiertem Text enthält, schreibt fanf.ink die gesamte Zeile wieder als HTML:

- Der formatierte Bestandteil wird als HTML gespeichert.
- Die übrigen Bestandteile und der normale Formattext werden als Text gespeichert. fanf.ink maskiert sie so, dass sie sicher in HTML eingefügt werden können.
- fanf.ink verarbeitet das HTML nach den AO3-Regeln, behält jedoch `style`-Attribute bei. Beim Export überträgt fanf.ink die Stile in den Work Skin.
- Absätze innerhalb eines Bestandteils werden in Zeilenumbrüche umgewandelt, da sich der Bestandteil innerhalb einer einzelnen Zeile befindet.
- Der Editor schreibt HTML nach seinen eigenen Regeln. Beispielsweise kann er `color: red` in `color: red;` umwandeln. Dasselbe geschieht auch beim Bearbeiten von Kapiteltext.

Das HTML, das Ihre Vorlage anzeigt, muss genau den HTML-Inhalt dieser Zeile enthalten, ohne Fragmente, die von anderen Bestandteilen dargestellt werden.

Beispielsweise müssen Sie bei einer Zeile im Format `name:: text` das Präfix `name::` am Anfang des HTML-Absatzes entfernen:

```js
const html = paragraph.innerHTML.replace(/^.*?::/s, '').trim();
```

### Wichtige Hinweise

- **In Svelte muss das Format als Ausdruck angegeben werden.** Bei `data-edit-format="{speaker}: {text}"` interpretiert Svelte `{speaker}` als Code. Verwenden Sie eine String-Konstante wie im obigen Beispiel. Alternativ können Sie `data-edit-format={'{speaker}:: {text}'}` schreiben.
- **Das Format muss es ermöglichen, die ursprüngliche Zeile wiederherzustellen.** Wenn Ihre Vorlage Leerzeichen entfernt oder Buchstaben in Kleinbuchstaben umwandelt, schreibt fanf.ink den in `data-edit-value` angegebenen Wert zurück. Das funktioniert korrekt, wenn die Vorlage diesen Wert auf dieselbe Weise verarbeitet.
- **Jede Zeile benötigt eine eigene Nummer.** Manchmal enthält eine Zeile keinen Teilnehmernamen und die Vorlage ordnet sie stattdessen der Nachricht des vorherigen Teilnehmers zu. Auch in diesem Fall muss sie eine eigene `data-edit-line` haben. Geben Sie in `data-edit-value` den Teilnehmer aus der vorherigen Zeile an. Dann schreibt fanf.ink die neue Zeile mit dem Namen dieses Teilnehmers zurück. Das Aussehen des Ergebnisses bleibt unverändert.
- **Auch Teilnehmer, die nicht in der Liste stehen, können verwendet werden.** Das Dropdown-Menü zeigt ihren aktuellen Wert mit dem Hinweis „not in the list“ an. Anschließend kann der Autor einen Teilnehmer aus der Liste auswählen.