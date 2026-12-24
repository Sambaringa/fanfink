# Blockeinstellungen

## Was ist das?

Ein Block ist eine Gruppe von Nodes, die ein einzelnes Element eines Kapitels erzeugt, zum Beispiel einen Brief oder einen Chatverlauf. Die Einstellungen sind ein Formular, das mit einem Block verknüpft ist. Der Autor ändert die Werte im Formular, und der Inhalt des Blocks wird entsprechend aktualisiert.

Stellen Sie sich einen Block als einen Mechanismus und die Einstellungen als dessen Regler vor. Der Autor kann die Regler bedienen, ohne den Mechanismus selbst öffnen zu müssen.

Das Formular wird mithilfe eines **Settings**-Nodes erstellt. Fügen Sie diesen Node zu einem Block hinzu und legen Sie fest, welche Fragen er stellen soll.

## Einstellungen zu einem Block hinzufügen

1. Fügen Sie der Gruppe einen **Settings**-Node hinzu.
2. Übergeben Sie den Settings-Node als benannten Eingang an einen Svelte-Node. Verwenden Sie dafür den Namen `settings`.
3. Importieren Sie die Einstellungen im Svelte-Code:

   ```js
   import settings from './settings';
   // settings.signature, settings.size usw.
   ```

4. Wechseln Sie in den Node-Ansichtsmodus. Öffnen Sie auf dem Settings-Node den Abschnitt **Fields**.
5. Fügen Sie für jede Frage ein Feld hinzu. Um ein Feld zu bearbeiten, öffnen Sie dessen **Options for**.
6. Wechseln Sie in den vereinfachten Modus. Öffnen Sie **Customize** und aktivieren Sie beim Settings-Node die Option **show up front**.

Jetzt wird dem Autor das Formular angezeigt. Die übrigen Nodes bleiben im Abschnitt Customize und stören den Arbeitsablauf nicht.

## Einstellungsdaten

Sie können die Daten des Settings-Nodes auch manuell festlegen. Sie liegen im JSON-Format vor:

```json
{
    "fields": [
        { "key": "signed", "label": "Unterschrift hinzufügen", "type": "toggle", "default": true },
        {
            "key": "signature",
            "label": "Unterschrift",
            "type": "text",
            "default": "Freund",
            "section": "Brief",
            "hint": "Name am Ende des Briefes.",
            "showWhen": { "key": "signed", "equals": true }
        },
        {
            "key": "size",
            "label": "Textgröße",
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

### Feldtypen

| `type` | Was dem Autor angezeigt wird |
| --- | --- |
| `text` | Einzeiliges Textfeld. |
| `paragraph` | Mehrzeiliges Textfeld. |
| `color` | Eine Farbpalette zur Farbauswahl. Die Werte sind sechsstellige Hexadezimalzeichenfolgen, zum Beispiel `#3366cc`. Wenn Sie `options` angeben, zeigt die Palette diese als vorgeschlagene Farben an. |
| `number` | Zahlenfeld. |
| `toggle` | Ein Ein-/Aus-Schalter. |
| `choice` | Ein Dropdown-Menü. Geben Sie die Auswahlmöglichkeiten über `options` an, zum Beispiel `["First", "Second"]`. |
| `list` | Eine Liste von Elementen, die der Autor hinzufügen, verschieben und löschen kann. Weitere Informationen finden Sie im Abschnitt „Listen“ weiter unten. |

### Schlüssel und Standardwerte

- Jedes Feld muss einen eigenen, eindeutigen `key` haben.
- Ändern Sie den Schlüssel nicht mehr, sobald Autoren begonnen haben, Ihren Block zu verwenden. Gespeicherte Werte sind an diesen Schlüssel gebunden.
- fanf.ink verwendet den Wert `default` nur dann, wenn für den Autor noch kein Wert gespeichert wurde.
- Eine leere Zeichenfolge, `0` und `false` gelten als gespeicherte Werte. Sie ersetzen den Standardwert.
- Wenn Sie den Wert von `default` ändern, werden bereits gespeicherte Werte der Autoren nicht verändert.

### Abschnitte und zusätzliche Felder

- Die Eigenschaft `section` gruppiert Felder unter einer gemeinsamen Überschrift. Die Abschnitte werden in der Reihenfolge angezeigt, in der sie zum ersten Mal vorkommen. Auch die Reihenfolge der Felder innerhalb eines Abschnitts bleibt erhalten.
- Die Eigenschaft `"advanced": true` verschiebt ein Feld in einen separaten erweiterten Bereich des Formulars. Dieser ist standardmäßig eingeklappt.

### Bedingte Anzeige von Feldern

Mit der Eigenschaft `showWhen` können Sie festlegen, dass ein Feld nur angezeigt wird, wenn ein anderes Feld einen bestimmten Wert hat.

Im obigen Beispiel wird das Feld **Unterschrift** nur angezeigt, wenn der Schalter **Unterschrift hinzufügen** aktiviert ist.

- fanf.ink vergleicht die Werte exakt. Wenn für den Autor kein Wert gespeichert wurde, wird der Standardwert verwendet.
- Wenn der angegebene Schlüssel nicht existiert, blendet fanf.ink das Feld aus.
- Ein ausgeblendetes Feld behält seinen Wert. fanf.ink speichert und exportiert ihn weiterhin. Deshalb muss auch Ihr Code den Zustand des anderen Feldes überprüfen. Geben Sie die Unterschrift beispielsweise nur dann aus, wenn `settings.signed` den Wert `true` hat.
- Das Formular führt keinen Code aus. `showWhen` dient ausschließlich dem Vergleich von Werten.

### Zahlenfelder

- `min` und `max` begrenzen die Zahl, die im Formular eingegeben werden kann, sowie den ausgegebenen Wert.
- Wenn `min` größer als `max` ist, ignoriert fanf.ink beide Einschränkungen. Ist einer der Werte keine gültige Zahl, wird nur diese Einschränkung ignoriert.
- `step` legt fest, um welchen Wert sich die Zahl beim Betätigen der Pfeiltasten im Zahlenfeld ändert. fanf.ink rundet gespeicherte Werte nicht.
- Wenn diese Eigenschaften für ein Feld nicht angegeben sind, funktioniert es wie gewohnt.

### Wo werden die Einstellungen gespeichert?

Die Felder und ihre Werte sind Bestandteil der Node-Daten. Daher werden sie zusammen mit dem Werk gespeichert und sind auch in Downloads, Gruppenexporten, im Bereich **My groups**, in Dokumentkopien und im Rückgängigmachungsverlauf enthalten.

Geben Sie in der Gruppendatei den Index des Settings-Nodes im Array `inputs` an. Zum Beispiel:

```json
"inputs": [{ "module": 0, "label": "Details" }]
```

## Listen

Ein Feld vom Typ `list` enthält eine Sammlung von Elementen. Der Autor kann diese Elemente hinzufügen, verschieben und löschen. Jedes Element besitzt eigene `fields`. Diese können von beliebigem Typ sein, auch von Typ `list`.

```json
{
    "key": "people",
    "label": "Teilnehmer",
    "type": "list",
    "itemLabel": "Teilnehmer",
    "minItems": 1,
    "maxItems": 8,
    "fields": [
        { "key": "name", "label": "Name", "default": "Jemand" },
        { "key": "color", "label": "Farbe der Nachricht", "type": "color", "default": "#3366cc" }
    ],
    "default": [{ "name": "Ann", "color": "#aa3355" }]
}
```

In diesem Beispiel hat `settings.people` folgenden Wert:

```js
[{ name: "Ann", color: "#aa3355" }]
```

- `itemLabel` legt die Bezeichnung auf der Schaltfläche zum Hinzufügen eines Elements fest, zum Beispiel „+ Teilnehmer hinzufügen“.
- `minItems` und `maxItems` legen die minimale und maximale Anzahl der Elemente fest. Im Formular bleiben immer mindestens `minItems` Elemente erhalten. Wenn `minItems` größer als `maxItems` ist, ignoriert fanf.ink beide Einschränkungen.
- `default` legt die anfängliche Sammlung von Elementen fest.
- Jedes Element enthält immer alle angegebenen Felder. Fehlt ein Wert, verwendet fanf.ink den Standardwert `default` des entsprechenden Feldes. Dadurch fehlen in Ihren Daten keine Felder.
- `showWhen` innerhalb eines Elements vergleicht die Werte der Felder desselben Elements.
- Wenn Sie den Schlüssel eines Elementfeldes im Abschnitt **Options** ändern, bleiben zuvor gespeicherte Werte an den alten Schlüssel gebunden. Sie werden nicht auf den neuen Schlüssel übertragen.

## Felder mithilfe von Code schreiben

Sie können Felder auch programmatisch erstellen. Das ist besonders praktisch, wenn Sie viele ähnliche Felder benötigen.

Öffnen Sie **Write the fields as code** und schreiben Sie TypeScript oder JavaScript. Der Default-Export muss entweder ein Array von Feldern oder eine Funktion enthalten, die dieses Array zurückgibt:

```ts
const moods = ['calm', 'tense', 'happy'];

export default [
    { key: 'title', label: 'Titel' },
    ...moods.map((m) => ({
        key: `${m}Color`,
        label: `${m} color`,
        type: 'color'
    })),
];
```

Klicken Sie auf **Apply**. fanf.ink führt den Code in einer isolierten Skriptumgebung aus (siehe nächster Abschnitt), überprüft das Ergebnis und ersetzt die bisherigen Felder durch die neuen. Die von Autoren gespeicherten Werte bleiben dabei unverändert.

fanf.ink speichert den Code unter `fieldsCode` neben `fields`. Das Formular liest ausschließlich `fields`. Wenn Sie also die Arbeit eines anderen Autors öffnen, wird der Code nicht erneut ausgeführt.

## CSS, HTML oder Svelte aus Einstellungen erzeugen: der Script-Node

Ein **Script**-Node führt TypeScript oder JavaScript aus und übergibt das Ergebnis an andere Nodes.

Um ihn hinzuzufügen, wechseln Sie in den Node-Ansichtsmodus, klicken Sie auf **add node** und suchen Sie ihn in der Kategorie **Advanced**.

Der Default-Export ist das Ergebnis der Skriptausführung. Dabei kann es sich um eine Zeichenfolge oder eine Funktion handeln, die eine Zeichenfolge zurückgibt. Die Funktion kann auch asynchron sein (`async`).

Verwenden Sie die Option **Output as**, um festzulegen, was das Skript zurückgibt: CSS, HTML, ein JavaScript-Modul, eine Svelte-Komponente, einfachen Text oder einen anderen MIME-Typ.

Andere Nodes verarbeiten das Ergebnis entsprechend dem angegebenen Typ. Beispielsweise kann ein CSS-Ergebnis das Aussehen eines Kapitels gestalten, während HTML als dessen Inhalt verwendet werden kann.

```ts
import settings from './settings';

type Person = { name: string; color: string };

export default function (): string {
    return settings.people
        .map((p: Person, i: number) => `.chat .p${i} { color: ${p.color}; }`)
        .join('\n');
}
```

- Übergeben Sie Nodes als **benannte Eingänge** an das Skript. Importieren Sie jeden davon über `./<name>`. Das Skript kann nur die Eingänge importieren, die ihm tatsächlich übergeben wurden.
- Die als Default exportierte Funktion erhält die Eingänge ebenfalls über ihre Namen: `export default ({ settings }) => …`.
- JavaScript- oder TypeScript-Eingänge werden als Module übergeben. Texteingänge (CSS, HTML oder einfacher Text) werden als Zeichenfolgen übergeben – so, als wären sie ein Default-Export.
- Unter dem Editor zeigt der Abschnitt **Inputs and how to use them** die erforderlichen Imports und die TypeScript-Typen der Werte an. fanf.ink erstellt diese Typen anhand der Settings-Felder.
- Wenn unter **Output as** die Option **JavaScript module** ausgewählt ist, kann das Skript Daten statt Text zurückgeben. fanf.ink übergibt diese an andere Nodes in Form von `export default <data>`. Ein Svelte-Node oder ein anderes Skript kann diese Daten anschließend importieren.
- fanf.ink entfernt TypeScript-Typannotationen, überprüft sie aber nicht. Im Browser gibt es keinen TypeScript-Typprüfer.

Skripte werden in einer isolierten Umgebung ausgeführt. Diese ist vollständig abgeschottet: Sie besteht aus ein verborgener iframe mit eigenem Origin und einem darin ausgeführten Worker. Das Skript kann nicht auf fanf.ink, die umgebende Seite oder Ihre Bibliothek zugreifen. fanf.ink beendet die Ausführung eines Skripts nach 5 Sekunden.

TypeScript kann außerdem an zwei weiteren Stellen verwendet werden:

- In einem Text-Node im Modus **TypeScript**. fanf.ink übergibt dessen Inhalt als JavaScript an andere Nodes.
- In Svelte-Komponenten mithilfe von `<script lang="ts">`. Dies funktioniert mit allen Svelte-Versionen.

## Datentypen von Eingängen

Daten in fanf.ink besitzen einen MIME-Typ. Ein Eingang, der Text empfängt, erhält auch den MIME-Typ dieses Textes.

- Ein **File Data**-Node im Textmodus behandelt eine `.css`-Datei als CSS. Dadurch kann sie zur Gestaltung von Kapiteln verwendet werden.
- Ebenso behandelt dieser Node `.html`-Dateien als HTML und `.js`-Dateien als JavaScript.
- Ein Skript gibt Daten mit dem unter **Output as** angegebenen Typ zurück.

## Schreibhilfe für Autoren

Ein Texteingang kann eine Schreibhilfe für den Autor enthalten. Sie erklärt, wie der Text richtig eingegeben werden soll. Zum Beispiel: „Eine Nachricht pro Zeile“.

Die Schreibhilfe wird neben dem Editor unter der Überschrift **Writing help** angezeigt. Sie wird niemals Bestandteil der Ausgabedaten.

Um sie hinzuzufügen, klicken Sie unter dem Texteingang auf **Add writing help for writers**. Geben Sie anschließend eine kurze Beschreibung und einige Zeilen mit Beispielen ein.

Sie können das Objekt `help` auch direkt zu den Node-Daten hinzufügen:

```json
{
    "language": "text",
    "contents": "",
    "help": {
        "summary": "Schreiben Sie eine Nachricht pro Zeile.",
        "examples": [
            {
                "syntax": "Alex [09:41]: Hello",
                "description": "Name des Teilnehmers, optionale Uhrzeit und Nachricht."
            }
        ]
    }
}
```