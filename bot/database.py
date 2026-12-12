import sqlite3
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "orders.db"


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                username TEXT,
                company TEXT NOT NULL,
                phone TEXT NOT NULL,
                order_type TEXT NOT NULL,
                details TEXT NOT NULL,
                total_summary TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        """)


def add_order(
    user_id: int,
    username: str | None,
    company: str,
    phone: str,
    order_type: str,
    details: str,
    total_summary: str,
) -> int:
    created_at = datetime.now().strftime("%Y-%m-%d %H:%M")
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            """
            INSERT INTO orders (user_id, username, company, phone, order_type, details, total_summary, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, username or "без нікнейму", company, phone, order_type, details, total_summary, created_at),
        )
        return cursor.lastrowid


def get_user_orders(user_id: int, limit: int = 5) -> list[tuple]:
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            """
            SELECT id, order_type, details, total_summary, created_at
            FROM orders
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, limit),
        )
        return cursor.fetchall()


def get_order_by_id(order_id: int) -> tuple | None:
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            """
            SELECT id, user_id, username, company, phone, order_type, details, total_summary, created_at
            FROM orders
            WHERE id = ?
            """,
            (order_id,),
        )
        return cursor.fetchone()


def update_order_phone(order_id: int, user_id: int, new_phone: str) -> bool:
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            "UPDATE orders SET phone = ? WHERE id = ? AND user_id = ?",
            (new_phone, order_id, user_id),
        )
        return cursor.rowcount > 0


def delete_order(order_id: int, user_id: int) -> bool:
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            "DELETE FROM orders WHERE id = ? AND user_id = ?",
            (order_id, user_id),
        )
        return cursor.rowcount > 0