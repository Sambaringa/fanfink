# **块设置**

## **这是什么？**

块（Block）是一组节点（Nodes），用于创建章节中的一个内容元素，例如信件或聊天记录。设置（Settings）是与块关联的表单。作者修改表单中的值后，块的内容也会随之更新。

可以把块想象成一台机器，而设置就是它的调节旋钮。作者只需转动旋钮，无须打开机器本身。

表单通过 **Settings** 节点创建。将这个节点添加到块中，并指定它需要询问哪些问题。

## **如何为块添加设置**

1. 在节点组中添加一个 **Settings** 节点。
2. 将 Settings 节点作为命名输入传递给 Svelte 节点。使用名称 `settings`。
3. 在 Svelte 代码中导入设置：
   ```js
   import settings from './settings';
   // settings.signature、settings.size 等
   ```
4. 切换到节点查看模式。在 Settings 节点中打开 **Fields** 部分。
5. 为每个问题添加一个字段。若要修改字段，请打开它的 **Options for**。
6. 切换到简化模式。打开 **Customize**，并在 Settings 节点上启用 **show up front**。

现在，作者就能看到设置表单了。其余节点仍会留在 Customize 部分，不会干扰写作。

## **设置数据**

你也可以手动指定 Settings 节点的数据。数据采用 JSON 格式：

```json
{
    "fields": [
        { "key": "signed", "label": "添加署名", "type": "toggle", "default": true },
        {
            "key": "signature",
            "label": "署名",
            "type": "text",
            "default": "朋友",
            "section": "信件",
            "hint": "信件末尾显示的姓名。",
            "showWhen": { "key": "signed", "equals": true }
        },
        {
            "key": "size",
            "label": "文字大小",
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

### **字段类型**

| `type`      | 作者看到的控件                                                           |
| ----------- | ----------------------------------------------------------------- |
| `text`      | 单行文本输入框。                                                          |
| `paragraph` | 多行文本输入框。                                                          |
| `color`     | 颜色选择器。值为六位十六进制字符串，例如 `#3366cc`。如果指定了 `options`，选择器会将其中的颜色显示为推荐选项。 |
| `number`    | 数字输入框。                                                            |
| `toggle`    | 开启和关闭切换开关。                                                        |
| `choice`    | 下拉列表。通过 `options` 指定选项，例如 `["第一项", "第二项"]`。                       |
| `list`      | 可由作者添加、移动和删除项目的列表。详情请参阅下文的「列表」部分。                                 |

### **键与默认值**

- 每个字段都必须拥有独一无二的 `key`。
- 作者开始使用你的块后，不要更改字段的键。已保存的值正是通过这个键关联的。
- 只有当作者尚未保存相应值时，fanf.ink 才会使用 `default` 中的值。
- 空字符串、`0` 和 `false` 都会被视为已保存的值，并覆盖默认值。
- 更改 `default` 的值不会影响作者已经保存的值。

### **分区与附加字段**

- `section` 参数会将字段归入一个具有共同标题的分区。分区按照首次出现的顺序显示，每个分区内的字段也会保留原有顺序。
- `"advanced": true` 会将字段放入表单中单独的附加区域。该区域默认处于折叠状态。

### **条件显示字段**

`showWhen` 参数允许你设置显示条件：只有当另一个字段具有指定值时，该字段才会显示。

在上面的示例中，只有当 **添加署名** 开关开启时，**署名** 字段才会显示。

- fanf.ink 会进行精确的值比较。如果作者尚未保存某个值，则使用该字段的默认值。
- 如果指定的键不存在，fanf.ink 就会隐藏该字段。
- 隐藏字段仍然会保留其值。fanf.ink 会继续存储并导出该值。因此，你的代码也应检查另一个字段的状态。例如，只有当 `settings.signed` 的值为 `true` 时，才输出署名。
- 表单不会执行代码。`showWhen` 仅用于比较字段值。

### **数字字段**

- `min` 和 `max` 会限制表单中可输入的数字，同时也会限制最终输出的值。
- 如果 `min` 大于 `max`，fanf.ink 会忽略这两个限制。如果其中一个值不是有效数字，则只忽略该值对应的限制。
- `step` 决定按下数字输入框中的箭头时，数值每次改变多少。fanf.ink 不会对已保存的值进行四舍五入。
- 如果字段没有这些参数，则会按照通常方式工作。

### **设置存储在哪里**

字段及其值都是节点数据的一部分。因此，它们会随作品一起保存，并包含在下载文件、节点组导出内容、**My groups** 部分、文档副本以及撤销历史记录中。

在组文件中，使用 `inputs` 数组中的索引指定 Settings 节点。例如：

```
"inputs": [{ "module": 0, "label": "Details" }]
```

## **列表**

`list` 类型的字段包含一组项目。作者可以添加、移动和删除这些项目。每个项目都有自己的 `fields`，这些字段可以是任何类型，包括另一个列表。

```json
{
    "key": "people",
    "label": "参与者",
    "type": "list",
    "itemLabel": "参与者",
    "minItems": 1,
    "maxItems": 8,
    "fields": [
        { "key": "name", "label": "姓名", "default": "某人" },
        { "key": "color", "label": "消息颜色", "type": "color", "default": "#3366cc" }
    ],
    "default": [{ "name": "Ann", "color": "#aa3355" }]
}
```

在这个示例中，`settings.people` 的值将如下所示：

```
[{ name: "Ann", color: "#aa3355" }]
```

- `itemLabel` 设置添加项目按钮上显示的名称，例如「+ 添加参与者」。
- `minItems` 和 `maxItems` 分别定义项目数量的最小值和最大值。表单中始终至少保留 `minItems` 个项目。如果 `minItems` 大于 `maxItems`，fanf.ink 会忽略这两个限制。
- `default` 设置列表的初始项目集合。
- 每个项目始终包含所有指定的字段。如果某个字段缺少值，fanf.ink 就会使用该字段对应的 `default` 值。因此，你的数据中不会出现缺失的字段。
- 项目内部的 `showWhen` 会比较同一项目中其他字段的值。
- 如果在 **Options** 部分更改项目字段的键，之前保存的值仍会关联到旧键，不会迁移到新键。

## **使用代码编写字段**

你可以通过编程方式创建字段。这在需要生成大量相似字段时尤其方便。

打开 **Write the fields as code**，然后编写 TypeScript 或 JavaScript。默认导出必须是一个字段数组，或者一个返回该数组的函数：

```ts
const moods = ['calm', 'tense', 'happy'];

export default [
    { key: 'title', label: '标题' },
    ...moods.map((m) => ({
        key: `${m}Color`,
        label: `${m} 颜色`,
        type: 'color'
    })),
];
```

点击 **Apply**。fanf.ink 会在隔离的脚本环境中执行代码（见下一节），检查结果，然后用新字段替换当前字段。作者已经保存的值不会因此改变。

fanf.ink 会将代码与 `fields` 一起保存在 `fieldsCode` 中。表单只读取 `fields`。因此，打开他人的作品时，不会再次执行这段代码。

## **根据设置生成 CSS、HTML 或 Svelte：Script 节点**

**Script** 节点用于执行 TypeScript 或 JavaScript，并将结果传递给其他节点。

若要添加该节点，请打开节点查看模式，点击 **add node**，然后在 **Advanced** 类别中找到它。

默认导出就是脚本的执行结果。它可以是一个字符串，也可以是一个返回字符串的函数。该函数也可以是异步函数（`async`）。

使用 **Output as** 参数指定脚本返回的内容类型：CSS、HTML、JavaScript 模块、Svelte 组件、普通文本或其他 MIME 类型。

其他节点会根据指定的类型处理结果。例如，CSS 结果可以用于设置章节的样式，而 HTML 则可以作为章节内容。

```ts
import settings from './settings';

type Person = { name: string; color: string };

export default function (): string {
    return settings.people
        .map((p: Person, i: number) => `.chat .p${i} { color: ${p.color}; }`)
        .join('\n');
}
```

- 将节点作为**命名输入**传递给脚本。通过 `./<name>` 导入每个输入。脚本只能导入传递给它的输入。
- 默认导出的函数也会按照输入名称接收这些输入：`export default ({ settings }) => …`。
- JavaScript 或 TypeScript 输入会作为模块传入。文本类型的输入（CSS、HTML 或普通文本）则会作为字符串传入，相当于默认导出。
- 编辑器下方的 **Inputs and how to use them** 部分会显示所需的导入语句，以及输入值的 TypeScript 类型。fanf.ink 会根据 Settings 字段生成这些类型。
- 如果在 **Output as** 中选择 **JavaScript module**，脚本就可以返回数据，而不只是文本。fanf.ink 会将这些数据作为 `export default <data>` 传递给其他节点。Svelte 节点或其他脚本都可以导入这些数据。
- fanf.ink 会移除 TypeScript 类型注解，但不会检查类型。浏览器中没有 TypeScript 类型检查工具。

脚本将在隔离环境中运行。这个环境是一个封闭的空间：一个拥有独立 origin、并在其中运行 worker 的隐藏 iframe。脚本无法访问 fanf.ink、页面或你的资料库。fanf.ink 会在 5 秒后终止脚本执行。

TypeScript 还可以在另外两个地方使用：

- 在文本节点中选择 **TypeScript** 模式。fanf.ink 会将其中的内容作为 JavaScript 传递给其他节点。
- 在 Svelte 组件中使用 `<script lang="ts">`。所有版本的 Svelte 均支持这种写法。

## **输入的数据类型**

fanf.ink 中的数据具有 MIME 类型。接收文本的输入也会获得相应文本的类型。

- **File Data** 节点在文本模式下会将 `.css` 文件识别为 CSS。因此，你可以用它来设置章节样式。
- 同样，该节点会将 `.html` 文件识别为 HTML，将 `.js` 文件识别为 JavaScript。
- 脚本会返回 **Output as** 中指定类型的数据。

## **作者写作帮助**

文本输入可以包含面向作者的写作帮助，用来说明应该如何正确输入文本。例如：「每行写一条消息」。

这些帮助内容会显示在编辑器旁边的 **Writing help** 标题下方，绝不会成为输出内容的一部分。

若要添加写作帮助，请点击文本输入下方的 **Add writing help for writers**。然后填写简短说明，并添加几行示例。

你也可以直接在节点数据中添加 `help` 对象：

```json
{
    "language": "text",
    "contents": "",
    "help": {
        "summary": "每行写一条消息。",
        "examples": [
            {
                "syntax": "Alex [09:41]: Hello",
                "description": "参与者姓名、可选时间以及消息内容。"
            }
        ]
    }
}
```