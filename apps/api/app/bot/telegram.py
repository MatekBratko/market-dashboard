from aiogram import Bot, Dispatcher
from aiogram.filters import Command
from aiogram.types import Message
from sqlmodel import Session, select

from ..config import settings
from ..db import engine
from ..models import Alert

_bot: Bot | None = None


def get_bot() -> Bot | None:
    global _bot
    if not settings.telegram_bot_token:
        return None
    if _bot is None:
        _bot = Bot(settings.telegram_bot_token)
    return _bot


async def send_message(text: str) -> None:
    bot = get_bot()
    if not bot or not settings.telegram_chat_id:
        print(f"[telegram disabled] {text}")
        return
    try:
        await bot.send_message(settings.telegram_chat_id, text)
    except Exception as e:
        print(f"[telegram] send error: {e}")


async def telegram_loop():
    bot = get_bot()
    if not bot or not settings.telegram_chat_id:
        print("[telegram] no token / chat_id, bot disabled")
        return
    dp = Dispatcher()

    def is_owner(msg: Message) -> bool:
        return msg.chat.id == settings.telegram_chat_id

    @dp.message(Command("alerts"))
    async def cmd_alerts(msg: Message):
        if not is_owner(msg):
            return
        with Session(engine) as s:
            alerts = s.exec(
                select(Alert).where(Alert.active == True).order_by(Alert.id)  # noqa: E712
            ).all()
        if not alerts:
            await msg.answer("No active alerts")
            return
        lines = [
            f"#{a.id} {a.symbol} ({a.asset_type}) {a.condition} {a.price}"
            for a in alerts
        ]
        await msg.answer("\n".join(lines))

    @dp.message(Command("add"))
    async def cmd_add(msg: Message):
        if not is_owner(msg):
            return
        # /add SYM crypto|stock above|below PRICE
        parts = (msg.text or "").split()
        if len(parts) != 5:
            await msg.answer("Usage: /add SYMBOL crypto|stock above|below PRICE")
            return
        _, sym, atype, cond, price = parts
        if atype not in ("crypto", "stock") or cond not in ("above", "below"):
            await msg.answer("Invalid args")
            return
        try:
            p = float(price)
        except ValueError:
            await msg.answer("Invalid price")
            return
        with Session(engine) as s:
            a = Alert(
                symbol=sym.upper(), asset_type=atype, condition=cond, price=p
            )
            s.add(a)
            s.commit()
            s.refresh(a)
        await msg.answer(f"Added #{a.id}: {a.symbol} {a.condition} {a.price}")

    @dp.message(Command("remove"))
    async def cmd_remove(msg: Message):
        if not is_owner(msg):
            return
        parts = (msg.text or "").split()
        if len(parts) != 2:
            await msg.answer("Usage: /remove ID")
            return
        try:
            aid = int(parts[1])
        except ValueError:
            await msg.answer("Invalid ID")
            return
        with Session(engine) as s:
            a = s.get(Alert, aid)
            if not a:
                await msg.answer("Not found")
                return
            s.delete(a)
            s.commit()
        await msg.answer(f"Removed #{aid}")

    await dp.start_polling(bot)
