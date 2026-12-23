# Styles und Stilsets

## Was ist das?

Ein Stil ist eine Formatierung, die ein Autor auf seinen Text anwenden kann. Ein Stil kann Text beispielsweise in eine Notizkarte, ein Flüstern oder eine Textnachricht verwandeln.

Der Autor markiert einen Text, klickt auf **✦ „Styles“** und wählt die gewünschte Variante aus. fanf.ink fügt das erforderliche HTML und CSS hinzu, um diese Formatierung zu erzeugen.

Ein Stilset ist eine Datei, die einen oder mehrere Stile enthält. Sie können ein eigenes Stilset erstellen und es mit anderen Autoren teilen. Diese können es importieren und Ihre Stile verwenden.

Alle in fanf.ink enthaltenen Stile verwenden dasselbe Format wie benutzerdefinierte Stile. Für integrierte Stile gibt es keine besonderen Funktionen. Alles, was ein integrierter Stil kann, lässt sich auch selbst umsetzen.

## Einen Stil erstellen

Es gibt zwei Möglichkeiten, einen Stil zu erstellen.

**Einen Stil in eo3 erstellen:**

1. Klicken Sie im Rich-Text-Editor auf **✦ „Styles“**.
2. Klicken Sie auf **+ „Create / Export“**.
3. Öffnen Sie den Tab **„Create & Export“**.
4. Füllen Sie die erforderlichen Bestandteile des Stils aus. Das Ergebnis wird sofort in der Vorschau angezeigt.
5. Sehen Sie sich die AO3-Prüfungen an: Sie zeigen, welche Elemente AO3 bei der Veröffentlichung entfernen wird.

**Einen Stil auf Grundlage eines integrierten Stils erstellen:**

1. Klicken Sie auf **✦ „Styles“** und anschließend auf **+ „Create / Export“**.
2. Öffnen Sie den Tab **„Library & Export“**.
3. Suchen Sie den Abschnitt **„Built-in styles“**.
4. Wählen Sie einen Stil aus und klicken Sie auf **„Copy & Edit“**. Sie erhalten eine Kopie, die Sie bearbeiten können.

Sie können auch manuell eine Datei im Format `.eo3styles.json` erstellen. Ihr Format wird im nächsten Abschnitt beschrieben.

Um Ihre Stile zu teilen, verwenden Sie den Tab **„Library & Export“**. Andere Autoren können Ihr Stilset über den Tab **„Import Style Set“** hinzufügen.

## Die Stilset-Datei

Die Stilset-Datei liegt im JSON-Format vor. Das folgende Beispiel zeigt ein Stilset mit einem einzigen Stil:

```json
{
    "eo3": "styles",
    "version": 1,
    "title": "Gemütliche Stile",
    "author": "Sie",
    "styles": [
        {
            "label": "Pergament",
            "description": "Eine warme Notizkarte",
            "kind": "block",
            "className": "cozy-parchment",
            "css": ".cozy-parchment { background-color: #fbf7ee; padding: 1em; }"
        }
    ]
}
```

Jeder Stil kann folgende Eigenschaften enthalten:

| Eigenschaft | Zweck |
| --- | --- |
| `label`, `description` | Name und Kurzbeschreibung, die im Menü **✦ „Styles“** angezeigt werden. |
| `kind` | `inline` umschließt den Text mit einem `<span>`-Element. `block` umschließt Absätze mit einem `<div>`-Element. `template` fügt eine HTML-Vorlage ein. |
| `className` | Die Hauptklasse des Stils. Verwenden Sie keine Namen, die mit `eo3-` oder `fx-` beginnen: Diese sind für fanf.ink reserviert. |
| `css` | CSS für den Work Skin. Fügen Sie kein `#workskin` hinzu: fanf.ink ergänzt es beim Export. |
| `templateHtml` | Bei `template` das einzufügende HTML. Bei `inline` das HTML einer Inline-Vorlage (siehe unten). |
| `fields` | Fragen, die der Autor beim Anwenden des Stils beantworten muss. |
| `previewSample` | Beispieltext für eine kleine Vorschau. Bei einer Vorlage wird dieser Text als markierter Text verwendet. |
| `previewHtml`, `previewCss` | HTML und CSS, die ausschließlich für die Vorschau verwendet werden. Diese Eigenschaften sind optional. |
| `extraClasses` | Zusätzliche Klassen, die in Ihrem CSS verwendet werden. Wenn Sie sie nicht angeben, ermittelt fanf.ink sie selbstständig. |

## Vorlagensyntax

Eine Vorlage ist HTML mit speziellen Tags. fanf.ink ersetzt jedes dieser Tags durch den entsprechenden Wert. Die Tags können überall platziert werden, auch innerhalb von Attributen. Zum Beispiel: `class="{{alt:in|out}}"`.

Bevor fanf.ink Werte in HTML einfügt, maskiert es sie auf sichere Weise. Anschließend wird das Ergebnis nach den AO3-Regeln verarbeitet. Daher zeigt die Vorschau nur das an, was auch nach der Verarbeitung durch AO3 erhalten bleibt.

| Tag | Wodurch fanf.ink es ersetzt |
| --- | --- |
| `{{selection}}` | Der markierte Text. Wenn er mehrere Zeilen enthält, verbindet fanf.ink sie mit `<br>`. |
| `{{selection\|Anfangstext}}` | Der markierte Text. Wenn nichts markiert ist, wird der Anfangstext verwendet. |
| `<p class="x">{{selection}}</p>` | Einen separaten Absatz für jede markierte Zeile. |
| `{{key}}`, `{{key\|Standardwert}}` | Den Wert des entsprechenden Feldes. |
| `{{#if key}}…{{else}}…{{/if}}` | Den ersten Teil, wenn ein Textfeld ausgefüllt oder ein Schalter aktiviert ist. Andernfalls den zweiten Teil. |
| `{{#if !key}}…{{/if}}` | Die umgekehrte Bedingung von `{{#if key}}`. |
| `{{#lines\|Zeile eins⏎Zeile zwei}}…{{/lines}}` | Den Inhalt zwischen den Tags für jede markierte Zeile oder jede Anfangszeile. |

Zwischen `{{#lines}}` und `{{/lines}}` können Sie folgende Tags verwenden:

| Tag | Wodurch fanf.ink es ersetzt |
| --- | --- |
| `{{line}}` | Die gesamte Zeile. |
| `{{text}}`, `{{speaker}}` | Bei einer Zeile im Format `Name: Nachricht` den Nachrichtentext beziehungsweise den Namen des Sprechers. |
| `{{index}}` | Die Zeilennummer: 1, 2, 3 usw. |
| `{{alt:a\|b\|…}}` | Der nächste Wert aus der Liste, der der Reihe nach verwendet wird. Wenn jede Zeile den Namen eines von zwei oder mehreren Teilnehmern enthält, wechseln die Werte zwischen den Teilnehmern. Andernfalls wechseln sie mit jeder Zeile. |
| `{{#if speaker}}` | Wahr, wenn die Zeile einen Teilnehmernamen enthält. |
| `{{#if many-speakers}}` | Wahr, wenn jede Zeile einen Teilnehmernamen enthält und es mindestens drei verschiedene Teilnehmer gibt. |
| `{{#if first}}`, `{{#if last}}` | Wahr für die erste beziehungsweise letzte Zeile. |

Wenn die Vorlage einen Fehler enthält, weist fanf.ink darauf hin. Beispielsweise wird ein nicht vorhandenes Feld oder eine `{{#if}}`-Konstruktion ohne schließendes `{{/if}}` gemeldet. Diese Meldungen erscheinen neben den AO3-Prüfungen.

## Felder

Ein Feld ist eine Frage, die der Autor beim Anwenden Ihres Stils beantwortet. Zum Beispiel:

```json
"fields": [
    { "key": "summary", "label": "Kurzbeschreibung (wird immer angezeigt)", "default": "Spoiler" },
    { "key": "loud", "label": "Text laut darstellen", "type": "toggle", "default": false },
    { "key": "who", "label": "Teilnehmer", "placeholder": "z. B. Alex", "required": true }
]
```

Wenn ein Stil Felder enthält, zeigt fanf.ink vor dem Anwenden des Stils ein kleines Formular an.

- Ein Textfeld kann einen `default`-Wert, einen Platzhalter `placeholder` und die Eigenschaft `required` haben.
- Ein Schalter (`"type": "toggle"`) kann aktiviert oder deaktiviert sein. Er kann mit `{{#if}}` verwendet werden.
- Für `key` sind lateinische Buchstaben, Ziffern, Bindestriche `-` und Unterstriche `_` zulässig.
- Verwenden Sie nicht die Schlüssel `line`, `text`, `speaker` oder `index`: Diese sind für die Konstruktion `{{#lines}}` reserviert.
- Ein Feld mit dem Schlüssel `selection` erzeugt keine separate Frage. In einer Inline-Vorlage legt es die Beschriftung und den Platzhalter für den markierten Text fest.

## Inline-Vorlagen

Eine Inline-Vorlage ist ein Stil vom Typ `inline`, für den die Eigenschaft `templateHtml` festgelegt wurde. fanf.ink fügt sie als ein einzelnes Element ein. Der Autor kann dieses Element erneut auswählen, um seine Felder zu ändern. Es kann auch entfernt werden, ohne dass der Text dabei verloren geht.

Das HTML einer Inline-Vorlage muss mit einem `<span>` beginnen, dessen Klasse dem Wert von `className` dieses Stils entspricht. Wenn der Autor seine Arbeit erneut öffnet, verwendet fanf.ink diese Klasse, um die Vorlage zu finden.

Der integrierte Stil **Translate on hover** („Übersetzung beim Überfahren mit der Maus“) ist eine solche Vorlage:

```json
{
    "label": "Translate on hover",
    "kind": "inline",
    "className": "fx-translate",
    "templateHtml": "<span class=\"fx-translate\">{{selection}}<span class=\"fx-translate-tip\">{{#if parens}}<span class=\"fx-translate-paren\"> (</span>{{/if}}{{translation}}{{#if parens}}<span class=\"fx-translate-paren\">)</span>{{/if}}</span></span>",
    "fields": [
        { "key": "selection", "label": "Originaltext", "required": true },
        { "key": "translation", "label": "Übersetzung (wird beim Überfahren mit der Maus angezeigt)", "required": true },
        {
            "key": "parens",
            "label": "Variante (Übersetzung) anzeigen, wenn Styles deaktiviert sind",
            "type": "toggle",
            "default": true
        }
    ]
}
```

## Wie fanf.ink integrierte Stile erstellt

| Integrierter Stil | Umsetzung |
| --- | --- |
| Durchgestrichener Text, Kapitälchen, Flüstern und andere | `inline`-Stile: eine CSS-Klasse und die entsprechenden CSS-Regeln. |
| Sprechblase, Brief, Terminal und andere | `block`-Stile: eine CSS-Klasse und die entsprechenden CSS-Regeln. |
| Translate on hover | Eine Inline-Vorlage mit zwei Textfeldern und einem Schalter (siehe oben). |
| Textnachrichten | Eine Vorlage mit `{{#lines}}`, `{{alt:fx-msg-in\|fx-msg-out}}` und `{{#if many-speakers}}`. |
| Aufklappbarer Spoiler | Eine Vorlage auf Grundlage von `<details>` mit einem Feld `summary`. |

## Stile für alle Leser zugänglich gestalten

- Geben Sie jedem Feld eine aussagekräftige Beschriftung `label`. Screenreader lesen diese dem Benutzer vor.
- Berücksichtigen Sie, dass Leser benutzerdefinierte Stile auf AO3 deaktivieren können. Stellen Sie sicher, dass der Text auch ohne diese Stile verständlich bleibt. Beispielsweise behält der Stil „Translate on hover“ die Variante „(Übersetzung)“ direkt im Text bei. Der Spoiler-Stil verwendet `<details>`, das auch ohne CSS funktioniert.
- Sorgen Sie für einen ausreichenden Kontrast zwischen Text- und Hintergrundfarbe. Überprüfen Sie die Darstellung sowohl mit dem hellen als auch mit dem dunklen Website-Design.