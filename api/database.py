"""
Database management for GridCast Multi-Building SaaS Platform.
Uses Python built-in sqlite3 with data/gridcast.db.
"""

import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

DB_DIR = Path(__file__).resolve().parent.parent / "data"
DB_PATH = DB_DIR / "gridcast.db"


def get_connection() -> sqlite3.Connection:
    """Return an SQLite connection configured with row_factory."""
    DB_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create buildings table if it doesn't exist and seed 4 initial buildings."""
    DB_DIR.mkdir(parents=True, exist_ok=True)
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS buildings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                type TEXT NOT NULL,
                sqm INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'Optimized',
                monthly_savings_inr REAL NOT NULL DEFAULT 0.0,
                energy_shifted_kwh REAL NOT NULL DEFAULT 0.0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        cursor.execute("SELECT COUNT(*) AS cnt FROM buildings")
        row = cursor.fetchone()
        if row and row["cnt"] == 0:
            # Seed 4 distinct mock buildings so the UI has immediate rich data
            # Total savings: 485,000 + 265,000 + 390,000 + 310,000 = 1,450,000 INR
            # Total energy shifted: 15,200 + 8,400 + 12,800 + 8,600 = 45,000 kWh
            seed_buildings = [
                ("Bengaluru Tech Park", "Office", 15000, "Optimized", 485000.0, 15200.0),
                ("Mumbai Retail Hub", "Retail", 8500, "Warning", 265000.0, 8400.0),
                ("Delhi Hospital", "Healthcare", 12500, "Optimized", 390000.0, 12800.0),
                ("Chennai Warehouse", "Warehouse/storage", 22000, "Optimized", 310000.0, 8600.0),
            ]
            cursor.executemany(
                """
                INSERT INTO buildings (name, type, sqm, status, monthly_savings_inr, energy_shifted_kwh)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                seed_buildings,
            )
        conn.commit()


def get_all_buildings() -> List[Dict[str, Any]]:
    """Return all buildings ordered by id ASC."""
    init_db()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM buildings ORDER BY id ASC")
        rows = cursor.fetchall()
        return [dict(row) for row in rows]


def get_building_by_id(building_id: int) -> Optional[Dict[str, Any]]:
    """Return a single building by ID or None."""
    init_db()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM buildings WHERE id = ?", (building_id,))
        row = cursor.fetchone()
        return dict(row) if row else None


def create_building(
    name: str,
    b_type: str,
    sqm: int,
    status: str = "Optimized",
    monthly_savings_inr: float = 0.0,
    energy_shifted_kwh: float = 0.0,
) -> Dict[str, Any]:
    """Insert a new building and return its record."""
    init_db()
    # Compute reasonable estimated savings if none provided
    if monthly_savings_inr <= 0.0:
        # Default ~30 INR per sqm per month for standard commercial ToU shift
        monthly_savings_inr = round(float(sqm) * 28.5, 2)
    if energy_shifted_kwh <= 0.0:
        # Default ~0.95 kWh per sqm per month shifted out of peak
        energy_shifted_kwh = round(float(sqm) * 0.95, 2)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO buildings (name, type, sqm, status, monthly_savings_inr, energy_shifted_kwh)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (name, b_type, sqm, status, monthly_savings_inr, energy_shifted_kwh),
        )
        new_id = cursor.lastrowid
        conn.commit()

        cursor.execute("SELECT * FROM buildings WHERE id = ?", (new_id,))
        row = cursor.fetchone()
        return dict(row)


def update_building(building_id: int, **fields: Any) -> Optional[Dict[str, Any]]:
    """Update building fields dynamically."""
    init_db()
    allowed_fields = {
        "name",
        "type",
        "sqm",
        "status",
        "monthly_savings_inr",
        "energy_shifted_kwh",
    }
    updates = {k: v for k, v in fields.items() if k in allowed_fields and v is not None}
    if not updates:
        return get_building_by_id(building_id)

    set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
    values = list(updates.values())
    values.append(building_id)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            f"UPDATE buildings SET {set_clause} WHERE id = ?",
            values,
        )
        if cursor.rowcount == 0:
            return None
        conn.commit()

        cursor.execute("SELECT * FROM buildings WHERE id = ?", (building_id,))
        row = cursor.fetchone()
        return dict(row) if row else None


def delete_building(building_id: int) -> bool:
    """Delete a building by ID. Return True if deleted, False if not found."""
    init_db()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM buildings WHERE id = ?", (building_id,))
        deleted = cursor.rowcount > 0
        conn.commit()
        return deleted


def get_portfolio_summary() -> Dict[str, Any]:
    """Query database and return aggregated portfolio KPIs."""
    init_db()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT 
                COALESCE(SUM(monthly_savings_inr), 0.0) AS total_savings_inr,
                COALESCE(SUM(energy_shifted_kwh), 0.0) AS total_energy_shifted_kwh,
                COUNT(*) AS buildings_count
            FROM buildings
            """
        )
        row = cursor.fetchone()
        return {
            "total_savings_inr": round(float(row["total_savings_inr"]), 2),
            "total_energy_shifted_kwh": round(float(row["total_energy_shifted_kwh"]), 2),
            "buildings_count": int(row["buildings_count"]),
        }
