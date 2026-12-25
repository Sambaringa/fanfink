import { ModulePlugin, ModulePluginProps, PlainTextData } from '../../document';
import { useI18n } from '../../i18n';
import { FileButton } from '../../uikit/file-button';
import '../../uikit/controls.css';
import './file-data.less';

export type FileDataUrlPluginData = {
    url: string;
};

function FileDataUrlEditor({ data, onChange }: ModulePluginProps<FileDataUrlPluginData>) {
    const { t } = useI18n();
    const onFile = (file: File) => {
        const fileReader = new FileReader();
        fileReader.onload = () => {
            onChange({ url: fileReader.result as string });
        };
        fileReader.readAsDataURL(file);
    };

    const typeMatch = data.url.match(/^data:(.+?);/);
    const type = typeMatch ? typeMatch[1] : '';
    let preview = null;

    if (type.startsWith('text/')) {
        const contents = atob(data.url.split(',')[1]);
        if (contents) {
            preview = <textarea className="uikit-text-area" readOnly value={contents} />;
        } else {
            preview = <span />;
        }
    } else if (type.startsWith('image/')) {
        preview = <img alt={t('fileDataUrl.imagePreview')} src={data.url} />;
    }

    if (!preview) {
        preview = t('fileDataUrl.noPreview', { type });
    }

    return (
        <div className="plugin-file-data-editor">
            <FileButton onFiles={([file]) => onFile(file)}>
                {data.url ? t('fileDataUrl.chooseAnother') : t('fileDataUrl.chooseFile')}
            </FileButton>
            <div className="file-preview">{preview}</div>
        </div>
    );
}

export default {
    id: 'source.file-data-url',
    acceptsInputs: false,
    acceptsNamedInputs: false,
    component: FileDataUrlEditor as unknown, // typescript cant figure it out
    initialData(): FileDataUrlPluginData {
        return { url: 'data:text/plain;base64,' };
    },
    description() {
        return 'File as data URL';
    },
    async eval(data: FileDataUrlPluginData) {
        return new PlainTextData(data.url);
    },
} as ModulePlugin<FileDataUrlPluginData>;
