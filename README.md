<div align="center">
  <img src="assets/cakedesk-plum-cake.png"
       alt="CakeDesk Minecraft-style plum cake logo"
       width="180" />

  <h1>CakeDesk</h1>

  <h3>AI-Powered Order Intelligence for Home Bakers & Small Bakeries</h3>

  <p>
    Turn messy customer conversations into organized,
    trackable cake orders.
  </p>
</div>

---

CakeDesk is an AI-powered order management application designed to help home bakers and small bakeries manage customer orders during busy seasons. It transforms informal customer messages into structured orders, identifies important requirements, tracks revisions, and highlights details that need the baker's attention before confirmation.

Built for the **WeMakeDevs × AWS Winter Hacks 2026**.

---

## 📌 The Problem

Small bakeries often receive orders through WhatsApp messages, Instagram DMs, and other informal communication channels.

A single conversation might contain:

- Multiple cake orders.
- Changes in quantity or flavour.
- Special requests such as less sugar.
- Pickup dates and preferred timings.
- Different people collecting the orders.
- Important dietary restrictions.

Managing these details manually can lead to missed instructions, duplicate orders, incorrect quantities, and misunderstandings between customers and bakers.

Traditional order forms cannot easily handle changing conversations and informal messages.

## 💡 Our Solution

CakeDesk acts as an intelligent order desk between customers and bakers.

Instead of manually reading every message and entering the details, a baker can paste a customer conversation into CakeDesk.

The application extracts relevant information, organizes it into a structured order, identifies changes and potential issues, and gives the baker an opportunity to review everything before confirmation.

**The goal isn't just to extract an order. It's to preserve the context behind it.**

---

## ✨ Key Features

### 1. AI-Powered Conversation Understanding

Convert informal customer messages into structured cake orders.

CakeDesk extracts information such as:

- Cake type and flavour.
- Quantity and measurement unit.
- Sugar preferences.
- Pickup date and time.
- Person collecting the order.
- Special instructions.
- Dietary requests.

It is designed to handle conversational language and informal expressions, including Manglish.

**Example input:**

```text
Hi chechi, I need 2 kg plum cake for Christmas.
Actually make it 1 kg only.
Less sugar please.
My brother will collect it in the evening.
Also, no nuts.
```

CakeDesk can organize the conversation into structured information:

| Field | Extracted Information |
|---|---|
| Cake | Plum cake |
| Quantity | 1 kg |
| Sugar preference | Less sugar |
| Pickup | Evening |
| Collected by | Brother |
| Dietary request | No nuts requested |
| Order status | Needs confirmation |

### 2. Order Revision Tracking

Customer conversations frequently change.

CakeDesk tracks important changes instead of simply replacing the previous information.

For example:

```text
Previous quantity: 2 kg
Updated quantity: 1 kg
```

The revision history helps the baker understand what changed and why.

When an existing confirmed order is edited, its status returns to **Needs confirmation**, ensuring the revised details are reviewed again.

### 3. Dietary Requirement Alerts

Dietary requests must never be overlooked.

CakeDesk highlights requests such as:

**🔴 NO NUTS REQUESTED**

The baker is prompted to:

- Acknowledge the request.
- Identify which cake or cakes the request applies to.
- Check ingredients.
- Verify cross-contamination controls.

Importantly, a customer's request is not treated as proof that a cake is nut-free.

CakeDesk does not certify allergen safety. The baker must independently verify ingredients and preparation procedures.

### 4. Structured Order Management

Extracted information is presented in an organized order interface.

Bakers can review order details, make corrections, and manage the order workflow.

### 5. Order Identification

Orders receive unique identifiers, making them easier to distinguish and track.

Two customers with the same first name can have separate orders without being treated as the same customer.

Likewise, multiple orders from the same customer can be managed independently.

### 6. Duplicate Order Awareness

CakeDesk helps avoid accidentally creating another order when an existing conversation is being updated.

Order identification and revision handling help distinguish between new orders and changes to existing orders.

### 7. Baker-in-the-Loop Confirmation

AI-generated information is not automatically treated as a confirmed customer order.

The baker remains responsible for reviewing extracted information, resolving warnings, and confirming the order.

This keeps important decisions under human control.

### 8. Christmas-Themed Interface

CakeDesk includes a festive bakery-inspired interface designed around the Christmas ordering experience.

The interface includes custom visual elements and an interactive bakery scene.

---

## 🧠 How It Works

```text
       CUSTOMER CONVERSATION
                 |
                 v
       Paste conversation
                 |
                 v
       AI ORDER EXTRACTION
       Strands Agents + Gemini
                 |
                 v
       STRUCTURED ORDER DATA
                 |
        +--------+--------+
        |        |        |
        v        v        v
      Items   Pickup   Special
                       Requests
        |        |        |
        +--------+--------+
                 |
                 v
       VALIDATION & WARNINGS
                 |
                 v
       ORDER REVIEW BY BAKER
                 |
                 v
       CREATE / UPDATE ORDER
                 |
                 v
       REVISION HISTORY
                 |
                 v
       BAKER CONFIRMATION
```

### AI Processing

CakeDesk uses **Strands Agents**, an open-source AI agent framework from AWS, together with Google's Gemini model for conversation understanding and structured order extraction.

The AI processing layer converts unstructured messages into structured data that the application can display and manage.

The backend handles application logic, order processing, validation, and persistence.

---

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | React |
| Frontend tooling | Vite |
| Styling | CSS |
| Backend | Python, FastAPI |
| AI Agent Framework | Strands Agents |
| Language Model | Google Gemini |
| Database | SQLite |
| API communication | REST |
| Runtime | Uvicorn |

### Architecture

- **React + Vite:** Provides the interactive bakery dashboard.
- **FastAPI:** Handles backend requests and application logic.
- **Strands Agents:** Provides the AI agent framework.
- **Google Gemini:** Understands customer conversations and extracts order information.
- **SQLite:** Stores application data locally.

---

## 🖥️ Getting Started

Follow these instructions to run CakeDesk locally.

### Prerequisites

Install the following:

- Python 3.10 or newer.
- Node.js and npm.
- Git.
- A Google Gemini API key.

### 1. Clone the Repository

```bash
git clone https://github.com/prithewjraj/CakeDesk.git
cd CakeDesk
```

### 2. Set Up the Backend

Navigate to the backend directory:

```bash
cd backend
```

Create a Python virtual environment:

```bash
python3 -m venv venv
```

Activate it:

**Linux / macOS**

```bash
source venv/bin/activate
```

**Windows**

```bash
venv\Scripts\activate
```

Install the backend dependencies:

```bash
pip install fastapi uvicorn python-dotenv strands-agents
```

If additional model-provider dependencies are required by your installed Strands integration, install those as well.

### 3. Configure Environment Variables

Create a `.env` file inside the `backend` directory:

```bash
touch .env
```

Add your Gemini configuration:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Replace `your_gemini_api_key` with your own API key.

**Important:** Never commit your `.env` file or expose your API key publicly.

### 4. Start the Backend

From the `backend` directory:

```bash
uvicorn main:app --reload
```

The backend should now be available at:

```text
http://127.0.0.1:8000
```

Interactive API documentation:

```text
http://127.0.0.1:8000/docs
```

### 5. Set Up the Frontend

Open another terminal:

```bash
cd CakeDesk/frontend
```

Install frontend dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the application:

```text
http://localhost:5173
```

---

## 📂 Project Structure

```text
CakeDesk/
│
├── backend/
│   ├── main.py
│   ├── .env                 # Local configuration (not committed)
│   ├── cakedesk.db          # Local SQLite database (not committed)
│   └── venv/                # Python virtual environment (not committed)
│
├── frontend/
│   ├── public/
│   │   ├── favicon.svg
│   │   └── icons.svg
│   │
│   ├── src/
│   │   ├── assets/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   ├── BakeryScene.jsx
│   │   ├── SantaPeek.jsx
│   │   ├── index.css
│   │   ├── main.jsx
│   │   └── sidebar-theme.css
│   │
│   ├── index.html
│   └── package.json
│
├── .gitignore
└── README.md
```

---

## 🔐 Safety and Reliability

CakeDesk is designed with an important principle:

**AI assists the baker. It does not replace the baker's judgment.**

Some important safeguards include:

- Extracted orders require human review.
- Important customer instructions are surfaced.
- Changes to existing orders are tracked.
- Edited confirmed orders require renewed confirmation.
- Dietary requests are displayed prominently.
- A no-nuts request is never presented as proof of allergen safety.
- The baker remains responsible for ingredient and cross-contamination verification.

AI extraction can make mistakes. Always review the original customer conversation before confirming an order.

---

## 🚀 Future Improvements

CakeDesk is designed to grow beyond a basic order extraction tool.

Potential improvements include:

- WhatsApp Business integration.
- Direct Instagram message integration.
- Customer-facing order confirmation.
- Order status notifications.
- Screenshot and image-based conversation extraction.
- Multi-language support.
- Advanced order analytics.
- Cloud database and multi-device synchronization.
- Improved customer and order management.
- More advanced conflict and missing-information detection.

---

## 🎯 Hackathon Project

**Built for WeMakeDevs × AWS Winter Hacks 2026.**

CakeDesk explores how AI agent frameworks can solve a practical problem faced by small businesses.

Rather than building another generic chatbot, the project focuses on a specific workflow: turning messy customer conversations into actionable, reviewable, and trackable bakery orders.

The project uses Strands Agents, an open-source AI agent framework from AWS, as part of its AI architecture.

---

## 👨‍💻 Author

**Prithew J Raj**

B.Tech Computer Science and Engineering  
Amrita Vishwa Vidyapeetham

GitHub: [@prithewjraj](https://github.com/prithewjraj)

---

## 📄 License

This project is currently a hackathon project. Licensing and reuse terms can be added when a license is selected.
