import time
from seed import seed_demo_data


def _login(client, email="admin@ims.demo"):
    resp = client.post("/api/auth/login", json={"email": email, "password": "Demo@1234"})
    assert resp.status_code == 200
    return resp.get_json()


def test_pos_checkout_gst_khata_and_fast_lookup(client):
    seed_demo_data(reset=True)
    data = _login(client)
    token = data["token"]
    headers = {"Authorization": f"Bearer {token}"}
    shop_id = next(w["id"] for w in data["workspaces"] if w["mode"] == "SHOP")

    # Fast barcode lookup < 300ms
    t0 = time.perf_counter()
    res = client.get(f"/api/workspaces/{shop_id}/products/lookup?q=890172511101", headers=headers)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    assert res.status_code == 200
    prods = res.get_json()["products"]
    assert len(prods) == 1
    assert prods[0]["name"] == "Aashirvaad Shudh Atta"
    assert elapsed_ms < 300.0

    # Get Khata customer
    contacts = client.get(f"/api/workspaces/{shop_id}/contacts?contact_type=CUSTOMER", headers=headers).get_json()["contacts"]
    ramesh = next(c for c in contacts if "Ramesh" in c["name"])
    initial_credit = ramesh["credit_balance"]

    # POS checkout with KHATA + INTRA GST (5%)
    pos_resp = client.post(
        f"/api/workspaces/{shop_id}/orders/pos",
        headers=headers,
        json={
            "contact_id": ramesh["id"],
            "payment_method": "KHATA",
            "gst_mode": "INTRA",
            "items": [{"product_id": prods[0]["id"], "quantity": 2, "unit": "pieces"}],
        },
    )
    assert pos_resp.status_code == 201
    order = pos_resp.get_json()["order"]
    assert order["subtotal"] == 840.0
    assert order["tax_amount"] == 42.0
    assert order["cgst_amount"] == 21.0
    assert order["sgst_amount"] == 21.0
    assert order["total_amount"] == 882.0

    # Verify Khata credit increased by 882.0
    contacts_after = client.get(f"/api/workspaces/{shop_id}/contacts?contact_type=CUSTOMER", headers=headers).get_json()["contacts"]
    ramesh_after = next(c for c in contacts_after if c["id"] == ramesh["id"])
    assert ramesh_after["credit_balance"] == round(initial_credit + 882.0, 2)


def test_warehouse_dispatch_and_auto_replenish(client):
    seed_demo_data(reset=True)
    data = _login(client)
    headers = {"Authorization": f"Bearer {data['token']}"}
    wh_id = next(w["id"] for w in data["workspaces"] if w["mode"] == "WAREHOUSE")

    prods = client.get(f"/api/workspaces/{wh_id}/products", headers=headers).get_json()["products"]
    vit_d3 = next(p for p in prods if "Vitamin D3" in p["name"])

    # Dispatch 5 boxes = 50 strips -> depletes 40 strips from D3-OLD-EXP6 first, 10 strips from D3-NEW-EXP180
    dsp = client.post(
        f"/api/workspaces/{wh_id}/orders/dispatch",
        headers=headers,
        json={
            "eway_bill_number": "EWB-999888777",
            "vehicle_number": "RJ-14-AB-1234",
            "items": [{"product_id": vit_d3["id"], "quantity": 5, "unit": "boxes"}],
        },
    )
    assert dsp.status_code == 201
    order = dsp.get_json()["order"]
    assert order["eway_bill_number"] == "EWB-999888777"
    assert len(order["items"]) == 2  # split across 2 FEFO batches!

    # Auto-replenish low stock items into Draft PO
    rep = client.post(f"/api/workspaces/{wh_id}/replenish/auto-generate", headers=headers)
    assert rep.status_code == 201
    assert rep.get_json()["order"]["order_type"] == "PURCHASE_ORDER"
    assert rep.get_json()["order"]["status"] == "DRAFT"
