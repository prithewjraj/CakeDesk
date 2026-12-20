import { useEffect, useMemo, useState } from "react";
import "./index.css";
import BakeryScene from "./BakeryScene";
import "./sidebar-theme.css";
import SantaPeek from "./SantaPeek";

const API_BASE = "http://127.0.0.1:8000";

function emptyOrderWorkspace() {
  return {
    conversation: "",
    customerName: "",
    order: null,
    activeOrderId: null,
    editing: false,
    draft: null,
    confirmed: false,
    nutAcknowledged: false,
    safetyVerified: false,
    nutScope: "",
  };
}

function App() {
  const [workspace, setWorkspace] = useState(emptyOrderWorkspace);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [pendingExtract, setPendingExtract] = useState(false);

  const {
    conversation, customerName, order, activeOrderId, editing, draft,
    confirmed, nutAcknowledged, safetyVerified, nutScope
  } = workspace;

  const savedActiveOrder = orders.find((record) => record.id === activeOrderId) || null;
  const displayedCustomerName = activeOrderId
    ? (savedActiveOrder?.customer_name || customerName || "Walk-in customer")
    : (customerName.trim() || "Not entered yet");
  const customerNameForSave = () =>
    customerName.trim() || savedActiveOrder?.customer_name || "Walk-in customer";

  const updateWorkspace = (changes) =>
    setWorkspace((previous) => ({ ...previous, ...changes }));

  const request = async (path, options = {}) => {
    const response = await fetch(`${API_BASE}${path}`, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || "The request failed.");
    }
    return data;
  };

  const loadOrders = async () => {
    try {
      const data = await request("/orders");
      setOrders(data);
    } catch (err) {
      console.error("Order loading error:", err);
      setError("Could not load saved orders. Check that the backend is running.");
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return orders;
    return orders.filter((record) =>
      [
        record.order_number,
        record.customer_name,
        ...(record.order.items || []).map((item) => item.cake_type),
      ].some((value) => String(value || "").toLowerCase().includes(query))
    );
  }, [orders, search]);

  const newOrder = () => {
    setWorkspace(emptyOrderWorkspace());
    setError("");
    setNotice("New order workspace ready. This will create a separate order.");
    setDuplicateMatches([]);
    setPendingExtract(false);
  };

  const openSavedOrder = (record) => {
    const saved = record.order || {};
    const dietary = saved.dietary_requirements || {};
    setWorkspace({
      conversation: record.conversation || "",
      customerName: record.customer_name || "",
      order: saved,
      activeOrderId: record.id,
      editing: false,
      draft: null,
      confirmed: saved.status === "Confirmed",
      nutAcknowledged: Boolean(dietary.acknowledged_by_baker),
      safetyVerified: Boolean(dietary.ingredients_and_cross_contamination_checked),
      nutScope: dietary.applies_to || "",
    });
    setError("");
    setNotice(`Opened ${record.order_number}.`);
    setDuplicateMatches([]);
    setPendingExtract(false);
  };

  const saveNewOrder = async (extractedData) => {
    const record = await request("/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversation,
        order: extractedData,
        customer_name: customerNameForSave(),
      }),
    });
    setOrders((previous) => [record, ...previous.filter((item) => item.id !== record.id)]);
    openSavedOrder(record);
    setNotice(`${record.order_number} created successfully.`);
  };

  const extractOrder = async (allowDuplicate = false) => {
    if (!conversation.trim()) {
      setError("Paste a customer conversation first.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (!allowDuplicate) {
        const duplicateResult = await request("/orders/check-duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation,
            // New-order extraction checks against every saved order, including the selected one.
          }),
        });
        if (duplicateResult.matches.length) {
          setDuplicateMatches(duplicateResult.matches);
          setPendingExtract(true);
          setNotice("This conversation closely matches an existing saved conversation.");
          return;
        }
      }

      const extracted = await request("/extract-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation }),
      });
      if (!extracted.items?.length) {
        setError("No cake items were recognized. Check the conversation before saving.");
        return;
      }
      await saveNewOrder(extracted);
      setDuplicateMatches([]);
      setPendingExtract(false);
    } catch (err) {
      console.error(err);
      setError(err.message || "Unable to extract or save the order.");
    } finally {
      setLoading(false);
    }
  };

  const updateSelectedFromConversation = async () => {
    if (!activeOrderId || !order) {
      setError("Select an existing order before updating it.");
      return;
    }
    if (!conversation.trim()) {
      setError("The conversation cannot be empty.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const extracted = await request("/extract-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation }),
      });
      if (!extracted.items?.length) {
        setError("No cake items were recognized. The existing order was not changed.");
        return;
      }

      const merged = {
        ...extracted,
        history: [...(order.history || []), ...(extracted.history || [])],
        timeline: order.timeline || [],
        status: "Needs confirmation",
        dietary_requirements: {
          ...extracted.dietary_requirements,
          // Retain prior baker acknowledgement only if the customer request remains.
          acknowledged_by_baker: extracted.dietary_requirements?.no_nuts_requested
            ? Boolean(order.dietary_requirements?.acknowledged_by_baker)
            : false,
          applies_to: extracted.dietary_requirements?.no_nuts_requested
            ? (order.dietary_requirements?.applies_to || "Unclear")
            : null,
          ingredients_and_cross_contamination_checked:
            extracted.dietary_requirements?.no_nuts_requested
              ? Boolean(order.dietary_requirements?.ingredients_and_cross_contamination_checked)
              : false,
        },
      };
      const record = await request(`/orders/${activeOrderId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation,
          order: merged,
          customer_name: customerNameForSave(),
        }),
      });
      setOrders((previous) => previous.map((item) => item.id === record.id ? record : item));
      openSavedOrder(record);
      setNotice(`${record.order_number} updated from the conversation. Please review and confirm it again.`);
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not update this order.");
    } finally {
      setLoading(false);
    }
  };

  const startEditing = () => {
    setWorkspace((previous) => ({
      ...previous,
      editing: true,
      draft: {
        ...order,
        items: (order.items || []).map((item) => ({ ...item })),
        pickup: { ...(order.pickup || {}) },
      },
    }));
    setError("");
  };

  const updateItem = (index, field, value) => {
    setWorkspace((previous) => {
      const items = [...previous.draft.items];
      items[index] = {
        ...items[index],
        [field]: field === "quantity" ? value : value,
      };
      return { ...previous, draft: { ...previous.draft, items } };
    });
  };

  const saveChanges = async () => {
    if (!activeOrderId || !draft) return;
    if (draft.items.some((item) => !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0)) {
      setError("Every cake quantity must be greater than zero.");
      return;
    }
    const changes = [];
    draft.items.forEach((item, index) => {
      const oldItem = order.items[index];
      if (oldItem && (Number(oldItem.quantity) !== Number(item.quantity) || oldItem.unit !== item.unit)) {
        changes.push({
          field: `${item.cake_type} quantity`,
          old_value: `${oldItem.quantity} ${oldItem.unit}`,
          new_value: `${item.quantity} ${item.unit}`,
          message: "Edited by baker",
        });
      }
    });
    if (draft.pickup?.date !== order.pickup?.date) {
      changes.push({ field: "Pickup date", old_value: order.pickup?.date || "Not set", new_value: draft.pickup?.date || "Not set", message: "Edited by baker" });
    }
    if (draft.pickup?.time !== order.pickup?.time) {
      changes.push({ field: "Pickup time", old_value: order.pickup?.time || "Not set", new_value: draft.pickup?.time || "Not set", message: "Edited by baker" });
    }
    const updated = {
      ...draft,
      items: draft.items.map((item) => ({ ...item, quantity: Number(item.quantity) })),
      history: [...(order.history || []), ...changes],
      timeline: order.timeline || [],
      status: "Needs confirmation",
      dietary_requirements: {
        ...order.dietary_requirements,
        // Ordinary quantity/pickup edits do not invalidate the safety checks.
        acknowledged_by_baker: nutAcknowledged,
        applies_to: nutScope || order.dietary_requirements?.applies_to,
        ingredients_and_cross_contamination_checked: safetyVerified,
      },
    };
    setLoading(true);
    setError("");
    try {
      const record = await request(`/orders/${activeOrderId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation,
          order: updated,
          customer_name: customerNameForSave(),
        }),
      });
      setOrders((previous) => previous.map((item) => item.id === record.id ? record : item));
      openSavedOrder(record);
      setNotice("Changes saved. The order needs confirmation again.");
    } catch (err) {
      setError(err.message || "Could not save changes.");
    } finally {
      setLoading(false);
    }
  };

  const confirmOrder = async () => {
    if (!activeOrderId || !order) return;
    const dietary = order.dietary_requirements || {};
    if (dietary.no_nuts_requested && (!nutAcknowledged || !nutScope || !safetyVerified)) {
      setError("Acknowledge the request, specify its scope and complete ingredient/cross-contamination checks.");
      return;
    }
    const updated = {
      ...order,
      status: "Confirmed",
      dietary_requirements: {
        ...dietary,
        acknowledged_by_baker: nutAcknowledged,
        applies_to: nutScope || dietary.applies_to,
        ingredients_and_cross_contamination_checked: safetyVerified,
      },
    };
    setLoading(true);
    setError("");
    try {
      const record = await request(`/orders/${activeOrderId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation,
          order: updated,
          customer_name: customerNameForSave(),
        }),
      });
      setOrders((previous) => previous.map((item) => item.id === record.id ? record : item));
      openSavedOrder(record);
      setNotice(`${record.order_number} confirmed.`);
    } catch (err) {
      setError(err.message || "Could not confirm the order.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">C</div>
          <div><h2>CakeDesk</h2><p>ORDER INTELLIGENCE</p></div>
        </div>

        <div className="sidebar-section">
          <span className="sidebar-label">WORKSPACE</span>
          <button className="nav-item active" onClick={newOrder}>＋ New order</button>
          <div className="history-heading">
            <span className="sidebar-label">SAVED ORDERS ({orders.length})</span>
          </div>
          <input
            className="order-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search ID, customer, cake..."
          />
          <div className="saved-orders">
            {filteredOrders.map((record) => (
              <button
                key={record.id}
                className={`saved-order-button ${activeOrderId === record.id ? "selected-saved-order" : ""}`}
                onClick={() => openSavedOrder(record)}
              >
                <strong>{record.order_number}</strong>
                <span>{record.customer_name}</span>
                <small>{(record.order.items || []).map((item) => item.cake_type).join(" + ") || "Cake order"}</small>
                <em className={record.order.status === "Confirmed" ? "status-confirmed" : ""}>{record.order.status}</em>
              </button>
            ))}
            {filteredOrders.length === 0 && <p className="no-saved-orders">{orders.length ? "No matching orders." : "No saved orders yet."}</p>}
          </div>
        </div>

        <div className="sidebar-bottom">
          <SantaPeek />
          <div className="avatar">B</div>
          <div><strong>Bakery workspace</strong><p>Demo account</p></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <span>Workspace / {activeOrderId ? "Existing order" : "New order"}</span>
          <span className="system-status"><span className="status-dot" /> System operational</span>
        </header>

        <section className="content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">CHRISTMAS SEASON 2026</span>
              <h1>Order intelligence</h1>
              <p>Turn customer conversations into organized, trackable cake orders.</p>
            </div>
            <button className="new-order-top" onClick={newOrder}>＋ New order</button>
          </div>

          <div className="workspace-grid">
            <section className="panel conversation-panel">
              <div className="panel-heading">
                <div><h2>Customer conversation</h2><p>Enter the customer name and paste their chat.</p></div>
                <span className="step-number">01</span>
              </div>

              <label className="form-label">Customer name</label>
              <input
                className="customer-input"
                value={customerName}
                onChange={(event) => updateWorkspace({ customerName: event.target.value })}
                placeholder="e.g. Rahul (or Walk-in customer)"
              />

              <label className="form-label">Conversation</label>
              <textarea
                value={conversation}
                onChange={(event) => updateWorkspace({ conversation: event.target.value })}
                placeholder="Paste the complete customer conversation here..."
              />

              <div className="input-footer">
                <span>{conversation.length} characters</span>
                <button className="extract-button" onClick={() => extractOrder(false)} disabled={loading || !conversation.trim()}>
                  {loading ? "Processing..." : "✦ Extract as new order"}
                </button>
              </div>

              {activeOrderId && (
                <button className="update-chat-button" onClick={updateSelectedFromConversation} disabled={loading || !conversation.trim()}>
                  Update selected order from this conversation
                </button>
              )}

              {pendingExtract && duplicateMatches.length > 0 && (
                <div className="duplicate-warning">
                  <strong>Possible duplicate conversation</strong>
                  <p>The same conversation text is already saved. Cake type or quantity similarity alone does not trigger this warning. Check the customer and existing order before continuing; a different customer or a genuinely new order can still be saved separately.</p>
                  {duplicateMatches.map((match) => (
                    <button className="duplicate-match" key={match.id} onClick={() => openSavedOrder(match)}>
                      Open {match.order_number} · {match.customer_name}
                    </button>
                  ))}
                  <div className="action-buttons">
                    <button className="secondary-button" onClick={() => { setPendingExtract(false); setDuplicateMatches([]); }}>Cancel</button>
                    <button className="extract-button" onClick={() => extractOrder(true)} disabled={loading}>Create as a separate order anyway</button>
                  </div>
                </div>
              )}

              {error && <div className="error-message">{error}</div>}
              {notice && <div className="notice-message">{notice}</div>}
              <div className="privacy-note">ⓘ Demo mode. Use fictional customer conversations only.</div>
            </section>

            <section className="panel result-panel">
              <div className="panel-heading">
                <div><h2>{order ? "Order details" : "Order preview"}</h2><p>Review, edit and confirm the saved order.</p></div>
                <span className="step-number">02</span>
              </div>

              {!order ? (
                <div className="empty-state">
                  <div className="empty-icon">✧</div>
                  <h3>Ready for a new order</h3>
                  <p>Enter the customer conversation and extract it as a new order.</p>
                </div>
              ) : (
                <div className="result-content">
                  <div className="order-identity">
                    <div><span>ORDER ID</span><strong>{orders.find((item) => item.id === activeOrderId)?.order_number || "Saving..."}</strong></div>
                    <div><span>CUSTOMER</span><strong>{displayedCustomerName}</strong></div>
                  </div>
                  <div className={`order-status ${confirmed ? "confirmed-status" : ""}`}>
                    <span className={`status-dot ${confirmed ? "" : "orange"}`} />{order.status}
                  </div>

                  {editing ? (
                    <div className="edit-form">
                      <h3 className="section-title">Edit cake items</h3>
                      {draft.items.map((item, index) => (
                        <div className="edit-item" key={`${item.cake_type}-${index}`}>
                          <strong>{item.cake_type}</strong>
                          <div className="edit-fields">
                            <input type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event) => updateItem(index, "quantity", event.target.value)} />
                            <select value={item.unit} onChange={(event) => updateItem(index, "unit", event.target.value)}>
                              <option value="kg">kg</option><option value="g">g</option>
                            </select>
                          </div>
                        </div>
                      ))}
                      <h3 className="section-title">Edit pickup</h3>
                      <label className="form-label">Pickup date</label>
                      <input type="date" value={draft.pickup?.date || ""} onChange={(event) => updateWorkspace({ draft: { ...draft, pickup: { ...draft.pickup, date: event.target.value } } })} />
                      <label className="form-label">Pickup time</label>
                      <select value={draft.pickup?.time || ""} onChange={(event) => updateWorkspace({ draft: { ...draft, pickup: { ...draft.pickup, time: event.target.value } } })}>
                        <option value="">Select time</option><option>Morning</option><option>Afternoon</option><option>Evening</option>
                      </select>
                      <div className="action-buttons">
                        <button className="secondary-button" onClick={() => updateWorkspace({ editing: false, draft: null })}>Cancel</button>
                        <button className="extract-button" onClick={saveChanges} disabled={loading}>{loading ? "Saving..." : "Save changes"}</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h3 className="section-title">Cake items</h3>
                      {(order.items || []).map((item, index) => (
                        <div className="cake-item" key={`${item.cake_type}-${index}`}>
                          <div><strong>{item.cake_type}</strong><p>{item.less_sugar ? "Less sugar requested" : "Sugar preference not specified"}</p></div>
                          <span className="quantity">{item.quantity} {item.unit}</span>
                        </div>
                      ))}

                      <h3 className="section-title">Pickup details</h3>
                      <div className="details-grid">
                        <div><span>Pickup date</span><strong>{order.pickup?.date || "Not specified"}</strong></div>
                        <div><span>Pickup time</span><strong>{order.pickup?.time || "Not specified"}</strong></div>
                        <div><span>Collected by</span><strong>{order.pickup?.collected_by || "Not specified"}</strong></div>
                      </div>

                      {order.dietary_requirements?.no_nuts_requested && (
                        <div className="safety-warning">
                          <div className="warning-title">⚠ NO NUTS REQUESTED</div>
                          <p>Customer requested no nuts. Confirm which cakes this applies to and verify ingredients and cross-contamination controls. CakeDesk cannot certify a cake as nut-free.</p>
                          <label className="acknowledgement"><input type="checkbox" checked={nutAcknowledged} onChange={(event) => updateWorkspace({ nutAcknowledged: event.target.checked })} /> I acknowledge this customer request.</label>
                          <label className="form-label">Which cakes does this apply to?</label>
                          <select value={nutScope} onChange={(event) => updateWorkspace({ nutScope: event.target.value })}>
                            <option value="">Select scope</option><option>Both cakes</option><option>Plum cake only</option><option>Chocolate cake only</option><option>All items in this order</option>
                          </select>
                          <label className="acknowledgement verification-check"><input type="checkbox" checked={safetyVerified} onChange={(event) => updateWorkspace({ safetyVerified: event.target.checked })} /> I checked ingredients and cross-contamination controls.</label>
                        </div>
                      )}

                      {order.history?.length > 0 && <>
                        <h3 className="section-title">Change history</h3>
                        {order.history.map((change, index) => (
                          <div className="history-item" key={index}><strong>{change.field}</strong><p>{change.old_value} → {change.new_value}</p><span>{change.message}</span></div>
                        ))}
                      </>}

                      {order.timeline?.length > 0 && <>
                        <h3 className="section-title">Order timeline</h3>
                        <div className="timeline">
                          {order.timeline.map((event, index) => (
                            <div className="timeline-event" key={`${event.timestamp}-${index}`}>
                              <span className="timeline-dot" />
                              <div><strong>{event.event}</strong><p>{event.details}</p><small>{new Date(event.timestamp).toLocaleString()}</small></div>
                            </div>
                          ))}
                        </div>
                      </>}

                      <div className="action-buttons">
                        <button className="secondary-button" onClick={startEditing} disabled={loading}>✎ Edit order</button>
                        {!confirmed && <button className="extract-button" onClick={confirmOrder} disabled={loading}>{loading ? "Saving..." : "✓ Confirm order"}</button>}
                      </div>
                      {confirmed && <div className="confirmation-note">✓ Order confirmed and saved.</div>}
                    </>
                  )}
                </div>
              )}
            </section>
                    </div>

          <BakeryScene /> 
        </section>
      </main>
    </div>
  );
}

export default App;