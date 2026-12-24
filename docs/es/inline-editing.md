# **Editar bloques directamente en el capítulo**

## **¿Qué es?**

En el modo simple, fanf.ink muestra cada bloque del capítulo como una vista previa interactiva. Un bloque es un grupo de nodos que crea un elemento, como una carta o un registro de conversación.

Normalmente, el autor modifica un bloque mediante el botón **Editar (Edit)**. Al pulsarlo, se abre un formulario. Esto funciona, pero el autor no puede ver el resultado de los cambios directamente mientras escribe.

Puedes hacerlo más cómodo: permitir que el autor haga clic directamente en la vista previa y edite el texto en el propio lugar. Es parecido a un formulario de papel: el autor rellena los campos directamente en el documento, en lugar de hacerlo en una hoja aparte.

Para ello, debes añadir atributos `data-edit…` al HTML que genera tu bloque. Estos atributos indican a fanf.ink de dónde procede cada parte de la vista previa.

Hay varios aspectos importantes que debes tener en cuenta sobre estos atributos:

- Solo funcionan en el editor de fanf.ink.
- Al exportar para AO3, fanf.ink los elimina. No llegan a AO3 ni generan ninguna carga adicional.
- Si un atributo está mal especificado, fanf.ink lo ignora. En ese caso, la parte correspondiente de la vista previa no se podrá editar haciendo clic sobre ella.

## **Cuatro tipos de atributos**

Existen cuatro tipos de atributos. El primero es el más sencillo y el último ofrece más posibilidades.

| Atributo                 | Qué muestra el elemento                                                   | Qué ocurre al hacer clic                                              |
| ------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `data-edit`              | El propio texto del elemento en un bloque creado a partir de HTML normal. | El autor modifica ese texto directamente en el lugar.                 |
| `data-edit-field="key"`  | Un valor procedente del nodo Settings de este bloque.                     | El autor modifica la opción correspondiente directamente en el lugar. |
| `data-edit-input="name"` | El texto completo de una entrada del bloque.                              | El autor edita todo el texto de esa entrada.                          |
| `data-edit-line="n"`     | La línea `n` de una entrada de texto que utiliza tu plantilla.            | El autor edita esa línea mediante la barra de herramientas.           |

## `data-edit`**: bloques compuestos por HTML normal**

Utiliza este atributo para un bloque cuyo resultado sea un elemento de texto HTML normal, sin Svelte ni scripts.

Añade `data-edit` a las partes que el autor podrá modificar:

```html
<p><strong data-edit="text">Alex</strong> <span data-edit="rich">¿Estás ahí?</span></p>
```

- `data-edit="text"` permite editar únicamente texto sin formato.
- `data-edit="rich"` también conserva la negrita, la cursiva, los enlaces y los atributos `style`.

fanf.ink escribe los cambios directamente en el HTML del bloque.

## `data-edit-field`**: valores de la configuración**

Utiliza esta opción si el bloque tiene un nodo Settings (consulta [Configuración de bloques](group-settings.md)).

Indica la clave del campo en el elemento que muestra el valor correspondiente:

```svelte
<h3 data-edit-field="Title">{settings.Title}</h3>
<span data-edit-field="Number" data-edit-prefix="N.º ">N.º {settings.Number}</span>
```

- Este método funciona con campos de texto, campos de varias líneas, campos numéricos y campos de selección.
- `data-edit-prefix` establece el texto que la plantilla muestra antes del valor. Este texto no forma parte del propio valor. En el ejemplo, el autor modifica únicamente el número, no la etiqueta «N.º ».

## `data-edit-input`**: toda la entrada de texto**

Indica el nombre de la entrada de texto en el elemento que la muestra. Utiliza el mismo nombre con el que esa entrada se transmite a tu plantilla.

Cuando el autor hace clic en el elemento, fanf.ink abre el texto original de la entrada directamente en ese lugar:

```svelte
<div data-edit-input="draft">{@html renderBody(draft)}</div>
```

Este método funciona con todas las plantillas. Sin embargo, el autor edita el texto original, por ejemplo `mylo:: hello`, y no el resultado de su procesamiento que aparece en la vista previa.

Si tu plantilla crea elementos independientes a partir de cada línea de la entrada, utiliza la edición de líneas individuales, que se explica en la siguiente sección.

## `data-edit-line`**: edición línea por línea**

Muchas plantillas leen una entrada de texto línea por línea. Por ejemplo, un registro de conversación con líneas del tipo `name:: message`, un guion teatral o una lista.

La plantilla puede indicar a fanf.ink qué línea del texto original ha generado cada elemento del resultado. Así, el autor podrá modificar el contenido directamente en la vista previa:

- Hacer clic en un mensaje y cambiar su texto.
- Elegir otro participante en una lista desplegable.
- Pulsar Enter para empezar una nueva línea.

### **Identificar las líneas**

Añade los siguientes atributos al elemento que muestra la línea:

- `data-edit-line="n"`: número de línea en la entrada original. La primera línea tiene el número `0`.
- `data-edit-input="name"`: nombre de la entrada de texto. Puedes especificarlo directamente en la línea o en el elemento que la contiene. Si el bloque solo tiene una entrada de texto, este atributo es opcional.

### **Identificar las partes de una línea**

Una línea puede constar de varias partes, como el nombre del participante y su mensaje. Añade `data-edit-part="name"` a cada una de ellas.

Después, utiliza `data-edit-format` para indicar a fanf.ink cómo volver a unir esas partes y reconstruir la línea:

```svelte
<script>
    const FORMAT = '{speaker}:: {text}';
</script>

{#each lines as line}
    <p data-edit-input="conversation" data-edit-line={line.index} data-edit-format={FORMAT}>
        <b data-edit-part="speaker" data-edit-value={line.speaker} data-edit-options={speakers}>
            {line.speakerName}
        </b>
        <span data-edit-part="text" data-edit-placeholder="Di algo">{line.text}</span>
    </p>
{/each}
```

Cuando el autor modifica una parte individual, fanf.ink inserta los valores de todas las partes en el formato especificado. Después, sustituye la línea correspondiente de la entrada original por el resultado.

Por ejemplo, la línea original es `mylo:: what the helly`. El autor cambia el mensaje por `hi`. fanf.ink guarda `mylo:: hi`.

### **Todos los atributos para la edición línea por línea**

| Atributo                | Dónde añadirlo                                | Función                                                                                                                                                                                                                                              |
| ----------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-edit-line`        | En la línea.                                  | Número de línea en la entrada original. La primera línea tiene el número `0`.                                                                                                                                                                        |
| `data-edit-input`       | En la línea o en el elemento que la contiene. | Nombre de la entrada a la que pertenece la línea.                                                                                                                                                                                                    |
| `data-edit-format`      | En la línea.                                  | Regla para reconstruir la línea a partir de sus partes. `{name}` representa el valor de una parte. `{{` y `}}` representan llaves literales. Si no se especifica un formato, fanf.ink simplemente concatena los valores de las partes en orden.      |
| `data-edit-part`        | En cada parte individual de la línea.         | Nombre de la parte. Este mismo nombre se utiliza en el formato. Si la línea no tiene partes independientes, se considera una sola parte llamada `text`.                                                                                              |
| `data-edit-value`       | En cada parte individual de la línea.         | Valor de la parte en la entrada original, si es diferente del que muestra la plantilla. Por ejemplo, el texto original contiene `mylo`, pero la plantilla muestra `MYLO`. Si no se especifica este atributo, se utiliza el propio texto de la parte. |
| `data-edit-options`     | En cada parte individual de la línea.         | Convierte la parte en un campo de selección. El autor elige un valor en una lista desplegable. Especifica un array JSON de valores u objetos del tipo `{ "value": …, "label": … }`. También puedes enumerar los valores separados por `\|`.         |
| `data-edit-label`       | En cada parte individual de la línea.         | Nombre de la lista desplegable. Si no se especifica, fanf.ink utiliza el nombre de la parte con la primera letra en mayúscula.                                                                                                                       |
| `data-edit-placeholder` | En cada parte individual de la línea.         | Texto que fanf.ink muestra cuando la parte está vacía.                                                                                                                                                                                               |
| `data-edit-mode`        | En cada parte individual de la línea.         | El valor `rich` permite editar la parte como texto enriquecido (consulta más abajo). Sin este atributo, se utiliza texto sin formato.                                                                                                                |

### **Qué puede hacer el autor con una línea**

- **Hacer clic en una parte de texto** para modificarla. fanf.ink guarda los cambios a medida que se escribe.
- **Pulsar Enter** para dividir la línea en dos en la posición del cursor. El texto que queda después del cursor pasa a una nueva línea debajo. La nueva línea conserva las mismas opciones de selección, por ejemplo, el mismo participante. Cuando se actualice la vista previa, el autor podrá editar la nueva línea.
- **Pulsar Backspace** en una línea vacía para eliminarla.
- **Pulsar Escape** para cancelar toda la edición. **Tab** mueve el foco a la siguiente parte editable.
- **Utilizar la barra de herramientas de la línea.** Aparece encima de la línea sobre la que se encuentra el puntero, así como encima de la línea que el autor está editando. Contiene una lista desplegable para cada campo de selección y botones para añadir una línea debajo, mover la línea hacia arriba o hacia abajo y eliminarla.

Las listas desplegables también funcionan cuando la plantilla oculta la parte correspondiente de la línea. Por ejemplo, una plantilla puede ocultar el nombre del participante y dejarlo disponible únicamente para los lectores de pantalla.

### **Cuenta las líneas de la misma manera que fanf.ink**

fanf.ink modifica la línea indicada mediante `data-edit-line`. Por eso, debes contar las líneas de la misma manera que lo hace eo3.

- **Entradas HTML** (texto enriquecido y nodos de texto en modo HTML): cada elemento de nivel superior se considera una línea independiente. Normalmente, hay un elemento `<p>` por cada párrafo.

  En tu plantilla puedes hacer lo siguiente:
  ```js
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = Array.from(doc.body.children).map((el) => el.textContent);
  ```

  `doc.querySelectorAll('p')` devolverá las mismas líneas si la entrada contiene únicamente párrafos. Sin embargo, el resultado será incorrecto si hay una lista o un párrafo dentro de otro elemento.
- **Otras entradas** (texto sin formato): cada línea delimitada por caracteres `\n` se considera una línea independiente. Puedes obtenerlas mediante `text.split('\n')`.

  Cuenta también las líneas vacías, aunque no las muestres en la vista previa.

### **Texto enriquecido:&#x20;**`data-edit-mode="rich"`

De forma predeterminada, una parte de una línea se considera texto sin formato. Cuando el autor la modifica, fanf.ink vuelve a guardar la línea como texto sin formato. En ese proceso se pierde el formato de negrita y cursiva.

Tu plantilla puede mostrar el HTML de una línea junto con su formato. Para permitir este tipo de edición, añade `data-edit-mode="rich"` a la parte correspondiente:

```svelte
<span data-edit-part="text" data-edit-mode="rich">{@html line.html}</span>
```

Cuando el autor hace clic en esa parte, fanf.ink abre un editor de texto enriquecido integrado directamente en ese lugar. El editor tiene el mismo aspecto que la parte editable. Al seleccionar texto, aparece la misma barra de herramientas que se utiliza para el texto del capítulo: ✦ Estilos, negrita y cursiva, enlaces, ruby, colores y otras herramientas.

- Enter divide la línea en la posición del cursor. El formato se desplaza junto con el texto a la nueva línea.
- Shift+Enter añade un salto de línea dentro de la misma línea.
- Al hacer clic fuera de la parte editable, se termina la edición. Hacer clic en la barra de herramientas o en sus ventanas emergentes no la finaliza.

Si una línea contiene al menos una parte con texto enriquecido, fanf.ink vuelve a guardar toda la línea como HTML:

- La parte con formato se guarda como HTML.
- Las demás partes y el texto normal del formato se guardan como texto. fanf.ink los procesa de forma segura para que puedan insertarse en HTML.
- fanf.ink procesa el HTML siguiendo las reglas de AO3, pero conserva los atributos `style`. Al exportar, fanf.ink traslada los estilos a Work Skin.
- Los párrafos dentro de una parte se convierten en saltos de línea, ya que la propia parte se encuentra dentro de una sola línea.
- El editor genera HTML siguiendo sus propias reglas. Por ejemplo, puede convertir `color: red` en `color: red;`. Lo mismo ocurre al editar el texto del capítulo.

El HTML que muestra tu plantilla debe contener exclusivamente el HTML de esa línea, sin fragmentos que se muestren en otras partes.

Por ejemplo, para una línea con el formato `name:: text`, debes eliminar `name::` del principio del HTML del párrafo:

```js
const html = paragraph.innerHTML.replace(/^.*?::/s, '').trim();
```

### **Aspectos importantes que debes recordar**

- **En Svelte, debes escribir el formato como una expresión.** En una construcción como `data-edit-format="{speaker}: {text}"`, Svelte interpretará `{speaker}` como código. Utiliza una constante de cadena, como en el ejemplo anterior. Otra opción es escribir `data-edit-format={'{speaker}:: {text}'}`.
- **El formato debe permitir reconstruir la línea original.** Si la plantilla elimina espacios o convierte las letras a minúsculas, fanf.ink guarda el valor especificado en `data-edit-value`. Esto funciona correctamente si la plantilla procesa ese valor de la misma manera.
- **Cada línea debe tener su propio número.** A veces una línea no contiene el nombre del participante y la plantilla lo añade al mensaje del participante de la línea anterior. Incluso en ese caso, debe tener su propio `data-edit-line`. Especifica en `data-edit-value` el participante de la línea anterior. Así, fanf.ink guardará la nueva línea incluyendo el nombre del participante. El aspecto del resultado seguirá siendo el mismo.
- **También se pueden utilizar participantes que no estén en la lista.** La lista desplegable mostrará su valor actual con la etiqueta «no está en la lista» (not in the list). Después, el autor podrá elegir un participante de la lista.