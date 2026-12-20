import os
import re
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
        "http://127.0.0.1:5173"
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
    pickup: PickupDetails = Field(default_factory=PickupDetails)
    dietary_requirements: DietaryDetails = Field(
        default_factory=DietaryDetails
    )
    history: list[HistoryEntry] = Field(default_factory=list)
    timeline: list[TimelineEntry] = Field(default_factory=list)
    warnings: list[WarningEntry] = Field(default_factory=list)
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

        Your job is to understand customer conversations and extract
        accurate cake orders.

        Understand:
        - English
        - Informal English
        - Manglish
        - Malayalam-English mixed conversations
        - Corrections and revisions
        - Informal pickup instructions

        Rules:

        1. Never invent quantities, dates or pickup times.
        2. Understand corrections. The latest explicit correction
           overrides the earlier value.
        3. Extract every cake separately.
        4. Convert quantities into numeric values.
        5. Preserve the correct unit.
        6. Recognize less-sugar requests.
        7. Identify who will collect the cake.
        8. Recognize no-nuts requests.
        9. Never claim a cake is nut-free or allergen-safe.
        10. Never mark baker acknowledgement as complete.
        11. Never mark ingredient or cross-contamination
            checks as complete.
        12. Keep the order status as Needs confirmation.
        13. If information is unclear, use null or an appropriate
            uncertainty value.
        14. Record quantity changes in history when possible.
        15. Do not treat unrelated mentions of a time or date
            as pickup instructions.
        """
    )


def extract_with_ai(conversation):

    agent = get_agent()

    prompt = f"""
    Extract the cake order from this customer conversation.

    Current date: {datetime.now().date().isoformat()}

    CUSTOMER CONVERSATION:
    {conversation}

    Return the structured order.

    Important:
    - Use ISO format YYYY-MM-DD for dates.
    - Do not guess missing information.
    - Use "Morning", "Afternoon", "Evening" or "Night"
      when the pickup time is expressed as a general period.
    - Use "Customer" if the collector is not specified.
    - Record all cake items separately.
    - Keep the status as Needs confirmation.
    """

    result = agent.structured_output(
        OrderExtraction,
        prompt
    )

    order = result.model_dump()

    # Convert structured history, timeline and warnings
    # into dictionaries for compatibility with the existing app.
    order["history"] = [
        entry.model_dump() for entry in result.history
    ]

    order["timeline"] = [
        entry.model_dump() for entry in result.timeline
    ]

    order["warnings"] = [
        entry.model_dump() for entry in result.warnings
    ]

    # Force safety-related fields to remain unconfirmed.
    dietary = order["dietary_requirements"]

    dietary["acknowledged_by_baker"] = False

    dietary[
        "ingredients_and_cross_contamination_checked"
    ] = False

    order["status"] = "Needs confirmation"

    # Independently detect explicit no-nuts requests.
    no_nuts = bool(re.search(
        r"no nuts|without nuts|doesn't contain nuts|"
        r"does not contain nuts|don't contain nuts",
        conversation.lower()
    ))

    if no_nuts:

        dietary["no_nuts_requested"] = True

        order["warnings"] = [
            warning for warning in order["warnings"]
            if warning.get("message") != "NO NUTS REQUESTED"
        ]

        order["warnings"].append({

            "type": "safety",

            "severity": "high",

            "message": "NO NUTS REQUESTED",

            "details": (
                "Confirm which cakes this applies to. "
                "Verify ingredients and cross-contamination controls."
            )
        })

    return order


# --------------------------------------------------
# RULE-BASED FALLBACK
# --------------------------------------------------

def normalize_conversation(value):

    return re.sub(
        r"\s+",
        " ",
        (value or "").strip().lower()
    )


def extract_pickup_time(text):

    text_lower = text.lower()

    time_word = r"(morning|afternoon|evening|night)"

    pickup_phrases = list(re.finditer(
        r"(?:collect(?:ion)?|pick\s*up|pickup|pick it up)"
        r"[^.!?\n]{0,100}",
        text_lower
    ))

    contextual_matches = []

    for phrase in pickup_phrases:

        for match in re.finditer(
            time_word,
            phrase.group(0)
        ):

            contextual_matches.append(
                (phrase.start() + match.start(), match.group(1))
            )

    if contextual_matches:

        return contextual_matches[-1][1].capitalize()

    clock_pattern = r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b"

    pickup_context = re.findall(
        r"(?:collect(?:ion)?|pick\s*up|pickup)"
        r"[^.!?\n]{0,100}",
        text_lower
    )

    if pickup_context:

        clocks = list(re.finditer(
            clock_pattern,
            " ".join(pickup_context)
        ))

        if clocks:

            match = clocks[-1]

            hour = int(match.group(1))

            if match.group(3) == "am":
                return "Morning"

            return "Afternoon" if hour < 6 else "Evening"

    return None


def extract_order_fallback(text):

    text_lower = text.lower()

    items = []
    history = []

    plum_matches = list(re.finditer(
        r"(\d+(?:\.\d+)?)\s*kg\s+plum\s+cake",
        text_lower
    ))

    if plum_matches:

        original = float(plum_matches[0].group(1))

        quantity = original

        revisions = list(re.finditer(
            r"(?:actually\s+)?make\s+it\s+"
            r"(\d+(?:\.\d+)?)\s*kg",
            text_lower
        ))

        if revisions:

            quantity = float(revisions[-1].group(1))

        if quantity != original:

            history.append({

                "field": "Plum cake quantity",

                "old_value": f"{original:g} kg",

                "new_value": f"{quantity:g} kg",

                "message": "Quantity changed by customer"
            })

        items.append({

            "cake_type": "Plum cake",

            "quantity": quantity,

            "unit": "kg",

            "less_sugar": "less sugar" in text_lower
        })

    chocolate_match = re.search(
        r"(\d+(?:\.\d+)?)\s*g\s+chocolate\s+cake",
        text_lower
    )

    if chocolate_match:

        context = text_lower[
            max(0, chocolate_match.start() - 45):
            chocolate_match.end() + 45
        ]

        items.append({

            "cake_type": "Chocolate cake",

            "quantity": float(chocolate_match.group(1)),

            "unit": "g",

            "less_sugar": "less sugar" in context
        })

    pickup_date = None

    date_match = re.search(
        r"(?:collect|pickup|pick\s*up)"
        r"[^.!?\n]{0,50}?\b(?:on\s+)?"
        r"(\d{1,2})(?:st|nd|rd|th)?\b",
        text_lower
    )

    if date_match:

        day = int(date_match.group(1))

        if 1 <= day <= 31:

            pickup_date = f"2026-12-{day:02d}"

    pickup_time = extract_pickup_time(text)

    collector = "Customer"

    if re.search(r"\b(brother|my brother)\b", text_lower):

        collector = "Customer's brother"

    elif re.search(r"\b(sister|my sister)\b", text_lower):

        collector = "Customer's sister"

    no_nuts = bool(re.search(
        r"no nuts|without nuts|doesn't contain nuts|"
        r"does not contain nuts|don't contain nuts",
        text_lower
    ))

    warnings = []

    if no_nuts:

        warnings.append({

            "type": "safety",

            "severity": "high",

            "message": "NO NUTS REQUESTED",

            "details": (
                "Confirm which cakes this applies to. Verify ingredients "
                "and cross-contamination controls."
            )
        })

    return {

        "items": items,

        "pickup": {

            "date": pickup_date,

            "time": pickup_time,

            "collected_by": collector
        },

        "dietary_requirements": {

            "no_nuts_requested": no_nuts,

            "applies_to": "Unclear" if no_nuts else None,

            "acknowledged_by_baker": False,

            "ingredients_and_cross_contamination_checked": False
        },

        "history": history,

        "timeline": [],

        "warnings": warnings,

        "status": "Needs confirmation"
    }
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

        "ai_configured": bool(GEMINI_API_KEY)
    }


@app.get("/health")
def health():

    return {

        "status": "healthy",

        "ai_configured": bool(GEMINI_API_KEY)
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

        order = extract_with_ai(request.conversation)

        order["extraction_source"] = "Strands + Gemini"

        return order

    except Exception as error:

        print("AI extraction failed:", str(error))

        # Keep the application functional if Gemini is unavailable.
        order = extract_order_fallback(request.conversation)

        order["extraction_source"] = "Rule-based fallback"

        order["ai_warning"] = (
            "AI extraction was unavailable. "
            "Please review the extracted details manually."
        )

        return order


# --------------------------------------------------
# DUPLICATE DETECTION
# --------------------------------------------------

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

            matches.append(serialize_order(row))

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

        incoming_timeline = new_order.get("timeline", [])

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