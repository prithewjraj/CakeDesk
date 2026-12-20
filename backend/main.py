import os
import json
import uuid
import sqlite3

from pathlib import Path
from datetime import datetime, timezone
from functools import lru_cache

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from strands import Agent
from strands.models.gemini import GeminiModel


# --------------------------------------------------
# ENVIRONMENT
# --------------------------------------------------

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

DB_PATH = Path(__file__).with_name("cakedesk.db")


# --------------------------------------------------
# FASTAPI
# --------------------------------------------------

app = FastAPI(title="CakeDesk API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://cakedesk-nine.vercel.app/",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------
# DATABASE
# --------------------------------------------------

def now_iso():
    return datetime.now(timezone.utc).isoformat()


def get_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    with get_db() as db:

        db.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                customer_name TEXT NOT NULL,
                conversation TEXT NOT NULL,
                order_data TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        columns = {
            row["name"]
            for row in db.execute(
                "PRAGMA table_info(orders)"
            ).fetchall()
        }

        if "order_number" not in columns:
            db.execute(
                "ALTER TABLE orders ADD COLUMN order_number TEXT"
            )

        rows = db.execute("""
            SELECT id, created_at
            FROM orders
            WHERE order_number IS NULL OR order_number = ''
            ORDER BY created_at ASC, id ASC
        """).fetchall()

        year_counts = {}

        for row in rows:

            try:
                year = datetime.fromisoformat(
                    row["created_at"]
                ).year

            except (TypeError, ValueError):
                year = datetime.now(timezone.utc).year

            year_counts[year] = year_counts.get(year, 0) + 1

            number = f"CD-{year}-{year_counts[year]:03d}"

            while db.execute(
                "SELECT 1 FROM orders WHERE order_number = ?",
                (number,)
            ).fetchone():

                year_counts[year] += 1
                number = f"CD-{year}-{year_counts[year]:03d}"

            db.execute(
                "UPDATE orders SET order_number = ? WHERE id = ?",
                (number, row["id"])
            )

        db.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_order_number
            ON orders(order_number)
        """)


init_db()


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class ConversationRequest(BaseModel):
    conversation: str


class DuplicateCheckRequest(BaseModel):
    conversation: str
    exclude_order_id: str | None = None


class OrderRequest(BaseModel):
    conversation: str
    order: dict
    customer_name: str = "Walk-in customer"


# --------------------------------------------------
# AI STRUCTURED OUTPUT
# --------------------------------------------------

class CakeItem(BaseModel):
    cake_type: str = "Unknown"
    quantity: float | None = None
    unit: str = "pieces"
    less_sugar: bool = False
    sweetness_preference: str | None = None
    dietary_requirements: list[str] = Field(default_factory=list)
    inscription: str | None = None


class PickupDetails(BaseModel):
    date: str | None = None
    time: str | None = None
    collected_by: str = "Customer"


class DietaryDetails(BaseModel):
    no_nuts_requested: bool = False
    applies_to: str | None = None
    acknowledged_by_baker: bool = False
    ingredients_and_cross_contamination_checked: bool = False


class HistoryEntry(BaseModel):
    field: str = ""
    old_value: str = ""
    new_value: str = ""
    message: str = ""


class TimelineEntry(BaseModel):
    event: str = ""
    details: str = ""
    timestamp: str = ""


class WarningEntry(BaseModel):
    type: str = "general"
    severity: str = "medium"
    message: str = ""
    details: str = ""


class OrderExtraction(BaseModel):
    items: list[CakeItem] = Field(default_factory=list)

    pickup: PickupDetails = Field(
        default_factory=PickupDetails
    )

    dietary_requirements: DietaryDetails = Field(
        default_factory=DietaryDetails
    )

    history: list[HistoryEntry] = Field(
        default_factory=list
    )

    timeline: list[TimelineEntry] = Field(
        default_factory=list
    )

    warnings: list[WarningEntry] = Field(
        default_factory=list
    )

    status: str = "Needs confirmation"


# --------------------------------------------------
# STRANDS + GEMINI AGENT
# --------------------------------------------------

@lru_cache(maxsize=1)
def get_agent():

    if not GEMINI_API_KEY:
        raise RuntimeError(
            "GEMINI_API_KEY is missing from backend/.env"
        )

    model = GeminiModel(
        client_args={
            "api_key": GEMINI_API_KEY
        },

        model_id=GEMINI_MODEL,

        params={
            "temperature": 0.1,
            "max_output_tokens": 2048
        }
    )

    return Agent(
        model=model,

        system_prompt="""
You are CakeDesk, an intelligent bakery order extraction agent.

Your task is to understand customer conversations and extract
accurate, structured bakery orders.

Understand:
- English
- Informal English
- Manglish
- Malayalam-English mixed conversations
- Corrections and revisions
- Informal pickup instructions

EXTRACTION RULES:

1. Extract every cake separately.
2. Never invent quantities, dates or pickup times.
3. Understand corrections. The latest explicit correction
   overrides the earlier value.
4. Convert quantities into numeric values.
5. Preserve the correct unit.
6. Recognize less-sugar requests.
7. Recognize sweetness preferences.
8. Extract dietary requirements.
9. Extract cake inscriptions.
10. Identify who will collect the cake.
11. Recognize explicit no-nuts requests.
12. Identify which cake or cakes a dietary request applies to.
13. Never claim a cake is nut-free or allergen-safe.
14. Never mark baker acknowledgement as complete.
15. Never mark ingredient or cross-contamination checks
    as complete.
16. Keep the order status as Needs confirmation.
17. If information is unclear, use null or an appropriate
    uncertainty value.
18. Record customer-requested changes in history when possible.
19. Do not treat unrelated mentions of a time or date
    as pickup instructions.
20. Return relevant warnings whenever information requires
    special attention or confirmation.
21. Do not fabricate warnings or order details.

SAFETY:

If the customer requests no nuts:
- Set no_nuts_requested to true.
- Identify the applicable cakes if possible.
- Add a high-severity safety warning.
- Explain that ingredients and cross-contamination
  must be checked.
- Never certify the cake as nut-free.

Always return the most accurate structured information
possible from the conversation.
"""
    )


def extract_with_ai(conversation):

    agent = get_agent()

    prompt = f"""
Extract the complete bakery order from this conversation.

Current date:
{datetime.now().date().isoformat()}

CUSTOMER CONVERSATION:

{conversation}

Return the structured order.

IMPORTANT:

- Use ISO format YYYY-MM-DD for dates.
- Do not guess missing information.
- Use Morning, Afternoon, Evening or Night when the
  pickup time is expressed as a general period.
- Use Customer if the collector is not specified.
- Record all cake items separately.
- Preserve customer preferences.
- Include dietary requirements and inscriptions.
- Record important changes in history.
- Include relevant warnings.
- Keep the status as Needs confirmation.
- Do not mark any safety checks as completed.
"""

    result = agent.structured_output(
        OrderExtraction,
        prompt
    )

    order = result.model_dump()

    # Keep all AI-generated additional information.

    order["history"] = [
        entry.model_dump()
        for entry in result.history
    ]

    order["timeline"] = [
        entry.model_dump()
        for entry in result.timeline
    ]

    order["warnings"] = [
        entry.model_dump()
        for entry in result.warnings
    ]

    # Safety fields must always be verified by the baker.

    dietary = order["dietary_requirements"]

    dietary["acknowledged_by_baker"] = False

    dietary[
        "ingredients_and_cross_contamination_checked"
    ] = False

    order["status"] = "Needs confirmation"

    # Ensure a no-nuts request has a visible warning.

    if dietary["no_nuts_requested"]:

        existing_safety_warning = any(
            warning.get("type") == "safety"
            for warning in order["warnings"]
        )

        if not existing_safety_warning:

            order["warnings"].append({
                "type": "safety",
                "severity": "high",
                "message": "NO NUTS REQUESTED",
                "details": (
                    "Verify the applicable cakes, ingredients "
                    "and cross-contamination controls."
                )
            })

    order["extraction_source"] = "Strands + Gemini"

    return order


# --------------------------------------------------
# SERIALIZATION
# --------------------------------------------------

def serialize_order(row):

    return {
        "id": row["id"],
        "order_number": row["order_number"],
        "customer_name": row["customer_name"],
        "conversation": row["conversation"],
        "order": json.loads(row["order_data"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"]
    }


def next_order_number(db):

    year = datetime.now(timezone.utc).year

    prefix = f"CD-{year}-"

    rows = db.execute(
        "SELECT order_number FROM orders WHERE order_number LIKE ?",
        (prefix + "%",)
    ).fetchall()

    highest = 0

    for row in rows:

        try:
            highest = max(
                highest,
                int(row["order_number"].rsplit("-", 1)[1])
            )

        except (ValueError, IndexError, TypeError):
            pass

    return f"{prefix}{highest + 1:03d}"


# --------------------------------------------------
# HOME + HEALTH
# --------------------------------------------------

@app.get("/")
def home():

    return {
        "message": "Welcome to CakeDesk API",
        "status": "running",
        "ai_provider": "AWS Strands Agents + Google Gemini",
        "ai_model": GEMINI_MODEL,
        "ai_configured": bool(GEMINI_API_KEY),
        "demo_mode": False
    }


@app.get("/health")
def health():

    return {
        "status": "healthy",
        "ai_provider": "Google Gemini",
        "ai_model": GEMINI_MODEL,
        "ai_configured": bool(GEMINI_API_KEY),
        "demo_mode": False
    }


# --------------------------------------------------
# AI EXTRACTION
# --------------------------------------------------

@app.post("/extract-order")
def extract_order_api(request: ConversationRequest):

    if not request.conversation.strip():

        raise HTTPException(
            status_code=400,
            detail="Conversation cannot be empty"
        )

    try:

        order = extract_with_ai(
            request.conversation
        )

        if not order["items"]:

            raise HTTPException(
                status_code=422,
                detail="Gemini could not identify any cake items."
            )

        return order

    except HTTPException:
        raise

    except Exception as error:

        print("Gemini extraction failed:", repr(error))

        raise HTTPException(
            status_code=503,
            detail=(
                "Gemini extraction failed. Check your API key, "
                "model configuration and internet connection. "
                "No fallback extraction was performed."
            )
        )


# --------------------------------------------------
# DUPLICATE DETECTION
# --------------------------------------------------

def normalize_conversation(value):

    return " ".join(
        (value or "").strip().lower().split()
    )


@app.post("/orders/check-duplicate")
def check_duplicate(request: DuplicateCheckRequest):

    normalized = normalize_conversation(
        request.conversation
    )

    if not normalized:
        return {"matches": []}

    with get_db() as db:

        rows = db.execute("""
            SELECT *
            FROM orders
            ORDER BY updated_at DESC
        """).fetchall()

    matches = []

    for row in rows:

        if row["id"] == request.exclude_order_id:
            continue

        if normalize_conversation(
            row["conversation"]
        ) == normalized:

            matches.append(
                serialize_order(row)
            )

    return {"matches": matches}


# --------------------------------------------------
# GET ALL ORDERS
# --------------------------------------------------

@app.get("/orders")
def get_orders():

    with get_db() as db:

        rows = db.execute("""
            SELECT *
            FROM orders
            ORDER BY updated_at DESC
        """).fetchall()

    return [
        serialize_order(row)
        for row in rows
    ]


# --------------------------------------------------
# CREATE ORDER
# --------------------------------------------------

@app.post("/orders")
def create_order(request: OrderRequest):

    internal_id = str(uuid.uuid4())

    now = now_iso()

    order_data = dict(request.order)

    timeline = list(
        order_data.get("timeline") or []
    )

    timeline.append({
        "event": "Order created",
        "details": "Order was created in CakeDesk.",
        "timestamp": now
    })

    order_data["timeline"] = timeline

    with get_db() as db:

        order_number = next_order_number(db)

        db.execute("""
            INSERT INTO orders
            (
                id,
                order_number,
                customer_name,
                conversation,
                order_data,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            internal_id,
            order_number,
            request.customer_name.strip() or "Walk-in customer",
            request.conversation,
            json.dumps(order_data),
            now,
            now
        ))

        row = db.execute(
            "SELECT * FROM orders WHERE id = ?",
            (internal_id,)
        ).fetchone()

    return serialize_order(row)


# --------------------------------------------------
# UPDATE ORDER
# --------------------------------------------------

@app.put("/orders/{order_id}")
def update_order(order_id: str, request: OrderRequest):

    now = now_iso()

    with get_db() as db:

        existing = db.execute(
            "SELECT * FROM orders WHERE id = ?",
            (order_id,)
        ).fetchone()

        if not existing:

            raise HTTPException(
                status_code=404,
                detail="Order not found"
            )

        old_order = json.loads(
            existing["order_data"]
        )

        new_order = dict(request.order)

        timeline = list(
            old_order.get("timeline") or []
        )

        incoming_timeline = new_order.get(
            "timeline", []
        )

        if len(incoming_timeline) > len(timeline):

            timeline.extend(
                incoming_timeline[len(timeline):]
            )

        old_status = old_order.get(
            "status",
            "Needs confirmation"
        )

        new_status = new_order.get(
            "status",
            "Needs confirmation"
        )

        if old_status != new_status:

            timeline.append({
                "event": f"Status changed: {old_status} → {new_status}",
                "details": "Order status updated.",
                "timestamp": now
            })

        elif new_order != old_order:

            timeline.append({
                "event": "Order updated",
                "details": "Order details were edited.",
                "timestamp": now
            })

        new_order["timeline"] = timeline

        db.execute("""
            UPDATE orders
            SET
                customer_name = ?,
                conversation = ?,
                order_data = ?,
                updated_at = ?
            WHERE id = ?
        """, (
            request.customer_name.strip() or "Walk-in customer",
            request.conversation,
            json.dumps(new_order),
            now,
            order_id
        ))

        row = db.execute(
            "SELECT * FROM orders WHERE id = ?",
            (order_id,)
        ).fetchone()

    return serialize_order(row)


# --------------------------------------------------
# DELETE ORDER
# --------------------------------------------------

@app.delete("/orders/{order_id}")
def delete_order(order_id: str):

    with get_db() as db:

        result = db.execute(
            "DELETE FROM orders WHERE id = ?",
            (order_id,)
        )

    if result.rowcount == 0:

        raise HTTPException(
            status_code=404,
            detail="Order not found"
        )

    return {
        "message": "Order deleted",
        "id": order_id
    }