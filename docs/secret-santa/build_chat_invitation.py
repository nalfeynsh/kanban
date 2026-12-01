from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from pathlib import Path

OUT = Path(r"D:\Projects\Kanban\docs\secret-santa\Тайный Санта — приглашение в чат.docx")

doc = Document()

# A4 and comfortable margins
section = doc.sections[0]
section.page_width = Cm(21)
section.page_height = Cm(29.7)
section.left_margin = Cm(2.2)
section.right_margin = Cm(2.2)
section.top_margin = Cm(2)
section.bottom_margin = Cm(2)

styles = doc.styles
normal = styles['Normal']
normal.font.name = 'Arial'
normal.font.size = Pt(10.5)
normal.paragraph_format.space_after = Pt(6)
normal.paragraph_format.line_spacing = 1.12


def set_run(run, *, bold=None, size=None, color=None, italic=None):
    if bold is not None:
        run.bold = bold
    if size is not None:
        run.font.size = Pt(size)
    if color is not None:
        run.font.color.rgb = RGBColor.from_string(color)
    if italic is not None:
        run.italic = italic


def add_text(text, *, bold=False, size=None, color=None, align=None, after=6, before=0):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(before)
    r = p.add_run(text)
    set_run(r, bold=bold, size=size, color=color)
    return p


def add_step(number, title, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(7)
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run(f'{number}. {title}')
    set_run(r, bold=True, size=12, color='1E293B')
    body = doc.add_paragraph()
    body.paragraph_format.left_indent = Cm(0.6)
    body.paragraph_format.space_after = Pt(4)
    body.add_run(text)


def add_hyperlink(paragraph, url, text):
    part = paragraph.part
    r_id = part.relate_to(url, RT.HYPERLINK, is_external=True)
    hyperlink = OxmlElement('w:hyperlink')
    hyperlink.set(qn('r:id'), r_id)
    run = OxmlElement('w:r')
    rPr = OxmlElement('w:rPr')
    color = OxmlElement('w:color')
    color.set(qn('w:val'), '2563EB')
    rPr.append(color)
    underline = OxmlElement('w:u')
    underline.set(qn('w:val'), 'single')
    rPr.append(underline)
    run.append(rPr)
    t = OxmlElement('w:t')
    t.text = text
    run.append(t)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def add_shading(paragraph, fill):
    pPr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:fill'), fill)
    pPr.append(shd)


# Header
add_text('«Тайный Санта» для ЦСИИ', bold=True, size=20, color='172033', align=WD_ALIGN_PARAGRAPH.CENTER, after=2)
add_text('Для сотрудников ЦСИИ · Новый год 2026', size=10, color='64748B', align=WD_ALIGN_PARAGRAPH.CENTER, after=14)

add_text('Коллеги, всем новогодний привет!', bold=True, size=12, color='172033', after=6)
add_text(
    'Праздник уже совсем близко, а это значит, что пора запускать «Тайного Санту». '
    'По вашим просьбам мы подготовили сервис, через который можно зарегистрироваться, '
    'заполнить пожелания и дождаться жеребьёвки. Всё займёт пару минут — по шагам ниже.',
    after=8,
)

dates = doc.add_paragraph()
dates.paragraph_format.space_before = Pt(2)
dates.paragraph_format.space_after = Pt(9)
dates.paragraph_format.left_indent = Cm(0.2)
add_shading(dates, 'FDF2F8')
r = dates.add_run('Сроки: ')
set_run(r, bold=True, size=11, color='BE123C')
r = dates.add_run('заполните таблицу до 27 ноября 2026, 10:00.')
set_run(r, bold=True, size=11, color='172033')
r = dates.add_run('\nДату жеребьёвки, дату обмена и бюджет подарка определит руководитель — актуальные условия появятся в игре и в чате.')
set_run(r, size=10, color='475569')

add_text('Как это работает', bold=True, size=12, color='1E293B', before=2, after=4)
rules = doc.add_paragraph()
rules.paragraph_format.space_after = Pt(7)
r = rules.add_run('«Тайный Санта» — это новогодняя игра, в которой каждому участнику случайно достаётся коллега. ')
r = rules.add_run('Ему нужно купить подарок в рамках общего бюджета и передать его на обмене.')
set_run(r, bold=True)
r = rules.add_run(
    ' При этом каждый и дарит, и получает подарок — без подарка не останется никто. '
    'Кто дарит именно вам, остаётся сюрпризом. Бюджет подарка определит руководитель — он будет одинаковым для всех.'
)

add_text('Что нужно сделать', bold=True, size=12, color='1E293B', before=2, after=3)

add_step('1', 'Заполните таблицу', 'Внесите ФИО, почту и короткий комментарий о себе — например, что любите. Это поможет дарителю с выбором.')
p = doc.add_paragraph()
p.paragraph_format.left_indent = Cm(0.6)
p.paragraph_format.space_after = Pt(2)
p.add_run('Таблица для заполнения: ')
add_hyperlink(p, 'https://docs.google.com/spreadsheets/d/1qeAZraca7ogW_RcvgpPFzxtpji3cE4O-Ge22kPtlhqg/edit?usp=sharing', 'открыть Google Таблицу')
p = doc.add_paragraph()
p.paragraph_format.left_indent = Cm(0.6)
p.paragraph_format.space_after = Pt(4)
r = p.add_run('Важно: без записи в таблице я не смогу сформировать для вас личную ссылку.')
set_run(r, bold=True, color='9F1239')

add_step('2', 'Получите личную ссылку', 'После заполнения я сформирую приглашения и напишу вашу ссылку в этой же таблице, в поле «Личная ссылка для подключения». Ссылка индивидуальная и разовая.')
add_step('3', 'Зайдите в сервис и заполните пожелания', 'Перейдите по ссылке — почта подставится автоматически. Придумайте пароль и нажмите «Создать пароль и войти». Сразу проверьте профиль и укажите имя и фамилию — по ним вас увидят другие участники. Затем в шапке нажмите «Санта» (иконка подарка), заполните пожелания и дождитесь жеребьёвки.')
add_step('4', 'Инструкция и вопросы', 'Если что-то непонятно — откройте подробную инструкцию или напишите мне лично. Помогу разобраться.')

p = doc.add_paragraph()
p.paragraph_format.left_indent = Cm(0.6)
p.paragraph_format.space_after = Pt(9)
p.add_run('Инструкция для участников: ')
add_hyperlink(p, 'https://kanban.layero.app/santa-instruction.html', 'Тайный Санта — инструкция')

add_text(
    'Спасибо! С наступающим Новым годом — пусть подарки будут приятными, а интрига сохранится до самого обмена.',
    bold=True,
    size=11,
    color='172033',
    before=4,
    after=0,
)

# Thin rule above footer
p = doc.add_paragraph()
p.paragraph_format.space_before = Pt(12)
p.paragraph_format.space_after = Pt(0)
pPr = p._p.get_or_add_pPr()
pbdr = OxmlElement('w:pBdr')
bottom = OxmlElement('w:bottom')
bottom.set(qn('w:val'), 'single')
bottom.set(qn('w:sz'), '6')
bottom.set(qn('w:space'), '4')
bottom.set(qn('w:color'), 'E2E8F0')
pbdr.append(bottom)
pPr.append(pbdr)
r = p.add_run('Мой Канбан · Тайный Санта 2026 · ЦСИИ')
set_run(r, size=8.5, color='94A3B8')

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(OUT)
