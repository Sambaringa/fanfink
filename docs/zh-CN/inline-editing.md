
# 在章节中直接编辑块

## 这是什么？

在简化模式下，fanf.ink 会将章节中的每个块显示为交互式预览。块（Block）是一组节点（Nodes），例如一封信件或一段聊天记录。

通常，作者通过 **Edit** 按钮修改块。点击后会打开一个表单。这种方式虽然可行，但作者在输入时无法直接看到修改结果。

我们可以让操作更加方便：允许作者直接点击预览，并在原位置编辑文本。这就像填写纸质表格一样：作者直接在文档中填写内容，而不是在另一张纸上填写。

为此，需要在块生成的 HTML 中添加 `data-edit…` 属性。这些属性会告诉 fanf.ink，预览中的每个部分分别来自哪里。

这些属性有几个重要特点：

- 它们仅在 fanf.ink 编辑器中生效。
- 导出到 AO3 时，fanf.ink 会将它们移除。它们不会出现在 AO3 上，也不会带来额外开销。
- 如果属性设置不正确，fanf.ink 会忽略它。相应的预览部分也就无法通过点击进行编辑。

## 四种属性类型

共有四种属性。第一种最简单，最后一种功能最丰富。

| 属性 | 元素在块中显示的内容 | 点击后会发生什么 |
| --- | --- | --- |
| `data-edit` | 由普通 HTML 创建的块中，元素自身的文本 | 作者可以直接在原位置修改这段文本。 |
| `data-edit-field="key"` | 来自该块 Settings 节点的值 | 作者可以直接在原位置修改对应的设置。 |
| `data-edit-input="name"` | 块的完整文本输入内容 | 作者可以编辑该输入中的全部文本。 |
| `data-edit-line="n"` | 模板读取的文本输入中的第 `n` 行 | 作者可以通过工具栏编辑这一行。 |

## `data-edit`：由普通 HTML 组成的块

如果块的输出是普通 HTML 文本元素，而不涉及 Svelte 或脚本，请使用此属性。

将 `data-edit` 添加到作者可以修改的部分：

```html
<p><strong data-edit="text">Alex</strong> <span data-edit="rich">Are you there?</span></p>
````

- `data-edit="text"` 只允许编辑普通文本。
- `data-edit="rich"` 还会保留粗体、斜体、链接和 `style` 属性。

fanf.ink 会直接将修改结果写入块的 HTML 中。

## `data-edit-field`**：来自设置的值**

如果块包含 Settings 节点，请使用这种方式（参见[块设置](https://group-settings.md?utm_source=chatgpt.com)）。

在显示相应值的元素上指定字段键：

```
<h3 data-edit-field="Title">{settings.Title}</h3>
<span data-edit-field="Number" data-edit-prefix="No. ">No. {settings.Number}</span>
```

- 此方式适用于文本字段、多行文本字段、数字字段和选择字段。
- `data-edit-prefix` 用于指定模板在值前面显示的文本。这段文本不属于值本身。在上面的示例中，作者只能修改编号，而不能修改「No. 」这个前缀。

## `data-edit-input`**：编辑整个文本输入**

在显示文本输入内容的元素上指定输入名称。使用该输入传递给模板时所采用的名称。

当作者点击元素时，fanf.ink 会直接在原位置打开输入的源文本：

```
<div data-edit-input="draft">{@html renderBody(draft)}</div>
```

这种方式适用于所有模板。不过，作者编辑的是源文本，例如 `mylo:: hello`，而不是预览中看到的处理结果。

如果你的模板会根据输入中的每一行分别创建元素，请使用逐行编辑功能，详见下一节。

## `data-edit-line`**：逐行编辑**

许多模板会逐行读取文本输入。例如，包含 `name:: message` 格式行的聊天记录、戏剧剧本或列表。

模板可以告诉 fanf.ink，结果中的每个元素分别由源文本中的哪一行生成。这样，作者就能直接在预览中修改内容：

- 点击一条消息并修改其文本。
- 从下拉列表中选择其他参与者。
- 按 Enter 键开始新的一行。

### **标记行**

将以下属性添加到显示该行的元素上：

- `data-edit-line="n"`：源输入中的行号。第一行的编号为 `0`。
- `data-edit-input="name"`：文本输入的名称。可以直接添加到行元素上，也可以添加到包裹该行的元素上。如果块只有一个文本输入，则此属性不是必需的。

### **标记行中的各个部分**

一行可以由多个部分组成，例如参与者姓名和消息内容。为每个部分添加 `data-edit-part="name"` 属性。

然后使用 `data-edit-format` 告诉 fanf.ink 如何将这些部分重新组合成一行：

```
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

当作者修改某个部分时，fanf.ink 会将所有部分的值代入指定格式，然后用生成的结果替换源输入中对应的那一行。

例如，原始行是 `mylo:: what the helly`。作者将消息修改为 `hi` 后，fanf.ink 会写回 `mylo:: hi`。

### **逐行编辑的全部属性**

| 属性                      | 添加位置         | 用途                                                                                                     |
| ----------------------- | ------------ | ------------------------------------------------------------------------------------------------------ |
| `data-edit-line`        | 行元素上         | 源输入中的行号。第一行的编号为 `0`。                                                                                   |
| `data-edit-input`       | 行元素或包裹该行的元素上 | 该行所属输入的名称。                                                                                             |
| `data-edit-format`      | 行元素上         | 将各部分重新组合成一行的规则。`{name}` 表示相应部分的值。`{{` 和 `}}` 表示真正的花括号。如果未指定格式，fanf.ink 会按顺序直接连接各部分的值。                  |
| `data-edit-part`        | 行中的单个部分上     | 部分的名称。格式中使用的就是这个名称。如果一行没有单独划分的部分，则整行会被视为一个名为 `text` 的部分。                                               |
| `data-edit-value`       | 行中的单个部分上     | 源输入中该部分的值，当它与模板显示的内容不同时使用。例如，源文本中写的是 `mylo`，而模板显示为 `MYLO`。如果未指定此属性，则使用该部分自身的文本。                        |
| `data-edit-options`     | 行中的单个部分上     | 将该部分转换为选择字段。作者可以从下拉列表中选择值。可以指定一个包含值的 JSON 数组，或包含 `{ "value": …, "label": … }` 对象的数组。也可以使用 `\\|` 分隔多个值。 |
| `data-edit-label`       | 行中的单个部分上     | 下拉列表的名称。如果未指定，fanf.ink 会使用首字母大写的部分名称。                                                                  |
| `data-edit-placeholder` | 行中的单个部分上     | 当该部分为空时，fanf.ink 显示的占位文本。                                                                              |
| `data-edit-mode`        | 行中的单个部分上     | 值为 `rich` 时，允许将该部分作为格式化文本编辑（详见下文）。如果没有此属性，则使用普通文本模式。                                                   |

### **作者可以对行进行哪些操作**

- **点击文本部分**，即可修改其内容。fanf.ink 会在输入过程中保存修改。
- **按 Enter 键**，即可在光标所在位置将一行拆分为两行。光标之后的文本会移动到下一行。新行会继承相同的选择选项，例如同一位参与者。预览更新后，作者就可以编辑新行。
- **在空行中按 Backspace 键**，即可删除该行。
- **按 Escape 键**，即可取消所有编辑操作。**Tab** 键会将焦点移动到下一个可编辑部分。
- **使用行工具栏。** 将鼠标悬停在某一行上，或正在编辑某一行时，工具栏就会出现在该行上方。其中包含每个选择字段对应的下拉列表，以及用于在下方添加新行、向上或向下移动当前行和删除当前行的按钮。

即使模板隐藏了行中的某个部分，下拉列表仍然可以使用。例如，模板可以隐藏参与者姓名，只让屏幕阅读器能够访问它。

### **像 fanf.ink 一样读取行**

fanf.ink 会修改 `data-edit-line` 指定的那一行。因此，你必须按照 eo3 使用的方式读取行。

- **HTML 输入**（格式化文本和 HTML 模式下的文本节点）：每个顶层元素都被视为单独的一行。通常，每个段落对应一个 `\<p>` 元素。

  在模板中可以这样处理：
  ```
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = Array.from(doc.body.children).map((el) => el.textContent);
  ```
  如果输入中只有段落，`doc.querySelectorAll('p')` 也会返回相同的行。但如果存在列表或嵌套在其他元素中的段落，结果就会不正确。
- **其他输入**（普通文本）：每个由 `\n` 分隔的文本行都被视为单独的一行。可以使用 `text.split('\n')` 获取这些行。

  即使空行不会显示在预览中，也必须将它们计算在内。

### **格式化文本：**`data-edit-mode="rich"`

默认情况下，行中的部分会被视为普通文本。作者编辑这类部分时，fanf.ink 会将该行重新写入为普通文本，因此粗体和斜体格式都会丢失。

你的模板可能会显示带有格式的行 HTML。若要允许编辑这类内容，请在相应部分添加 `data-edit-mode="rich"`：

```
<span data-edit-part="text" data-edit-mode="rich">{@html line.html}</span>
```

作者点击这类部分时，fanf.ink 会直接在原位置打开内嵌的富文本编辑器。编辑器的外观与可编辑部分一致。选中文本后，会出现与章节文本相同的工具栏：✦ Style、粗体和斜体、链接、ruby、颜色以及其他工具。

- Enter 会在光标所在位置拆分当前行。格式会随文本一起移动到新行。
- Shift+Enter 会在同一行中插入换行符。
- 点击可编辑部分以外的区域会结束编辑。点击工具栏或其弹出窗口不会结束编辑。

如果一行中至少有一个部分使用了格式化文本，fanf.ink 就会将整行重新写入为 HTML：

- 带格式的部分会作为 HTML 写入。
- 其他部分以及格式字符串中的普通文本会作为文本写入。fanf.ink 会对它们进行处理，以确保可以安全地插入 HTML。
- fanf.ink 会按照 AO3 的规则处理 HTML，但会保留 `style` 属性。导出时，fanf.ink 会将这些样式转移到 Work Skin 中。
- 部分内部的段落会转换为换行符，因为该部分本身位于单独的一行中。
- 编辑器会按照自己的规则写入 HTML。例如，它可能会将 `color: red` 转换为 `color: red;`。编辑章节文本时也会发生相同的情况。

模板显示的 HTML 必须只包含当前行的 HTML，不应包含由其他部分显示的内容。

例如，对于 `name:: text` 这样的行，需要从段落 HTML 的开头删除 `name::`：

```
const html = paragraph.innerHTML.replace(/^.*?::/s, '').trim();
```

### **需要注意的事项**

- **在 Svelte 中，格式必须写成表达式。** 在 `data-edit-format="{speaker}: {text}"` 中，Svelte 会将 `{speaker}` 识别为代码。请像上面的示例一样使用字符串常量。另一种写法是 `data-edit-format={'{speaker}:: {text}'}`。
- **格式必须能够还原原始行。** 如果模板会删除空格或将字母转换为小写，fanf.ink 就会写入 `data-edit-value` 中指定的值。只要模板也以相同方式处理该值，这种做法就能正常工作。
- **每一行都必须有自己的编号。** 有时某一行不包含参与者姓名，模板会将它附加到上一位参与者的消息中。即使如此，该行仍然必须拥有自己的 `data-edit-line`。在 `data-edit-value` 中指定上一行的参与者。这样，fanf.ink 就会在写入新行时自动添加参与者姓名，而预览中的显示效果不会改变。
- **列表中不存在的参与者也可以使用。** 下拉列表会显示该参与者当前的值，并标注「不在列表中」。之后，作者仍然可以从列表中选择其他参与者。
