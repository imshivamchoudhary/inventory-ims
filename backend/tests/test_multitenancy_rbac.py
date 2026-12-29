from seed import seed_demo_data


def _login(client, email, password="Demo@1234"):
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.get_json()


def test_workspace_isolation_and_rbac(client):
    seed_demo_data(reset=True)

    admin_data = _login(client, "admin@ims.demo")
    admin_token = admin_data["token"]
    ws_by_mode = {w["mode"]: w for w in admin_data["workspaces"]}
    home_id = ws_by_mode["HOME"]["id"]
    shop_id = ws_by_mode["SHOP"]["id"]
    wh_id = ws_by_mode["WAREHOUSE"]["id"]

    # Family member (VIEWER) only belongs to HOME workspace
    fam_data = _login(client, "family@ims.demo")
    fam_token = fam_data["token"]
    assert len(fam_data["workspaces"]) == 1
    assert fam_data["workspaces"][0]["mode"] == "HOME"

    # Family member cannot access SHOP or WAREHOUSE workspaces (strict workspace_id isolation)
    r_shop = client.get(
        f"/api/workspaces/{shop_id}/products",
        headers={"Authorization": f"Bearer {fam_token}"},
    )
    assert r_shop.status_code == 403

    r_wh = client.get(
        f"/api/workspaces/{wh_id}/products",
        headers={"Authorization": f"Bearer {fam_token}"},
    )
    assert r_wh.status_code == 403

    # Family member CAN view HOME products and log HOUSEHOLD_CONSUMPTION,
    # but CANNOT create products or change workspace mode (RBAC)
    r_home = client.get(
        f"/api/workspaces/{home_id}/products",
        headers={"Authorization": f"Bearer {fam_token}"},
    )
    assert r_home.status_code == 200
    rice = next(p for p in r_home.get_json()["products"] if "Basmati" in p["name"])

    r_consume = client.post(
        f"/api/workspaces/{home_id}/stock/out",
        headers={"Authorization": f"Bearer {fam_token}"},
        json={"product_id": rice["id"], "quantity": 500, "unit": "g", "reason": "HOUSEHOLD_CONSUMPTION"},
    )
    assert r_consume.status_code == 200

    r_create_forbidden = client.post(
        f"/api/workspaces/{home_id}/products",
        headers={"Authorization": f"Bearer {fam_token}"},
        json={"name": "Unauthorized Item", "sku": "X-1"},
    )
    assert r_create_forbidden.status_code == 403

    # Cross-workspace product access check: admin trying to stock-out HOME product via SHOP workspace fails
    r_cross = client.post(
        f"/api/workspaces/{shop_id}/stock/out",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"product_id": rice["id"], "quantity": 1, "unit": "kg", "reason": "POS_SALE"},
    )
    assert r_cross.status_code == 400
