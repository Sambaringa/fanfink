# **Estilos y paquetes de estilos**

## **¿Qué es?**

Un estilo es un formato que el autor puede aplicar a su texto. Por ejemplo, un estilo puede convertir el texto en una tarjeta de notas, un susurro o un mensaje de texto.

El autor selecciona el texto, pulsa **✦ «Estilos»** y elige la opción que necesita. fanf.ink añade el HTML y el CSS necesarios para crear ese formato.

Un paquete de estilos es un archivo que contiene uno o varios estilos. Puedes crear tu propio paquete y compartirlo con otros autores. Ellos podrán importarlo y utilizar tus estilos.

Todos los estilos incluidos en fanf.ink utilizan el mismo formato que los estilos personalizados. Los estilos integrados no tienen ninguna funcionalidad especial. Todo lo que puede hacer un estilo integrado también puedes implementarlo por tu cuenta.

## **Cómo crear un estilo**

Hay dos formas de crear un estilo.

**Crear un estilo en eo3:**

1. En el editor de texto enriquecido, pulsa **✦ «Estilos»**.
2. Pulsa **+ «Crear / Exportar»**.
3. Abre la pestaña **«Crear y exportar»**.
4. Rellena los campos necesarios del estilo. El resultado aparecerá inmediatamente en la vista previa.
5. Consulta las comprobaciones de AO3: muestran qué elementos eliminará AO3 al publicar.

**Crear un estilo a partir de uno integrado:**

1. Pulsa **✦ «Estilos»** y después **+ «Crear / Exportar»**.
2. Abre la pestaña **«Biblioteca y exportación»**.
3. Busca la sección **«Estilos integrados»**.
4. Selecciona un estilo y pulsa **«Copiar y editar»**. Obtendrás una copia que podrás modificar.

También puedes escribir manualmente un archivo `.eo3styles.json`. Su formato se describe en la siguiente sección.

Para compartir tus estilos, utiliza la pestaña **«Biblioteca y exportación»**. Otros autores podrán añadir tu paquete desde la pestaña **«Importar paquete»**.

## **Archivo de paquete de estilos**

El archivo de un paquete utiliza el formato JSON. El siguiente ejemplo muestra un paquete que contiene un único estilo:

```json
{
    "eo3": "styles",
    "version": 1,
    "title": "Estilos acogedores",
    "author": "Tú",
    "styles": [
        {
            "label": "Pergamino",
            "description": "Una cálida tarjeta de notas",
            "kind": "block",
            "className": "cozy-parchment",
            "css": ".cozy-parchment { background-color: #fbf7ee; padding: 1em; }"
        }
    ]
}
```

Cada estilo puede contener las siguientes propiedades:

| Propiedad                   | Función                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `label`, `description`      | Nombre y breve descripción que aparecen en el menú **✦ «Estilos»**.                                                                     |
| `kind`                      | `inline` envuelve el texto en un elemento `<span>`. `block` envuelve los párrafos en un `<div>`. `template` inserta una plantilla HTML. |
| `className`                 | Clase principal del estilo. No debe comenzar por `eo3-` ni `fx-`: estos nombres están reservados para fanf.ink.                         |
| `css`                       | CSS para Work Skin. No añadas `#workskin`: fanf.ink lo añadirá al exportar.                                                             |
| `templateHtml`              | Para `template`, es el HTML que se debe insertar. Para `inline`, es el HTML de la plantilla integrada (consulta más abajo).             |
| `fields`                    | Preguntas que el autor debe responder al aplicar el estilo.                                                                             |
| `previewSample`             | Texto de ejemplo para una vista previa pequeña. En las plantillas, este texto se utiliza como fragmento seleccionado.                   |
| `previewHtml`, `previewCss` | HTML y CSS utilizados exclusivamente para la vista previa. Son opcionales.                                                              |
| `extraClasses`              | Clases adicionales utilizadas en tu CSS. Si no las especificas, fanf.ink las detectará automáticamente.                                 |

## **Sintaxis de las plantillas**

Una plantilla es HTML que contiene etiquetas especiales. fanf.ink sustituye cada una de ellas por el valor correspondiente. Las etiquetas pueden colocarse en cualquier lugar, incluso dentro de atributos. Por ejemplo: `class="{{alt:in|out}}"`.

Antes de insertar los valores en el HTML, fanf.ink los procesa para garantizar que sean seguros. Después, el resultado se procesa según las reglas de AO3. Por eso, la vista previa solo muestra aquello que se conservará después del procesamiento de AO3.

| Etiqueta                                      | En qué la convierte fanf.ink                                                                                                        |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `{{selection}}`                               | El texto seleccionado. Si contiene varias líneas, fanf.ink las une mediante `<br>`.                                                 |
| `{{selection\|Texto inicial}}`               | El texto seleccionado. Si no hay nada seleccionado, se utiliza el texto inicial.                                                    |
| `<p class="x">{{selection}}</p>`              | Un párrafo independiente por cada línea seleccionada.                                                                               |
| `{{key}}`, `{{key\|Valor predeterminado}}`   | El valor del campo correspondiente.                                                                                                 |
| `{{#if key}}…{{else}}…{{/if}}`                | La primera parte si el campo de texto no está vacío o el interruptor está activado. En caso contrario, se muestra la segunda parte. |
| `{{#if !key}}…{{/if}}`                        | La condición opuesta a `{{#if key}}`.                                                                                               |
| `{{#lines\|Línea uno⏎Línea dos}}…{{/lines}}` | El contenido entre las etiquetas se repite por cada línea seleccionada o por cada línea del texto inicial.                          |

Entre `{{#lines}}` y `{{/lines}}` puedes utilizar las siguientes etiquetas:

| Etiqueta                        | En qué la convierte fanf.ink                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{{line}}`                      | La línea completa.                                                                                                                                                                               |
| `{{text}}`, `{{speaker}}`       | En una línea con el formato `Nombre: mensaje`, el texto del mensaje y el nombre de su autor, respectivamente.                                                                                    |
| `{{index}}`                     | Número de línea: 1, 2, 3, etc.                                                                                                                                                                   |
| `{{alt:a\|b\|…}}`             | La siguiente opción de la lista, en orden. Si cada línea contiene el nombre de uno de dos o más participantes, las opciones se alternan entre ellos. De lo contrario, se alternan en cada línea. |
| `{{#if speaker}}`               | Es verdadero si la línea contiene el nombre de un participante.                                                                                                                                  |
| `{{#if many-speakers}}`         | Es verdadero si todas las líneas contienen el nombre de un participante y hay al menos tres participantes distintos.                                                                             |
| `{{#if first}}`, `{{#if last}}` | Es verdadero para la primera o la última línea, respectivamente.                                                                                                                                 |

Si hay algún error en la plantilla, fanf.ink te lo indicará. Por ejemplo, puede mostrar el nombre de un campo inexistente o una construcción `{{#if}}` a la que le falta la etiqueta de cierre `{{/if}}`. Estos mensajes aparecen junto a las comprobaciones de AO3.

## **Campos**

Un campo es una pregunta que el autor responde al aplicar tu estilo. Por ejemplo:

```json
"fields": [
    { "key": "summary", "label": "Resumen breve (siempre visible)", "default": "Spoiler" },
    { "key": "loud", "label": "Dar énfasis al texto", "type": "toggle", "default": false },
    { "key": "who", "label": "Participante", "placeholder": "por ejemplo, Alex", "required": true }
]
```

Si un estilo tiene campos, fanf.ink muestra un pequeño formulario antes de aplicarlo.

- Un campo de texto puede tener un valor `default`, una indicación `placeholder` y el parámetro `required`.
- Un interruptor (`"type": "toggle"`) puede estar activado o desactivado. Puedes utilizarlo con `{{#if}}`.
- En `key` se permiten letras latinas, números, guiones `-` y guiones bajos `_`.
- No utilices las claves `line`, `text`, `speaker` ni `index`: están reservadas para la construcción `{{#lines}}`.
- Un campo con la clave `selection` no crea una pregunta independiente. En una plantilla integrada, establece la etiqueta y la indicación del texto seleccionado.

## **Plantillas integradas**

Una plantilla integrada es un estilo de tipo `inline` que tiene definida la propiedad `templateHtml`. fanf.ink la inserta como un único elemento. El autor puede volver a seleccionar ese elemento para modificar sus campos. También puede eliminarlo y conservar el texto.

El HTML de una plantilla integrada debe comenzar con un elemento `<span>` que tenga asignado el valor `className` de ese estilo. Cuando el autor vuelve a abrir su obra, fanf.ink utiliza esta clase para localizar la plantilla.

El estilo integrado **Translate on hover** («Traducir al pasar el cursor») es un ejemplo de este tipo de plantilla:

```json
{
    "label": "Traducir al pasar el cursor",
    "kind": "inline",
    "className": "fx-translate",
    "templateHtml": "<span class=\"fx-translate\">{{selection}}<span class=\"fx-translate-tip\">{{#if parens}}<span class=\"fx-translate-paren\"> (</span>{{/if}}{{translation}}{{#if parens}}<span class=\"fx-translate-paren\">)</span>{{/if}}</span></span>",
    "fields": [
        { "key": "selection", "label": "Texto original", "required": true },
        { "key": "translation", "label": "Traducción (se muestra al pasar el cursor)", "required": true },
        {
            "key": "parens",
            "label": "Mostrar la alternativa (traducción) cuando los estilos estén desactivados",
            "type": "toggle",
            "default": true
        }
    ]
}
```

## **Cómo crea fanf.ink los estilos integrados**

| Estilo integrado                            | Cómo está implementado                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Texto tachado, versalitas, susurro y otros  | Estilos de tipo `inline`: una clase CSS y las reglas CSS correspondientes.                          |
| Recuadro destacado, carta, terminal y otros | Estilos de tipo `block`: una clase CSS y las reglas CSS correspondientes.                           |
| Traducir al pasar el cursor                 | Una plantilla integrada con dos campos de texto y un interruptor (consulta más arriba).             |
| Mensajes de texto                           | Una plantilla que utiliza `{{#lines}}`, `{{alt:fx-msg-in\|fx-msg-out}}` y `{{#if many-speakers}}`. |
| Spoiler desplegable                         | Una plantilla basada en `<details>` con un campo `summary`.                                         |

## **Crea estilos accesibles para todos los lectores**

- Asigna a cada campo una etiqueta `label` clara. Los lectores de pantalla la leen en voz alta al usuario.
- Ten en cuenta que los lectores pueden desactivar los estilos personalizados en AO3. Asegúrate de que el texto siga siendo comprensible sin ellos. Por ejemplo, el estilo «Traducir al pasar el cursor» conserva la alternativa «(traducción)» en el propio texto. El estilo de spoiler utiliza `<details>`, que también funciona sin CSS.
- Mantén un buen contraste entre el color del texto y el fondo. Comprueba el aspecto tanto con el tema claro como con el tema oscuro del sitio.