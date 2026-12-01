import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image,
  ImagePlus,
  Italic,
  Link,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Paperclip,
  Quote,
  Strikethrough,
  Table,
} from 'lucide-react';

function ToolButton({ icon: Icon, label, onClick }) {
  return (
    <button type="button" className="wiki-tool-btn" onClick={onClick} title={label} aria-label={label}>
      <Icon size={15} />
    </button>
  );
}

export default function WikiToolbar({
  onWrap,
  onLinePrefix,
  onBlock,
  onLink,
  onWikiLink,
  onImage,
  onUploadImage,
  onUploadFile,
  onTable,
  onCodeBlock,
  onCallout,
}) {
  return (
    <div className="wiki-toolbar">
      <div className="wiki-tool-group">
        <ToolButton icon={Heading1} label="Заголовок 1" onClick={() => onLinePrefix('# ')} />
        <ToolButton icon={Heading2} label="Заголовок 2" onClick={() => onLinePrefix('## ')} />
        <ToolButton icon={Heading3} label="Заголовок 3" onClick={() => onLinePrefix('### ')} />
      </div>
      <div className="wiki-tool-group">
        <ToolButton icon={Bold} label="Жирный (Ctrl+B)" onClick={() => onWrap('**', '**', 'жирный')} />
        <ToolButton icon={Italic} label="Курсив (Ctrl+I)" onClick={() => onWrap('*', '*', 'курсив')} />
        <ToolButton icon={Strikethrough} label="Зачёркнутый" onClick={() => onWrap('~~', '~~', 'текст')} />
        <ToolButton icon={Code} label="Код" onClick={() => onWrap('`', '`', 'code')} />
      </div>
      <div className="wiki-tool-group">
        <ToolButton icon={List} label="Маркированный список" onClick={() => onLinePrefix('- ')} />
        <ToolButton icon={ListOrdered} label="Нумерованный список" onClick={() => onLinePrefix('1. ')} />
        <ToolButton icon={ListChecks} label="Чек-лист" onClick={() => onLinePrefix('- [ ] ')} />
        <ToolButton icon={Quote} label="Цитата" onClick={() => onLinePrefix('> ')} />
      </div>
      <div className="wiki-tool-group">
        <ToolButton icon={Link} label="Внешняя ссылка" onClick={onLink} />
        <ToolButton icon={Link2} label="Ссылка на страницу" onClick={onWikiLink} />
        <ToolButton icon={ImagePlus} label="Загрузить изображение" onClick={onUploadImage} />
        <ToolButton icon={Paperclip} label="Прикрепить файл" onClick={onUploadFile} />
        <ToolButton icon={Image} label="Изображение по URL" onClick={onImage} />
        <ToolButton icon={Table} label="Таблица" onClick={onTable} />
        <ToolButton icon={Code} label="Блок кода" onClick={onCodeBlock} />
        <ToolButton icon={Quote} label="Выделенный блок" onClick={onCallout} />
        <ToolButton icon={Minus} label="Разделитель" onClick={() => onBlock('\n---\n')} />
      </div>
    </div>
  );
}
