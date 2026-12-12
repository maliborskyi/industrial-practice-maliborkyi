import asyncio
import json
import logging
import math
import os
import re
from pathlib import Path

import aiohttp
from aiohttp import web
from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import CommandStart
from aiogram.filters.command import CommandObject
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import (
    BufferedInputFile,
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
)
from dotenv import load_dotenv

from database import (
    add_order,
    delete_order,
    get_order_by_id,
    get_user_orders,
    init_db,
    update_order_phone,
)

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "")
FALLBACK_EUR_RATE = 44.85
PAGE_SIZE = 8

COMPOUNDS_PATH = Path(__file__).resolve().parent.parent / "site" / "assets" / "data" / "compounds.json"
with open(COMPOUNDS_PATH, "r", encoding="utf-8") as f:
    COMPOUNDS: list[dict] = json.load(f)

COMPOUNDS_MAP: dict[str, dict] = {item["id"]: item for item in COMPOUNDS}

INDUSTRY_TITLES = {
    "cable": "Кабельна промисловість",
    "footwear": "Взуттєва промисловість",
    "construction": "Будівництво та профілі",
    "hoses": "Промислові та харчові шланги",
    "medical": "Медичні вироби",
    "films": "Харчові та гідроізоляційні плівки",
}

INDUSTRY_EMOJIS = {
    "cable": "🔌",
    "footwear": "👟",
    "construction": "🏗️",
    "hoses": "🚰",
    "medical": "🩺",
    "films": "🧻",
}


def compound_btn_text(item: dict) -> str:
    emoji = INDUSTRY_EMOJIS.get(item.get("industry", ""), "🧪")
    return f"{emoji} {item['name']} ({item['shoreA']} Shore A)"


router = Router()


class OrderForm(StatesGroup):
    waiting_company = State()
    waiting_phone = State()


class EditOrderForm(StatesGroup):
    waiting_new_phone = State()


class CalcForm(StatesGroup):
    waiting_total_kg = State()
    waiting_piece_weight = State()
    waiting_qty = State()


# Допоміжні функції
async def get_nbu_eur_rate() -> float:
    url = "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&json"
    try:
        async with aiohttp.ClientSession() as session:
            async with session.get(url, timeout=5) as resp:
                if resp.status == 200:
                    data = await resp.json()
                    rate = float(data[0]["rate"])
                    if rate > 0:
                        return round(rate, 2)
    except Exception:
        pass
    return FALLBACK_EUR_RATE


def calculate_delivery_uah(delivery: str, total_kg: int) -> tuple[int, str]:
    if delivery == "pcc-transport":
        cost = 0 if total_kg >= 10000 else round(1500 + total_kg * 1.8)
        label = "Транспортом PCC (0 ₴ від 10 т)" if cost == 0 else f"Транспортом PCC (~{cost:,} ₴)".replace(",", " ")
        return cost, label
    if delivery == "logistics-partners":
        cost = max(800, round(total_kg * 2.4))
        label = f"Логістами PCC (~{cost:,} ₴)".replace(",", " ")
        return cost, label
    return 0, "Самовивіз зі складу с. Ямниця (0 ₴)"


def build_tds_pdf(item: dict) -> bytes:
    """Генерує PDF-файл технічного паспорта (TDS) для обраної марки."""
    lines = [
        "PADANA CHEMICAL COMPOUNDS (PCC)",
        "TECHNICAL DATA SHEET (TDS) / CERTIFICATE OF QUALITY",
        "------------------------------------------------------------",
        f"Grade ID:        {item['id']}",
        f"Polymer Type:    {item['polymer']}",
        f"Hardness:        {item['shoreA']} Shore A",
        f"Density:         {item['density']:.2f} g/cm3",
        f"Base Price:      {item['priceEur']:.2f} EUR / kg",
        f"Frost Resistant: {'Yes (-40 C)' if item['frostResistant'] else 'Standard'}",
        "Compliance:      RoHS & REACH (EU Directives)",
        "Packaging:       25 kg multi-layer bags / 1000 kg Big-Bags",
        "Manufacturer:    LLC Padana Chemical Compounds",
        "Location:        58A Halytska St., Yamnytsia, Ivano-Frankivsk reg., UA",
    ]
    text_cmds = ["BT", "/F1 11 Tf", "50 780 Td", "16 TL"]
    for line in lines:
        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        text_cmds.append(f"({safe}) Tj T*")
    text_cmds.append("ET")
    stream = "\n".join(text_cmds).encode("latin-1", errors="replace")

    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode() + stream + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_start = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets:
        pdf.extend(f"{off:010d} 00000 n \n".encode())
    pdf.extend(f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF".encode())
    return bytes(pdf)


def main_menu_kb() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[
            [KeyboardButton(text="🧪 Підібрати сировину"), KeyboardButton(text="🧮 Калькулятор партії")],
            [KeyboardButton(text="📄 Завантажити TDS"), KeyboardButton(text="📦 Мої заявки")],
            [KeyboardButton(text="💶 Курс EUR (НБУ)"), KeyboardButton(text="📍 Контакти та склад")],
        ],
        resize_keyboard=True,
    )


def catalog_filter_kb() -> InlineKeyboardMarkup:
    seen: dict[str, str] = {}
    for c in COMPOUNDS:
        code = c["industry"]
        if code not in seen:
            seen[code] = INDUSTRY_TITLES.get(code, c.get("industryLabel", code))

    buttons = [
        [InlineKeyboardButton(text=f"{INDUSTRY_EMOJIS.get(code, '🧪')} {label}", callback_data=f"ind:{code}")]
        for code, label in seen.items()
    ]
    buttons.extend([
        [
            InlineKeyboardButton(text="🟢 М'які (≤65 Shore A)", callback_data="flt:shore_soft"),
            InlineKeyboardButton(text="🟡 Середні (66–80)", callback_data="flt:shore_med"),
        ],
        [
            InlineKeyboardButton(text="🔴 Жорсткі (81+ Shore A)", callback_data="flt:shore_hard"),
            InlineKeyboardButton(text="❄️ Морозостійкі (-40°C)", callback_data="flt:frost"),
        ],
    ])
    return InlineKeyboardMarkup(inline_keyboard=buttons)


def build_paginated_kb(items: list[dict], page: int, item_prefix: str, page_prefix: str) -> InlineKeyboardMarkup:
    total_pages = max(1, math.ceil(len(items) / PAGE_SIZE))
    page = max(0, min(page, total_pages - 1))
    chunk = items[page * PAGE_SIZE : (page + 1) * PAGE_SIZE]

    buttons = [
        [InlineKeyboardButton(text=compound_btn_text(c), callback_data=f"{item_prefix}:{c['id']}")]
        for c in chunk
    ]

    if total_pages > 1:
        nav = []
        if page > 0:
            nav.append(InlineKeyboardButton(text="⬅️ Назад", callback_data=f"{page_prefix}:{page - 1}"))
        nav.append(InlineKeyboardButton(text=f"{page + 1}/{total_pages}", callback_data="noop"))
        if page < total_pages - 1:
            nav.append(InlineKeyboardButton(text="Далі ➡️", callback_data=f"{page_prefix}:{page + 1}"))
        buttons.append(nav)

    return InlineKeyboardMarkup(inline_keyboard=buttons)


def parse_website_payload(payload: str, eur_rate: float) -> tuple[str, str, str] | None:
    parts = payload.split("_")

    if parts[0] == "calc" and len(parts) >= 5:
        item = COMPOUNDS_MAP.get(parts[1])
        if not item:
            return None
        total_kg = int(parts[2].replace("kg", ""))
        packaging = parts[3]
        delivery = parts[4]

        if "bb" in packaging or packaging == "bigbag-1000":
            pack_str = f"{math.ceil(total_kg / 1000)} біг-бегів (по 1 000 кг)"
        else:
            pack_str = f"{math.ceil(total_kg / 25)} мішків (по 25 кг)"

        delivery_uah, delivery_str = calculate_delivery_uah(delivery, total_kg)
        total_eur = round(total_kg * item["priceEur"])
        total_uah = round(total_eur * eur_rate) + delivery_uah

        details = f"{item['name']} — {total_kg:,} кг ({pack_str}), {delivery_str}".replace(",", " ")
        summary = f"{total_eur:,} € + доставка / {total_uah:,} ₴".replace(",", " ")
        return "Партія з калькулятора сайту", details, summary

    if parts[0] == "sample" and len(parts) >= 2:
        lines = []
        total_kg = 0
        total_eur = 0.0
        for token in parts[1:]:
            if "x" not in token:
                continue
            cid, qty_raw = token.rsplit("x", 1)
            item = COMPOUNDS_MAP.get(cid)
            if not item or not qty_raw.isdigit():
                continue
            qty = int(qty_raw)
            kg = qty * 25
            total_kg += kg
            total_eur += kg * item["priceEur"]
            lines.append(f"{item['name']} ({qty} міш. × 25 кг)")

        if not lines:
            return None

        total_uah = round(total_eur * eur_rate)
        details = "; ".join(lines)
        summary = f"{total_kg} кг • {total_eur:.2f} € / {total_uah:,} ₴".replace(",", " ")
        return "Тестові зразки (25 кг)", details, summary

    return None


# Старт та головне меню
@router.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject, state: FSMContext) -> None:
    await state.clear()
    eur_rate = await get_nbu_eur_rate()

    if command.args:
        parsed = parse_website_payload(command.args, eur_rate)
        if parsed:
            order_type, details, summary = parsed
            await state.update_data(order_type=order_type, details=details, total_summary=summary)
            kb = InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="✅ Оформити заявку", callback_data="confirm_order")],
                    [InlineKeyboardButton(text="❌ Скасувати", callback_data="cancel_order")],
                ]
            )
            await message.answer(
                f"📥 <b>Отримано розрахунок із сайту Padana PCC</b>\n\n"
                f"<b>Тип:</b> {order_type}\n"
                f"<b>Склад:</b> {details}\n"
                f"<b>Орієнтовна сума:</b> {summary}\n\n"
                f"Натисніть кнопку нижче, щоб підтвердити заявку:",
                reply_markup=kb,
                parse_mode="HTML",
            )
            return

    await message.answer(
        "Вітаємо у B2B-боті <b>ТОВ «Падана Кемікал Компаундс» (PCC)</b>!\n\n"
        "Тут ви можете підібрати полімерні компаунди <b>DANVIL®</b> за галуззю чи твердістю, "
        "розрахувати виробничу партію з доставкою або завантажити технічний паспорт (TDS).\n\n"
        "<i>Підказка: для швидкого пошуку просто введіть у чат код марки або галузь (наприклад: 7139, підошва, кабель).</i>",
        reply_markup=main_menu_kb(),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "noop")
async def noop_callback(callback: CallbackQuery) -> None:
    await callback.answer()


# 1. Підбір сировини та фільтри
@router.message(F.text == "🧪 Підібрати сировину")
async def menu_industries(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer(
        "Оберіть <b>галузь застосування</b> або <b>фільтр за характеристиками</b>:\n"
        "<i>(або просто напишіть у чат назву марки чи призначення)</i>",
        reply_markup=catalog_filter_kb(),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("ind:"))
async def show_industry_compounds(callback: CallbackQuery) -> None:
    ind_code = callback.data.split(":", 1)[1]
    items = [c for c in COMPOUNDS if c["industry"] == ind_code]
    title = INDUSTRY_TITLES.get(ind_code, "Каталог")

    buttons = [
        [InlineKeyboardButton(text=compound_btn_text(c), callback_data=f"item:{c['id']}")]
        for c in items
    ]
    buttons.append([InlineKeyboardButton(text="← Назад до категорій", callback_data="back_industries")])

    await callback.message.edit_text(
        f"<b>{title}</b> — знайдено {len(items)} мар.:",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
        parse_mode="HTML",
    )
    await callback.answer()


@router.callback_query(F.data.startswith("flt:"))
async def show_filtered_compounds(callback: CallbackQuery) -> None:
    flt = callback.data.split(":", 1)[1]
    if flt == "shore_soft":
        items = [c for c in COMPOUNDS if c["shoreA"] <= 65]
        label = "М'які компаунди (до 65 Shore A)"
    elif flt == "shore_med":
        items = [c for c in COMPOUNDS if 66 <= c["shoreA"] <= 80]
        label = "Середньої твердості (66–80 Shore A)"
    elif flt == "shore_hard":
        items = [c for c in COMPOUNDS if c["shoreA"] >= 81]
        label = "Жорсткі компаунди (81+ Shore A)"
    else:
        items = [c for c in COMPOUNDS if c.get("frostResistant")]
        label = "Морозостійкі компаунди (до -40 °C)"

    buttons = [
        [InlineKeyboardButton(text=compound_btn_text(c), callback_data=f"item:{c['id']}")]
        for c in items
    ]
    buttons.append([InlineKeyboardButton(text="← Назад до категорій", callback_data="back_industries")])

    await callback.message.edit_text(
        f"<b>{label}</b> — знайдено {len(items)} мар.:",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
        parse_mode="HTML",
    )
    await callback.answer()


@router.callback_query(F.data.startswith("item:"))
async def show_compound_card(callback: CallbackQuery) -> None:
    cid = callback.data.split(":", 1)[1]
    item = COMPOUNDS_MAP.get(cid)
    if not item:
        await callback.answer("Марку не знайдено", show_alert=True)
        return

    eur_rate = await get_nbu_eur_rate()
    price_uah = item["priceEur"] * eur_rate
    frost = "Так (до -40 °C)" if item["frostResistant"] else "Стандартна"

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🧮 Розрахувати партію", callback_data=f"calc_start:{cid}")],
            [InlineKeyboardButton(text="📦 Замовити зразок (25 кг)", callback_data=f"order_sample:{cid}")],
            [InlineKeyboardButton(text="📄 Завантажити TDS (PDF)", callback_data=f"tds:{cid}")],
            [InlineKeyboardButton(text="← Назад до категорій", callback_data="back_industries")],
        ]
    )
    await callback.message.edit_text(
        f"<b>{item['name']}</b>\n"
        f"<i>{item['description']}</i>\n\n"
        f"• <b>Тип:</b> {item['polymerLabel']}\n"
        f"• <b>Галузь:</b> {item['industryLabel']}\n"
        f"• <b>Твердість:</b> {item['shoreA']} Shore A\n"
        f"• <b>Щільність:</b> {item['density']:.2f} г/см³\n"
        f"• <b>Переробка:</b> {item['process']} ({item['temp']})\n"
        f"• <b>Морозостійкість:</b> {frost}\n"
        f"• <b>Орієнтовна ціна:</b> {item['priceEur']:.2f} € / {price_uah:.1f} ₴ за кг",
        reply_markup=kb,
        parse_mode="HTML",
    )
    await callback.answer()


@router.callback_query(F.data == "back_industries")
async def back_to_industries(callback: CallbackQuery) -> None:
    await callback.message.edit_text(
        "Оберіть <b>галузь застосування</b> або <b>фільтр за характеристиками</b>:",
        reply_markup=catalog_filter_kb(),
        parse_mode="HTML",
    )
    await callback.answer()


# 2. Вбудований калькулятор партії та доставки
@router.message(F.text == "🧮 Калькулятор партії")
async def menu_calculator(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer(
        "🧮 <b>Калькулятор партії сировини та доставки</b>\n\n"
        "Оберіть марку компаунду для розрахунку:",
        reply_markup=build_paginated_kb(COMPOUNDS, 0, "calc_start", "calc_pick_page"),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("calc_pick_page:"))
async def paginate_calc_compounds(callback: CallbackQuery) -> None:
    page = int(callback.data.split(":", 1)[1])
    await callback.message.edit_reply_markup(
        reply_markup=build_paginated_kb(COMPOUNDS, page, "calc_start", "calc_pick_page")
    )
    await callback.answer()


@router.callback_query(F.data.startswith("calc_start:"))
async def calc_choose_mode(callback: CallbackQuery, state: FSMContext) -> None:
    cid = callback.data.split(":", 1)[1]
    item = COMPOUNDS_MAP.get(cid)
    if not item:
        await callback.answer("Марку не знайдено", show_alert=True)
        return

    await state.clear()
    await state.update_data(calc_cid=cid)

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="⚖️ Ввести потрібну вагу (кг)", callback_data="calc_mode:kg")],
            [InlineKeyboardButton(text="🧩 За вагою виробу та тиражем", callback_data="calc_mode:pieces")],
        ]
    )
    await callback.message.answer(
        f"🧮 Розрахунок для <b>{item['name']}</b> ({item['priceEur']:.2f} €/кг)\n\n"
        f"Як зручніше вказати обсяг партії?",
        reply_markup=kb,
        parse_mode="HTML",
    )
    await callback.answer()


@router.callback_query(F.data == "calc_mode:kg")
async def calc_mode_kg(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(CalcForm.waiting_total_kg)
    await callback.message.answer("Введіть потрібну вагу сировини в <b>кілограмах</b> (наприклад, <code>1500</code>):", parse_mode="HTML")
    await callback.answer()


@router.callback_query(F.data == "calc_mode:pieces")
async def calc_mode_pieces(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(CalcForm.waiting_piece_weight)
    await callback.message.answer("Введіть вагу <b>одного виробу в грамах</b> (наприклад, <code>120</code>):", parse_mode="HTML")
    await callback.answer()


@router.message(CalcForm.waiting_total_kg)
async def calc_process_total_kg(message: Message, state: FSMContext) -> None:
    raw = (message.text or "").replace(" ", "").replace(",", ".")
    try:
        total_kg = math.ceil(float(raw))
        if total_kg <= 0:
            raise ValueError
    except ValueError:
        await message.answer("Будь ласка, введіть додатне число кілограмів (наприклад, <code>1000</code>):", parse_mode="HTML")
        return

    await state.set_state(None)
    await state.update_data(calc_total_kg=total_kg)
    await ask_calc_packaging(message, total_kg)


@router.message(CalcForm.waiting_piece_weight)
async def calc_process_piece_weight(message: Message, state: FSMContext) -> None:
    raw = (message.text or "").replace(" ", "").replace(",", ".")
    try:
        piece_g = float(raw)
        if piece_g <= 0:
            raise ValueError
    except ValueError:
        await message.answer("Введіть коректну вагу виробу в грамах (наприклад, <code>85</code>):", parse_mode="HTML")
        return

    await state.update_data(calc_piece_g=piece_g)
    await state.set_state(CalcForm.waiting_qty)
    await message.answer("Введіть <b>тираж виробів у штуках</b> (наприклад, <code>10000</code>):", parse_mode="HTML")


@router.message(CalcForm.waiting_qty)
async def calc_process_qty(message: Message, state: FSMContext) -> None:
    raw = (message.text or "").replace(" ", "")
    if not raw.isdigit() or int(raw) <= 0:
        await message.answer("Введіть ціле число виробів (наприклад, <code>10000</code>):", parse_mode="HTML")
        return

    qty = int(raw)
    data = await state.get_data()
    piece_g = data.get("calc_piece_g", 100)
    total_kg = math.ceil((piece_g * qty) / 1000)

    await state.set_state(None)
    await state.update_data(calc_total_kg=total_kg)
    await ask_calc_packaging(message, total_kg)


async def ask_calc_packaging(message: Message, total_kg: int) -> None:
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🛍 Мішки по 25 кг", callback_data="calc_pack:sack-25")],
            [InlineKeyboardButton(text="📦 Біг-беги по 1 000 кг", callback_data="calc_pack:bigbag-1000")],
        ]
    )
    await message.answer(
        f"Потрібна вага партії: <b>{total_kg:,} кг</b> ({total_kg / 1000:.2f} т).\n"
        f"Оберіть тип промислового фасування:".replace(",", " "),
        reply_markup=kb,
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("calc_pack:"))
async def calc_choose_delivery(callback: CallbackQuery, state: FSMContext) -> None:
    pack = callback.data.split(":", 1)[1]
    await state.update_data(calc_pack=pack)

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🚚 Самовивіз (0 ₴)", callback_data="calc_deliv:customer-transport")],
            [InlineKeyboardButton(text="🚛 Транспорт PCC", callback_data="calc_deliv:pcc-transport")],
            [InlineKeyboardButton(text="📦 Логістичні партнери PCC", callback_data="calc_deliv:logistics-partners")],
        ]
    )
    await callback.message.edit_text(
        "Оберіть спосіб доставки зі складу в с. Ямниця:",
        reply_markup=kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("calc_deliv:"))
async def calc_show_result(callback: CallbackQuery, state: FSMContext) -> None:
    delivery = callback.data.split(":", 1)[1]
    data = await state.get_data()
    cid = data.get("calc_cid")
    total_kg = data.get("calc_total_kg")
    pack = data.get("calc_pack", "sack-25")

    item = COMPOUNDS_MAP.get(cid)
    if not item or not total_kg:
        await callback.answer("Дані розрахунку застаріли, почніть заново", show_alert=True)
        return

    if pack == "bigbag-1000":
        pack_str = f"{math.ceil(total_kg / 1000)} біг-бегів (по 1 000 кг)"
    else:
        pack_str = f"{math.ceil(total_kg / 25)} мішків (по 25 кг)"

    eur_rate = await get_nbu_eur_rate()
    delivery_uah, delivery_str = calculate_delivery_uah(delivery, total_kg)
    material_eur = total_kg * item["priceEur"]
    material_uah = round(material_eur * eur_rate)
    grand_total_uah = material_uah + delivery_uah

    details = f"{item['name']} — {total_kg:,} кг ({pack_str}), {delivery_str}".replace(",", " ")
    summary = f"{material_eur:,.2f} € + доставка / {grand_total_uah:,} ₴".replace(",", " ")

    await state.update_data(
        order_type="Партія з калькулятора бота",
        details=details,
        total_summary=summary,
    )

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="✅ Оформити замовлення", callback_data="confirm_order")],
            [InlineKeyboardButton(text="🔄 Перерахувати заново", callback_data=f"calc_start:{cid}")],
        ]
    )
    await callback.message.edit_text(
        f"📊 <b>Результат розрахунку партії</b>\n\n"
        f"• <b>Марка:</b> {item['name']}\n"
        f"• <b>Вага сировини:</b> {total_kg:,} кг\n"
        f"• <b>Фасування:</b> {pack_str}\n"
        f"• <b>Доставка:</b> {delivery_str}\n"
        f"• <b>Вартість сировини:</b> {material_eur:,.2f} € ({material_uah:,} ₴)\n"
        f"• <b>Разом з доставкою:</b> <b>{grand_total_uah:,} ₴</b> (курс НБУ: {eur_rate:.2f} ₴)".replace(",", " "),
        reply_markup=kb,
        parse_mode="HTML",
    )
    await callback.answer()


# 3. Завантаження TDS з пагінацією по всіх 24 марках
@router.message(F.text == "📄 Завантажити TDS")
async def menu_tds(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer(
        f"Оберіть марку для завантаження технічного паспорта (<b>TDS / Certificate of Quality</b>, усього {len(COMPOUNDS)} марок):",
        reply_markup=build_paginated_kb(COMPOUNDS, 0, "tds", "tds_page"),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("tds_page:"))
async def paginate_tds(callback: CallbackQuery) -> None:
    page = int(callback.data.split(":", 1)[1])
    await callback.message.edit_reply_markup(
        reply_markup=build_paginated_kb(COMPOUNDS, page, "tds", "tds_page")
    )
    await callback.answer()


@router.callback_query(F.data.startswith("tds:"))
async def send_tds_pdf(callback: CallbackQuery) -> None:
    cid = callback.data.split(":", 1)[1]
    item = COMPOUNDS_MAP.get(cid)
    if not item:
        await callback.answer("Документ не знайдено", show_alert=True)
        return

    pdf_bytes = build_tds_pdf(item)
    doc = BufferedInputFile(pdf_bytes, filename=f"TDS_{item['id'].upper()}.pdf")
    await callback.message.answer_document(
        doc,
        caption=f"Технічний паспорт (TDS) на <b>{item['name']}</b> • RoHS & REACH",
        parse_mode="HTML",
    )
    await callback.answer("TDS сформовано")


# 4. Мої заявки (CRUD: перегляд, повтор, зміна телефону, видалення) та довідкові розділи
@router.message(F.text == "📦 Мої заявки")
async def show_my_orders(message: Message, state: FSMContext) -> None:
    await state.clear()
    rows = get_user_orders(message.from_user.id)
    if not rows:
        await message.answer("У вас ще немає оформлених заявок.")
        return

    text_blocks = ["<b>Ваші останні заявки:</b>\n"]
    buttons = []
    for oid, otype, details, summary, created_at in rows:
        text_blocks.append(
            f"🔹 <b>Заявка №{oid}</b> ({created_at})\n"
            f"   {otype}: {details}\n"
            f"   Сума: <code>{summary}</code>"
        )
        buttons.append([
            InlineKeyboardButton(text=f"🔄 Повторити №{oid}", callback_data=f"repeat_order:{oid}"),
            InlineKeyboardButton(text=f"✏️ Тел. №{oid}", callback_data=f"edit_phone:{oid}"),
            InlineKeyboardButton(text=f"🗑 Скасувати №{oid}", callback_data=f"del_order:{oid}"),
        ])

    await message.answer(
        "\n".join(text_blocks),
        reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("edit_phone:"))
async def start_edit_order_phone(callback: CallbackQuery, state: FSMContext) -> None:
    oid_raw = callback.data.split(":", 1)[1]
    if not oid_raw.isdigit():
        await callback.answer("Некоректний номер заявки", show_alert=True)
        return

    row = get_order_by_id(int(oid_raw))
    if not row or row[1] != callback.from_user.id:
        await callback.answer("Заявку не знайдено", show_alert=True)
        return

    await state.set_state(EditOrderForm.waiting_new_phone)
    await state.update_data(edit_order_id=int(oid_raw))
    await callback.message.answer(
        f"✏️ Введіть новий номер телефону для <b>заявки №{oid_raw}</b> (наприклад, <code>+380671234567</code>):",
        parse_mode="HTML",
    )
    await callback.answer()


@router.message(EditOrderForm.waiting_new_phone)
async def finish_edit_order_phone(message: Message, state: FSMContext) -> None:
    new_phone = (message.text or "").strip()
    if len(re.sub(r"\D", "", new_phone)) < 9:
        await message.answer("Введіть коректний номер телефону (мінімум 9 цифр):")
        return

    data = await state.get_data()
    oid = int(data["edit_order_id"])
    updated = update_order_phone(oid, message.from_user.id, new_phone)
    await state.clear()

    if not updated:
        await message.answer("Не вдалося оновити заявку. Перевірте розділ «📦 Мої заявки».")
        return

    await message.answer(
        f"✅ Номер телефону у <b>заявці №{oid}</b> оновлено на <code>{new_phone}</code>.",
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("del_order:"))
async def delete_user_order(callback: CallbackQuery) -> None:
    oid_raw = callback.data.split(":", 1)[1]
    if not oid_raw.isdigit():
        await callback.answer("Некоректний номер заявки", show_alert=True)
        return

    oid = int(oid_raw)
    if not delete_order(oid, callback.from_user.id):
        await callback.answer("Заявку вже видалено або не знайдено", show_alert=True)
        return

    await callback.message.answer(f"🗑 Заявку <b>№{oid}</b> скасовано та видалено.", parse_mode="HTML")
    await callback.answer("Заявку видалено")


@router.callback_query(F.data.startswith("repeat_order:"))
async def repeat_existing_order(callback: CallbackQuery) -> None:
    oid_raw = callback.data.split(":", 1)[1]
    if not oid_raw.isdigit():
        await callback.answer("Некоректний номер заявки", show_alert=True)
        return

    row = get_order_by_id(int(oid_raw))
    if not row or row[1] != callback.from_user.id:
        await callback.answer("Заявку не знайдено", show_alert=True)
        return

    _, user_id, _, company, phone, order_type, details, total_summary, _ = row
    new_id = add_order(
        user_id=user_id,
        username=callback.from_user.username,
        company=company,
        phone=phone,
        order_type=f"Повтор: {order_type}",
        details=details,
        total_summary=total_summary,
    )

    await callback.message.answer(
        f"✅ <b>Повторну заявку №{new_id} оформлено!</b>\n\n"
        f"• <b>Підприємство:</b> {company}\n"
        f"• <b>Телефон:</b> {phone}\n"
        f"• <b>Склад:</b> {details}\n"
        f"• <b>Орієнтовна сума:</b> {total_summary}\n\n"
        f"Менеджер B2B-відділу зв'яжеться з вами найближчим часом.",
        parse_mode="HTML",
    )
    await callback.answer("Заявку продубльовано")


@router.message(F.text == "💶 Курс EUR (НБУ)")
async def show_eur_rate(message: Message, state: FSMContext) -> None:
    await state.clear()
    eur_rate = await get_nbu_eur_rate()
    await message.answer(
        f"💶 <b>Офіційний курс EUR (НБУ):</b> <code>{eur_rate:.2f} ₴</code>\n\n"
        f"Використовується для автоматичного перерахунку вартості компаундів DANVIL® у гривні.",
        parse_mode="HTML",
    )


@router.message(F.text == "📍 Контакти та склад")
async def show_contacts(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer(
        "🏭 <b>ТОВ «Падана Кемікал Компаундс» (PCC)</b>\n\n"
        "• <b>Адреса виробництва та складу:</b>\n"
        "  77422, Івано-Франківська обл., Тисменицький р-н, с. Ямниця, вул. Галицька, 58А\n"
        "• <b>Відділ продажів B2B:</b>\n"
        "  +38 (0342) 72-15-03\n"
        "  +38 (0342) 59-51-15\n"
        "• <b>E-mail:</b> info@pcc.com.ua\n"
        "• <b>Графік роботи:</b> Пн–Пт, 08:30 – 17:30",
        parse_mode="HTML",
    )


# 5. Оформлення заявки
@router.callback_query(F.data.startswith("order_sample:"))
async def start_sample_order(callback: CallbackQuery, state: FSMContext) -> None:
    cid = callback.data.split(":", 1)[1]
    item = COMPOUNDS_MAP.get(cid)
    if not item:
        await callback.answer("Марку не знайдено", show_alert=True)
        return

    eur_rate = await get_nbu_eur_rate()
    total_eur = 25 * item["priceEur"]
    total_uah = round(total_eur * eur_rate)

    await state.update_data(
        order_type="Тестовий зразок (25 кг)",
        details=f"{item['name']} — 1 мішок (25 кг)",
        total_summary=f"{total_eur:.2f} € / {total_uah} ₴",
    )
    await state.set_state(OrderForm.waiting_company)
    await callback.message.answer("Введіть назву вашого підприємства або ФОП:")
    await callback.answer()


@router.callback_query(F.data == "confirm_order")
async def confirm_web_order(callback: CallbackQuery, state: FSMContext) -> None:
    data = await state.get_data()
    if "order_type" not in data:
        await callback.answer("Дані розрахунку застаріли. Оформіть розрахунок заново.", show_alert=True)
        return
    await state.set_state(OrderForm.waiting_company)
    await callback.message.answer("Введіть назву вашого підприємства або ФОП:")
    await callback.answer()


@router.callback_query(F.data == "cancel_order")
async def cancel_order(callback: CallbackQuery, state: FSMContext) -> None:
    await state.clear()
    await callback.message.edit_text("Оформлення заявки скасовано.")
    await callback.answer()


@router.message(OrderForm.waiting_company)
async def process_company(message: Message, state: FSMContext) -> None:
    company = (message.text or "").strip()
    if len(company) < 2:
        await message.answer("Будь ласка, вкажіть коректну назву підприємства:")
        return

    await state.update_data(company=company)
    await state.set_state(OrderForm.waiting_phone)

    phone_kb = ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text="📱 Надіслати номер телефону", request_contact=True)]],
        resize_keyboard=True,
        one_time_keyboard=True,
    )
    await message.answer(
        "Введіть контактний номер телефону (наприклад, <code>+380671234567</code>) "
        "або натисніть кнопку нижче:",
        reply_markup=phone_kb,
        parse_mode="HTML",
    )


@router.message(OrderForm.waiting_phone)
async def process_phone(message: Message, state: FSMContext) -> None:
    phone = message.contact.phone_number if message.contact else (message.text or "").strip()
    if len(re.sub(r"\D", "", phone)) < 9:
        await message.answer(
            "Введіть коректний номер телефону (наприклад, <code>+380671234567</code>):",
            parse_mode="HTML",
        )
        return

    data = await state.get_data()
    await state.clear()

    order_id = add_order(
        user_id=message.from_user.id,
        username=message.from_user.username,
        company=data["company"],
        phone=phone,
        order_type=data["order_type"],
        details=data["details"],
        total_summary=data["total_summary"],
    )

    confirmation = (
        f"✅ <b>Заявку №{order_id} прийнято!</b>\n\n"
        f"• <b>Підприємство:</b> {data['company']}\n"
        f"• <b>Телефон:</b> {phone}\n"
        f"• <b>Тип:</b> {data['order_type']}\n"
        f"• <b>Склад:</b> {data['details']}\n"
        f"• <b>Орієнтовна сума:</b> {data['total_summary']}\n\n"
        f"Менеджер відділу B2B-продажів зв'яжеться з вами найближчим часом."
    )
    await message.answer(confirmation, reply_markup=main_menu_kb(), parse_mode="HTML")


# 6. Розумний текстовий пошук по каталогу
@router.message(F.text)
async def search_compounds_by_text(message: Message) -> None:
    query = (message.text or "").strip().lower()
    if len(query) < 2:
        await message.answer("Введіть щонайменше 2 символи для пошуку або скористайтеся кнопками меню.")
        return

    shore_match = re.fullmatch(r"(\d{2,3})(?:\s*shore\s*a?)?", query)
    if shore_match and 35 <= int(shore_match.group(1)) <= 100:
        target_shore = int(shore_match.group(1))
        matches = [c for c in COMPOUNDS if abs(c["shoreA"] - target_shore) <= 5]
        if not matches:
            await message.answer(
                f"Марок із твердістю <b>{target_shore} ±5 Shore A</b> не знайдено.\n"
                f"Спробуйте інше значення (від 50 до 90) чи відкрийте <b>🧪 Підібрати сировину</b>.",
                parse_mode="HTML",
            )
            return

        matches.sort(key=lambda c: abs(c["shoreA"] - target_shore))
        buttons = [
            [InlineKeyboardButton(text=compound_btn_text(c), callback_data=f"item:{c['id']}")]
            for c in matches[:10]
        ]
        await message.answer(
            f"🎯 За твердістю <b>{target_shore} ±5 Shore A</b> знайдено {len(matches)} мар.:",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
            parse_mode="HTML",
        )
        return

    matches = [
        c for c in COMPOUNDS
        if query in c["name"].lower()
        or query in c["id"].lower()
        or query in c["description"].lower()
        or query in c.get("industryLabel", "").lower()
        or query in c.get("polymerLabel", "").lower()
    ]

    if not matches:
        await message.answer(
            f"За запитом <b>«{message.text}»</b> нічого не знайдено.\n"
            f"Спробуйте інший код (наприклад, <code>7139</code> або <code>3327</code>) чи відкрийте <b>🧪 Підібрати сировину</b>.",
            parse_mode="HTML",
        )
        return

    buttons = [
        [InlineKeyboardButton(text=compound_btn_text(c), callback_data=f"item:{c['id']}")]
        for c in matches[:10]
    ]
    await message.answer(
        f"🔍 За запитом <b>«{message.text}»</b> знайдено {len(matches)} мар.:",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
        parse_mode="HTML",
    )


async def start_health_server() -> None:
    app = web.Application()
    app.router.add_get("/", lambda _: web.Response(text="Padana PCC Bot is running"))
    runner = web.AppRunner(app)
    await runner.setup()
    port = int(os.getenv("PORT", "10000"))
    site = web.TCPSite(runner, "0.0.0.0", port)
    await site.start()


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if not BOT_TOKEN:
        raise RuntimeError("Не вказано BOT_TOKEN у файлі bot/.env")

    init_db()
    await start_health_server()
    bot = Bot(token=BOT_TOKEN)
    dp = Dispatcher()
    dp.include_router(router)
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())