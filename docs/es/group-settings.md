# **Configuración de bloques**

## **¿Qué es?**

Un bloque es un grupo de nodos que crea un elemento de un capítulo, como una carta o un registro de conversación. La configuración es un formulario asociado al bloque. El autor modifica los valores del formulario y el contenido del bloque se actualiza en consecuencia.

Imagina que el bloque es un mecanismo y la configuración son sus controles. El autor ajusta los controles sin tener que abrir el propio mecanismo.

El formulario se crea mediante un nodo **Configuración (Settings)**. Añades este nodo al bloque e indicas qué preguntas debe plantear.

## **Cómo añadir configuración a un bloque**

1. Añade un nodo **Configuración (Settings)** al grupo.
2. Pasa el nodo Settings a un nodo Svelte como entrada con nombre. Utiliza el nombre `settings`.
3. Importa la configuración en el código Svelte:
   ```
   import settings from './settings';
   // settings.signature, settings.size, etc.
   ```
4. Cambia a la vista de nodos. Abre la sección **Campos (Fields)** del nodo Settings.
5. Añade un campo por cada pregunta. Para modificar un campo, abre sus **Opciones (Options for)**.
6. Cambia a la vista simple. Abre **Personalizar (Customize)** y activa **mostrar al principio (show up front)** en el nodo Settings.

Ahora el autor podrá ver el formulario. Los demás nodos permanecerán en la sección Personalizar y no interferirán con el trabajo.

## **Datos de configuración**

También puedes especificar manualmente los datos del nodo Settings. Se representan mediante JSON:

```
{
    "fields": [
        { "key": "signed", "label": "Añadir firma", "type": "toggle", "default": true },
        {
            "key": "signature",
            "label": "Firma",
            "type": "text",
            "default": "Amigo",
            "section": "Carta",
            "hint": "Nombre al final de la carta.",
            "showWhen": { "key": "signed", "equals": true }
        },
        {
            "key": "size",
            "label": "Tamaño del texto",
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

### **Tipos de campos**

| `type`      | Qué recibe el autor                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text`      | Campo de texto de una sola línea.                                                                                                                                                     |
| `paragraph` | Campo de texto de varias líneas.                                                                                                                                                      |
| `color`     | Selector de color. Los valores son cadenas hexadecimales de seis dígitos, por ejemplo, `#3366cc`. Si se especifica `options`, la paleta mostrará esos valores como colores sugeridos. |
| `number`    | Campo numérico.                                                                                                                                                                       |
| `toggle`    | Interruptor para activar y desactivar una opción.                                                                                                                                     |
| `choice`    | Lista desplegable. Especifica las opciones mediante `options`, por ejemplo, `["Primero", "Segundo"]`.                                                                                 |
| `list`      | Lista de elementos que el autor puede añadir, reordenar y eliminar. Encontrarás más información en la sección «Listas».                                                               |

### **Claves y valores predeterminados**

- Cada campo debe tener su propio `key`, que debe ser único.
- No cambies la clave después de que los autores hayan empezado a utilizar tu bloque. Los valores guardados están vinculados a esa clave.
- fanf.ink utiliza el valor `default` únicamente cuando el autor todavía no tiene ningún valor guardado.
- Una cadena vacía, `0` y `false` se consideran valores guardados. Sustituyen al valor predeterminado.
- Cambiar el valor de `default` no modifica los valores que los autores ya hayan guardado.

### **Secciones y campos adicionales**

- El parámetro `section` agrupa los campos bajo un mismo encabezado. Las secciones aparecen en el orden en que se encuentran por primera vez. También se conserva el orden de los campos dentro de cada sección.
- El parámetro `"advanced": true` coloca el campo en una sección adicional independiente del formulario. Esta sección aparece contraída inicialmente.

### **Mostrar campos de forma condicional**

El parámetro `showWhen` permite mostrar un campo únicamente cuando otro campo tiene un valor determinado.

En el ejemplo anterior, el campo **Firma** solo aparece cuando el interruptor **Añadir firma** está activado.

- fanf.ink compara los valores de forma exacta. Si el autor no ha guardado ningún valor, se utiliza el valor predeterminado.
- Si la clave especificada no existe, fanf.ink oculta el campo.
- Los campos ocultos siguen conservando sus valores. fanf.ink los guarda y los exporta. Por eso, tu código también debe comprobar el estado del otro campo. Por ejemplo, muestra la firma únicamente cuando `settings.signed` tenga el valor `true`.
- El formulario no ejecuta código. `showWhen` se utiliza exclusivamente para comparar valores.

### **Campos numéricos**

- `min` y `max` limitan el número que se puede introducir en el formulario, así como el valor resultante.
- Si `min` es mayor que `max`, fanf.ink ignora ambas restricciones. Si uno de los valores no es un número válido, solo se ignora ese valor.
- `step` determina cuánto cambia el valor al pulsar las flechas del campo numérico. fanf.ink no redondea los valores guardados.
- Si el campo no tiene estos parámetros, funciona de la manera habitual.

### **Dónde se almacena la configuración**

Los campos y sus valores forman parte de los datos del nodo. Por tanto, se guardan junto con la obra y se incluyen en las descargas, las exportaciones de grupos, **Mis grupos (My groups)**, las copias de documentos y el historial de deshacer acciones.

En el archivo de grupo, especifica el índice del nodo Settings en el array `inputs`. Por ejemplo:

```
"inputs": [{ "module": 0, "label": "Details" }]
```

## **Listas**

Un campo de tipo `list` contiene un conjunto de elementos. El autor puede añadirlos, reordenarlos y eliminarlos. Cada elemento tiene sus propios `fields`, que pueden ser de cualquier tipo, incluso otra lista.

```
{
    "key": "people",
    "label": "Participantes",
    "type": "list",
    "itemLabel": "Participante",
    "minItems": 1,
    "maxItems": 8,
    "fields": [
        { "key": "name", "label": "Nombre", "default": "Alguien" },
        { "key": "color", "label": "Color del mensaje", "type": "color", "default": "#3366cc" }
    ],
    "default": [{ "name": "Ann", "color": "#aa3355" }]
}
```

En este ejemplo, `settings.people` tendrá el siguiente valor:

```
[{ name: "Ann", color: "#aa3355" }]
```

- `itemLabel` establece el nombre que aparece en el botón para añadir elementos, por ejemplo, «+ Añadir participante».
- `minItems` y `maxItems` determinan el número mínimo y máximo de elementos. El formulario siempre conserva al menos `minItems` elementos. Si `minItems` es mayor que `maxItems`, fanf.ink ignora ambas restricciones.
- `default` establece el conjunto inicial de elementos.
- Cada elemento siempre contiene todos los campos especificados. Si falta algún valor, fanf.ink utiliza el valor `default` del campo correspondiente. Así, tus datos nunca contienen campos ausentes.
- `showWhen` dentro de un elemento compara los valores de los campos de ese mismo elemento.
- Si cambias la clave de un campo de elemento en la sección **Opciones (Options)**, los valores guardados anteriormente seguirán vinculados a la clave antigua. No se transferirán a la nueva.

## **Crear campos mediante código**

Puedes crear campos mediante código. Esto resulta especialmente útil cuando necesitas muchos campos similares.

Abre **Escribir los campos como código (Write the fields as code)** y escribe TypeScript o JavaScript. La exportación predeterminada debe contener un array de campos o una función que devuelva dicho array:

```
const moods = ['calm', 'tense', 'happy'];

export default [
    { key: 'title', label: 'Título' },
    ...moods.map((m) => ({
        key: `${m}Color`,
        label: `Color de ${m}`,
        type: 'color'
    })),
];
```

Pulsa **Aplicar (Apply)**. fanf.ink ejecutará el código en un entorno aislado para scripts (consulta la siguiente sección), comprobará el resultado y sustituirá los campos actuales por los nuevos. Los valores que los autores hayan guardado no cambiarán.

fanf.ink guarda el código en `fieldsCode`, junto a `fields`. El formulario solo lee `fields`. Por eso, cuando abres una obra creada por otra persona, el código no vuelve a ejecutarse.

## **Crear CSS, HTML o Svelte a partir de la configuración: nodo Script**

El nodo **Script** ejecuta TypeScript o JavaScript y transmite el resultado a otros nodos.

Para añadirlo, abre la vista de nodos, pulsa **Añadir nodo (Add node)** y búscalo en la categoría **Avanzado (Advanced)**.

La exportación predeterminada es el resultado de la ejecución del script. Puede ser una cadena o una función que devuelva una cadena. La función también puede ser asíncrona (`async`).

Utiliza el parámetro **Generar como (Output as)** para indicar qué devuelve el script: CSS, HTML, un módulo JavaScript, un componente Svelte, texto sin formato u otro tipo MIME.

Los demás nodos procesarán el resultado de acuerdo con el tipo especificado. Por ejemplo, el resultado CSS puede aplicar estilos al capítulo, mientras que el HTML puede utilizarse como su contenido.

```
import settings from './settings';

type Person = { name: string; color: string };

export default function (): string {
    return settings.people
        .map((p: Person, i: number) => `.chat .p${i} { color: ${p.color}; }`)
        .join('\n');
}
```

- Pasa los nodos al script como **entradas con nombre**. Importa cada una mediante `./<name>`. El script solo puede importar las entradas que se le hayan proporcionado.
- La función exportada por defecto también recibe las entradas por sus nombres: `export default ({ settings }) => …`.
- Las entradas de JavaScript o TypeScript se reciben como módulos. Las entradas de texto (CSS, HTML o texto sin formato) se reciben como cadenas, igual que una exportación predeterminada.
- Debajo del editor, la sección **Entradas y cómo utilizarlas (Inputs and how to use them)** muestra las importaciones necesarias y los tipos de valores de TypeScript. fanf.ink genera estos tipos a partir de los campos de Settings.
- Si seleccionas **Módulo JavaScript (JavaScript module)** en **Generar como (Output as)**, el script puede devolver datos en lugar de texto. fanf.ink los transmitirá a otros nodos mediante `export default <data>`. Un nodo Svelte u otro script podrá importar esos datos.
- fanf.ink elimina las anotaciones de tipos de TypeScript, pero no las comprueba. El navegador no dispone de un comprobador de TypeScript.

Los scripts se ejecutan en un entorno aislado. Se trata de un espacio independiente: un marco oculto con su propio origen y un proceso de trabajo separado. El script no puede acceder a fanf.ink, a la página ni a tu biblioteca. fanf.ink detiene la ejecución del script después de 5 segundos.

También puedes utilizar TypeScript en otros dos lugares:

- En un nodo de texto con el modo **TypeScript**. fanf.ink transmite su contenido a los demás nodos como JavaScript.
- En componentes Svelte mediante `<script lang="ts">`. Esto funciona con todas las versiones de Svelte.

## **Tipos de datos de las entradas**

Los datos de fanf.ink tienen un tipo MIME. Las entradas que reciben texto también reciben el tipo correspondiente a ese texto.

- En el modo de texto, el nodo **Datos del archivo (File Data)** interpreta un archivo `.css` como CSS. Por eso puedes utilizarlo para aplicar estilos a los capítulos.
- Del mismo modo, este nodo interpreta los archivos `.html` como HTML y los `.js` como JavaScript.
- El script devuelve datos del tipo especificado en **Generar como (Output as)**.

## **Ayuda para el autor**

Una entrada de texto puede incluir instrucciones para el autor. Estas explican cómo introducir el texto correctamente. Por ejemplo: «Escribe un mensaje por línea».

La ayuda aparece debajo del encabezado **Ayuda para escribir (Writing help)**, junto al editor. Nunca forma parte de los datos de salida.

Para añadirla, pulsa **Añadir instrucciones de escritura para los autores (Add writing help for writers)** debajo de la entrada de texto. Después, introduce una descripción breve y varias líneas con ejemplos.

También puedes añadir un objeto `help` directamente a los datos del nodo:

```
{
    "language": "text",
    "contents": "",
    "help": {
        "summary": "Escribe un mensaje por línea.",
        "examples": [
            {
                "syntax": "Alex [09:41]: Hello",
                "description": "Nombre del participante, hora opcional y mensaje."
            }
        ]
    }
}
```