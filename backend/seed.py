"""Seed script populating 3 ready-to-use demo workspaces across HOME, SHOP, and WAREHOUSE modes."""
from datetime import date, datetime, timedelta, timezone
from app.auth import hash_password
from app.database import atomic_transaction, init_db
from app.models import (
    Category,
    Contact,
    Location,
    OrderInvoice,
    OrderItem,
    Product,
    ProductBatch,
    StockTransaction,
    User,
    Workspace,
    WorkspaceMember,
)
from app.services.ledger_service import stock_in, stock_out


def seed_demo_data(reset: bool = False) -> dict:
    init_db()
    today = date.today()
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    with atomic_transaction() as db:
        existing = db.query(User).filter_by(email="admin@ims.demo").first()
        if existing and not reset:
            return {"status": "already_seeded"}

        if reset and existing:
            for ws in db.query(Workspace).all():
                db.delete(ws)
            for u in db.query(User).filter(
                User.email.in_(["admin@ims.demo", "staff@ims.demo", "family@ims.demo"])
            ).all():
                db.delete(u)
            db.flush()

        # Users
        admin = User(name="Aarav Sharma", email="admin@ims.demo", password_hash=hash_password("Demo@1234"))
        staff = User(name="Rohan Verma", email="staff@ims.demo", password_hash=hash_password("Demo@1234"))
        family = User(name="Meera Sharma", email="family@ims.demo", password_hash=hash_password("Demo@1234"))
        db.add_all([admin, staff, family])
        db.flush()

        # =========================================================================
        # WORKSPACE 1: HOME GROCERY MODE ("My Home Kitchen")
        # =========================================================================
        home_ws = Workspace(
            name="My Home Kitchen",
            mode="HOME",
            currency="INR",
            monthly_budget=15000.0,
            tax_enabled=False,
            valuation_method="FEFO",
            owner_id=admin.id,
        )
        db.add(home_ws)
        db.flush()
        db.add_all([
            WorkspaceMember(workspace_id=home_ws.id, user_id=admin.id, role="ADMIN"),
            WorkspaceMember(workspace_id=home_ws.id, user_id=family.id, role="VIEWER"),
        ])

        # Locations
        loc_fridge = Location(workspace_id=home_ws.id, name="Kitchen Fridge", location_type="Fridge")
        loc_freezer = Location(workspace_id=home_ws.id, name="Deep Freezer", location_type="Freezer")
        loc_pantry = Location(workspace_id=home_ws.id, name="Main Pantry", location_type="Pantry")
        loc_cabinet = Location(workspace_id=home_ws.id, name="Spice Cabinet", location_type="Cabinet")
        db.add_all([loc_fridge, loc_freezer, loc_pantry, loc_cabinet])
        db.flush()

        # Categories
        cat_dairy = Category(workspace_id=home_ws.id, name="Dairy & Eggs")
        cat_grains = Category(workspace_id=home_ws.id, name="Grains & Staples")
        cat_frozen = Category(workspace_id=home_ws.id, name="Frozen Foods")
        cat_oils = Category(workspace_id=home_ws.id, name="Oils & Condiments")
        db.add_all([cat_dairy, cat_grains, cat_frozen, cat_oils])
        db.flush()

        # Contacts (Family)
        db.add_all([
            Contact(workspace_id=home_ws.id, name="Aarav Sharma", contact_type="FAMILY_MEMBER", phone="9876500001"),
            Contact(workspace_id=home_ws.id, name="Meera Sharma", contact_type="FAMILY_MEMBER", phone="9876500002"),
        ])

        # Products
        rice_home = Product(
            workspace_id=home_ws.id, category_id=cat_grains.id,
            name="Basmati Rice", variant_label="Aged 50kg Sack",
            sku="HM-RICE-01", barcode="890100100101",
            base_unit="kg", bulk_unit="sacks", conversion_factor=50.0,
            min_stock_alert=5.0, default_buy_price=95.0, default_sell_price=0.0, track_expiry=True,
        )
        milk_home = Product(
            workspace_id=home_ws.id, category_id=cat_dairy.id,
            name="Organic A2 Milk", variant_label="1L Pack",
            sku="HM-MILK-01", barcode="890100100102",
            base_unit="ml", bulk_unit="litres", conversion_factor=1000.0,
            min_stock_alert=1500.0, default_buy_price=0.08, default_sell_price=0.0, track_expiry=True,
        )
        yogurt_home = Product(
            workspace_id=home_ws.id, category_id=cat_dairy.id,
            name="Greek Yogurt", variant_label="400g Tub",
            sku="HM-YOG-01", barcode="890100100103",
            base_unit="pieces", bulk_unit="packs", conversion_factor=4.0,
            min_stock_alert=2.0, default_buy_price=110.0, default_sell_price=0.0, track_expiry=True,
        )
        eggs_home = Product(
            workspace_id=home_ws.id, category_id=cat_dairy.id,
            name="Farm Fresh Eggs", variant_label="Brown",
            sku="HM-EGG-01", barcode="890100100104",
            base_unit="pieces", bulk_unit="trays", conversion_factor=30.0,
            min_stock_alert=12.0, default_buy_price=8.0, default_sell_price=0.0, track_expiry=True,
        )
        peas_home = Product(
            workspace_id=home_ws.id, category_id=cat_frozen.id,
            name="Frozen Green Peas", variant_label="500g Bag",
            sku="HM-PEA-01", barcode="890100100105",
            base_unit="g", bulk_unit="packs", conversion_factor=500.0,
            min_stock_alert=600.0, default_buy_price=0.22, default_sell_price=0.0, track_expiry=True,
        )
        olive_oil = Product(
            workspace_id=home_ws.id, category_id=cat_oils.id,
            name="Extra Virgin Olive Oil", variant_label="1L Bottle",
            sku="HM-OIL-01", barcode="890100100106",
            base_unit="ml", bulk_unit="bottles", conversion_factor=1000.0,
            min_stock_alert=500.0, default_buy_price=0.85, default_sell_price=0.0, track_expiry=True,
        )
        db.add_all([rice_home, milk_home, yogurt_home, eggs_home, peas_home, olive_oil])
        db.flush()

        # Stock-In + Realistic Consumption & Wastage (spread over past 10 days for trend chart)
        _, tx_r_in = stock_in(db, home_ws.id, rice_home.id, admin.id, 1, "sacks", loc_pantry.id, "RICE-26A",
                              buy_price=95.0, expiry_date=today + timedelta(days=240), reason="GROCERY_RESTOCK")
        tx_r_in.created_at = now - timedelta(days=9)
        r_out = stock_out(db, home_ws.id, rice_home.id, family.id, 2.0, "kg", reason="HOUSEHOLD_CONSUMPTION")
        r_out[0]["transaction"].created_at = now - timedelta(days=5)

        _, tx_m_in = stock_in(db, home_ws.id, milk_home.id, admin.id, 3, "litres", loc_fridge.id, "MLK-EXP3",
                              buy_price=0.08, expiry_date=today + timedelta(days=3), reason="GROCERY_RESTOCK")
        tx_m_in.created_at = now - timedelta(days=4)
        m_out = stock_out(db, home_ws.id, milk_home.id, family.id, 1000, "ml", reason="HOUSEHOLD_CONSUMPTION")
        m_out[0]["transaction"].created_at = now - timedelta(days=2)

        _, tx_y_in = stock_in(db, home_ws.id, yogurt_home.id, admin.id, 2, "pieces", loc_fridge.id, "YOG-EXP5",
                              buy_price=110.0, expiry_date=today + timedelta(days=5), reason="GROCERY_RESTOCK")
        tx_y_in.created_at = now - timedelta(days=6)
        y_out = stock_out(db, home_ws.id, yogurt_home.id, family.id, 1, "pieces", reason="WASTAGE_EXPIRED",
                          notes="Left open too long")
        y_out[0]["transaction"].created_at = now - timedelta(days=1)

        _, tx_e_in = stock_in(db, home_ws.id, eggs_home.id, admin.id, 1, "trays", loc_fridge.id, "EGG-26",
                              buy_price=8.0, expiry_date=today + timedelta(days=14), reason="GROCERY_RESTOCK")
        tx_e_in.created_at = now - timedelta(days=7)
        e_out = stock_out(db, home_ws.id, eggs_home.id, family.id, 20, "pieces", reason="HOUSEHOLD_CONSUMPTION")  # leaves 10 (low stock!)
        e_out[0]["transaction"].created_at = now - timedelta(days=3)

        _, tx_p_in = stock_in(db, home_ws.id, peas_home.id, admin.id, 2, "packs", loc_freezer.id, "PEA-FRZ",
                              buy_price=0.22, expiry_date=today + timedelta(days=120), reason="GROCERY_RESTOCK")
        tx_p_in.created_at = now - timedelta(days=8)
        _, tx_o_in = stock_in(db, home_ws.id, olive_oil.id, admin.id, 400, "ml", loc_cabinet.id, "OIL-01",
                              buy_price=0.85, expiry_date=today + timedelta(days=180), reason="GROCERY_RESTOCK")  # low stock (<500ml)
        tx_o_in.created_at = now - timedelta(days=3)

        sl = OrderInvoice(
            workspace_id=home_ws.id, order_number="SHOP-2612-0001", order_type="SHOPPING_LIST",
            status="PENDING", notes="Weekly Grocery Run", created_by=family.id,
        )
        db.add(sl)
        db.flush()
        db.add_all([
            OrderItem(order_id=sl.id, product_id=eggs_home.id, quantity=30, display_quantity=1, display_unit="trays", unit_price=8.0, line_total=240.0),
            OrderItem(order_id=sl.id, product_id=olive_oil.id, quantity=1000, display_quantity=1, display_unit="bottles", unit_price=0.85, line_total=850.0),
        ])

        # =========================================================================
        # WORKSPACE 2: RETAIL / KIRANA SHOP MODE ("Sharma General Store")
        # =========================================================================
        shop_ws = Workspace(
            name="Sharma General Store",
            mode="SHOP",
            currency="INR",
            monthly_budget=0.0,
            tax_enabled=True,
            valuation_method="FEFO",
            owner_id=admin.id,
        )
        db.add(shop_ws)
        db.flush()
        db.add_all([
            WorkspaceMember(workspace_id=shop_ws.id, user_id=admin.id, role="ADMIN"),
            WorkspaceMember(workspace_id=shop_ws.id, user_id=staff.id, role="STAFF"),
        ])

        aisle1 = Location(workspace_id=shop_ws.id, name="Aisle 1", location_type="Aisle")
        aisle2 = Location(workspace_id=shop_ws.id, name="Aisle 2", location_type="Aisle")
        db.add_all([aisle1, aisle2])
        db.flush()
        shelf_a = Location(workspace_id=shop_ws.id, name="Shelf A (Staples)", location_type="Shelf", parent_location_id=aisle1.id)
        shelf_b = Location(workspace_id=shop_ws.id, name="Shelf B (Snacks)", location_type="Shelf", parent_location_id=aisle2.id)
        cold_cnt = Location(workspace_id=shop_ws.id, name="Cold Counter", location_type="Counter")
        db.add_all([shelf_a, shelf_b, cold_cnt])
        db.flush()

        scat_gro = Category(workspace_id=shop_ws.id, name="Kirana Staples")
        scat_snk = Category(workspace_id=shop_ws.id, name="Snacks & Beverages")
        scat_elc = Category(workspace_id=shop_ws.id, name="Home Electricals")
        db.add_all([scat_gro, scat_snk, scat_elc])
        db.flush()

        cust_ramesh = Contact(
            workspace_id=shop_ws.id, name="Ramesh Kirana (Khata)", contact_type="CUSTOMER",
            phone="9829011223", credit_balance=1450.0,
        )
        cust_walkin = Contact(
            workspace_id=shop_ws.id, name="Priya Mehta", contact_type="CUSTOMER",
            phone="9829044556", credit_balance=0.0,
        )
        sup_metro = Contact(
            workspace_id=shop_ws.id, name="Metro Wholesale Distributors", contact_type="SUPPLIER",
            phone="9811100220", gst_number="08AABCM1234F1Z5", lead_time_days=2,
        )
        db.add_all([cust_ramesh, cust_walkin, sup_metro])
        db.flush()

        atta = Product(
            workspace_id=shop_ws.id, category_id=scat_gro.id,
            name="Aashirvaad Shudh Atta", variant_label="10kg Bag",
            sku="SHP-ATTA-10", barcode="890172511101",
            base_unit="pieces", bulk_unit="bundles", conversion_factor=5.0,
            min_stock_alert=8.0, default_buy_price=360.0, default_sell_price=420.0, gst_rate=5.0,
        )
        maggi = Product(
            workspace_id=shop_ws.id, category_id=scat_snk.id,
            name="Maggi 2-Min Noodles", variant_label="70g Single Pack",
            sku="SHP-MAG-70", barcode="890105800102",
            base_unit="pieces", bulk_unit="boxes", conversion_factor=24.0,
            min_stock_alert=20.0, default_buy_price=11.5, default_sell_price=14.0, gst_rate=12.0,
        )
        choco = Product(
            workspace_id=shop_ws.id, category_id=scat_snk.id,
            name="Cadbury Dairy Milk", variant_label="50g Bar",
            sku="SHP-CDM-50", barcode="762220112203",
            base_unit="pieces", bulk_unit="boxes", conversion_factor=20.0,
            min_stock_alert=10.0, default_buy_price=36.0, default_sell_price=45.0, gst_rate=18.0,
        )
        salt = Product(
            workspace_id=shop_ws.id, category_id=scat_gro.id,
            name="Tata Iodized Salt", variant_label="1kg Pack",
            sku="SHP-SALT-1", barcode="890404390104",
            base_unit="pieces", bulk_unit="sacks", conversion_factor=25.0,
            min_stock_alert=15.0, default_buy_price=21.0, default_sell_price=28.0, gst_rate=0.0,
        )
        bulb = Product(
            workspace_id=shop_ws.id, category_id=scat_elc.id,
            name="Philips 12W LED Bulb", variant_label="Cool Daylight",
            sku="SHP-LED-12", barcode="871869600105",
            base_unit="pieces", bulk_unit="boxes", conversion_factor=10.0,
            min_stock_alert=4.0, default_buy_price=95.0, default_sell_price=140.0, gst_rate=18.0,
            track_expiry=False, track_serial=True,
        )
        db.add_all([atta, maggi, choco, salt, bulb])
        db.flush()

        stock_in(db, shop_ws.id, atta.id, admin.id, 4, "bundles", shelf_a.id, "AT-2601", expiry_date=today + timedelta(days=90), reason="SUPPLIER_PURCHASE")
        stock_in(db, shop_ws.id, maggi.id, admin.id, 2, "boxes", shelf_b.id, "MG-2601", expiry_date=today + timedelta(days=150), reason="SUPPLIER_PURCHASE")
        stock_in(db, shop_ws.id, choco.id, admin.id, 15, "pieces", cold_cnt.id, "CDM-EXP18", expiry_date=today + timedelta(days=18), reason="SUPPLIER_PURCHASE")
        stock_in(db, shop_ws.id, salt.id, admin.id, 10, "pieces", shelf_a.id, "SLT-26", expiry_date=today + timedelta(days=360), reason="SUPPLIER_PURCHASE")  # low stock (<15)
        for sn in ["PH-LED-1001", "PH-LED-1002", "PH-LED-1003"]:
            stock_in(db, shop_ws.id, bulb.id, admin.id, 1, "pieces", shelf_b.id, "LED-B1", serial_number=sn, reason="SUPPLIER_PURCHASE")

        # Sample POS Sale today
        pos_ded = stock_out(db, shop_ws.id, atta.id, staff.id, 2, "pieces", reason="POS_SALE")
        pos_order = OrderInvoice(
            workspace_id=shop_ws.id, contact_id=cust_walkin.id, order_number="INV-2612-0001",
            order_type="POS_SALE", status="COMPLETED", subtotal=840.0, tax_amount=42.0,
            cgst_amount=21.0, sgst_amount=21.0, total_amount=882.0, payment_method="UPI",
            created_by=staff.id,
        )
        db.add(pos_order)
        db.flush()
        db.add(OrderItem(
            order_id=pos_order.id, product_id=atta.id, batch_id=pos_ded[0]["batch"].id,
            quantity=2, display_quantity=2, display_unit="pieces", unit_price=420.0, tax_rate=5.0, line_total=882.0,
        ))

        # =========================================================================
        # WORKSPACE 3: WAREHOUSE / ENTERPRISE MODE ("Jaipur Central Warehouse")
        # =========================================================================
        wh_ws = Workspace(
            name="Jaipur Central Warehouse",
            mode="WAREHOUSE",
            currency="INR",
            monthly_budget=0.0,
            tax_enabled=True,
            valuation_method="FEFO",
            owner_id=admin.id,
        )
        db.add(wh_ws)
        db.flush()
        db.add_all([
            WorkspaceMember(workspace_id=wh_ws.id, user_id=admin.id, role="ADMIN"),
            WorkspaceMember(workspace_id=wh_ws.id, user_id=staff.id, role="STAFF"),
        ])

        zone_a = Location(workspace_id=wh_ws.id, name="Zone A (Food & Pharma)", location_type="Zone")
        zone_b = Location(workspace_id=wh_ws.id, name="Zone B (Hardware)", location_type="Zone")
        db.add_all([zone_a, zone_b])
        db.flush()
        rack_1 = Location(workspace_id=wh_ws.id, name="Rack A1", location_type="Rack", parent_location_id=zone_a.id)
        rack_2 = Location(workspace_id=wh_ws.id, name="Rack B2", location_type="Rack", parent_location_id=zone_b.id)
        db.add_all([rack_1, rack_2])
        db.flush()
        bin_01 = Location(workspace_id=wh_ws.id, name="Bin A1-01", location_type="Bin", parent_location_id=rack_1.id)
        bin_02 = Location(workspace_id=wh_ws.id, name="Bin A1-02", location_type="Bin", parent_location_id=rack_1.id)
        bin_04 = Location(workspace_id=wh_ws.id, name="Bin B2-04", location_type="Bin", parent_location_id=rack_2.id)
        db.add_all([bin_01, bin_02, bin_04])
        db.flush()

        wcat_pharma = Category(workspace_id=wh_ws.id, name="Pharma & Supplements")
        wcat_bulk = Category(workspace_id=wh_ws.id, name="Bulk Commodities")
        wcat_elec = Category(workspace_id=wh_ws.id, name="Industrial Electronics")
        db.add_all([wcat_pharma, wcat_bulk, wcat_elec])
        db.flush()

        sup_sun = Contact(
            workspace_id=wh_ws.id, name="SunMed Logistics Pvt Ltd", contact_type="SUPPLIER",
            phone="0141-2201100", gst_number="08AAACS9876K1Z2", lead_time_days=4,
        )
        sup_agro = Contact(
            workspace_id=wh_ws.id, name="Rajasthan Agro Exports", contact_type="SUPPLIER",
            phone="0141-2205544", gst_number="08AAACR4321D1Z9", lead_time_days=6,
        )
        buyer_b2b = Contact(
            workspace_id=wh_ws.id, name="Apex Retail Chain (B2B)", contact_type="CUSTOMER",
            phone="9988776655", gst_number="07AABCA7788M1Z1",
        )
        db.add_all([sup_sun, sup_agro, buyer_b2b])
        db.flush()

        vit_d3 = Product(
            workspace_id=wh_ws.id, category_id=wcat_pharma.id,
            name="Vitamin D3 60K IU Strips", variant_label="Box of 10 Strips",
            sku="WH-PHM-D3", barcode="890600991001",
            base_unit="strips", bulk_unit="boxes", conversion_factor=10.0,
            min_stock_alert=50.0, default_buy_price=82.0, default_sell_price=115.0, gst_rate=12.0,
            track_expiry=True,
        )
        wh_rice = Product(
            workspace_id=wh_ws.id, category_id=wcat_bulk.id,
            name="Bulk Sella Basmati Rice", variant_label="50kg Export Sack",
            sku="WH-BLK-R50", barcode="890600991002",
            base_unit="kg", bulk_unit="sacks", conversion_factor=50.0,
            min_stock_alert=250.0, default_buy_price=68.0, default_sell_price=88.0, gst_rate=5.0,
            track_expiry=True,
        )
        inverter = Product(
            workspace_id=wh_ws.id, category_id=wcat_elec.id,
            name="Luminous EcoVolt 1050VA Inverter", variant_label="Pure Sine Wave",
            sku="WH-ELC-INV", barcode="890600991003",
            base_unit="pieces", bulk_unit="cartons", conversion_factor=2.0,
            min_stock_alert=5.0, default_buy_price=4800.0, default_sell_price=6200.0, gst_rate=18.0,
            track_expiry=False, track_serial=True,
        )
        dead_sku = Product(
            workspace_id=wh_ws.id, category_id=wcat_elec.id,
            name="Legacy VGA Display Adapter", variant_label="Gen-1 Stock",
            sku="WH-DEAD-01", barcode="890600991099",
            base_unit="pieces", bulk_unit="boxes", conversion_factor=20.0,
            min_stock_alert=5.0, default_buy_price=240.0, default_sell_price=350.0, gst_rate=18.0,
            track_expiry=False,
            created_at=now - timedelta(days=140),
        )
        db.add_all([vit_d3, wh_rice, inverter, dead_sku])
        db.flush()

        # Multiple expiry batches for FEFO verification
        stock_in(db, wh_ws.id, vit_d3.id, admin.id, 4, "boxes", bin_01.id, "D3-OLD-EXP6",
                 expiry_date=today + timedelta(days=6), reason="SUPPLIER_PURCHASE")
        stock_in(db, wh_ws.id, vit_d3.id, admin.id, 8, "boxes", bin_01.id, "D3-NEW-EXP180",
                 expiry_date=today + timedelta(days=180), reason="SUPPLIER_PURCHASE")
        stock_in(db, wh_ws.id, wh_rice.id, admin.id, 10, "sacks", bin_02.id, "SBR-26A",
                 expiry_date=today + timedelta(days=300), reason="SUPPLIER_PURCHASE")
        for sn in ["LUM-INV-2026-01", "LUM-INV-2026-02", "LUM-INV-2026-03"]:
            stock_in(db, wh_ws.id, inverter.id, admin.id, 1, "pieces", bin_04.id, "INV-LOT1",
                     serial_number=sn, reason="SUPPLIER_PURCHASE")  # 3 < 5 -> low stock

        # Dead stock batch aged > 120 days
        dead_batch = ProductBatch(
            product_id=dead_sku.id, location_id=bin_04.id, batch_number="OLD-2025",
            quantity_remaining=45.0, buy_price=240.0, sell_price=350.0,
            created_at=now - timedelta(days=125),
        )
        db.add(dead_batch)
        db.flush()
        db.add(StockTransaction(
            workspace_id=wh_ws.id, product_id=dead_sku.id, batch_id=dead_batch.id,
            location_id=bin_04.id, user_id=admin.id, tx_type="IN", reason="SUPPLIER_PURCHASE",
            quantity=45.0, unit_price=240.0, created_at=now - timedelta(days=125),
        ))

        # Sample Dispatch Order with e-Way bill
        dsp_ded = stock_out(db, wh_ws.id, wh_rice.id, staff.id, 100.0, "kg", reason="BULK_DISPATCH")
        dsp_order = OrderInvoice(
            workspace_id=wh_ws.id, contact_id=buyer_b2b.id, order_number="DSP-2612-0001",
            order_type="DISPATCH", status="COMPLETED", subtotal=8800.0, tax_amount=440.0,
            igst_amount=440.0, total_amount=9240.0, eway_bill_number="EWB-141009283712",
            vehicle_number="RJ-14-GC-4521", notes="Dispatched to Apex Retail Hub",
            created_by=staff.id,
        )
        db.add(dsp_order)
        db.flush()
        db.add(OrderItem(
            order_id=dsp_order.id, product_id=wh_rice.id, batch_id=dsp_ded[0]["batch"].id,
            quantity=100.0, display_quantity=2.0, display_unit="sacks", unit_price=88.0, tax_rate=5.0, line_total=9240.0,
        ))

        return {
            "status": "seeded",
            "workspaces": [home_ws.name, shop_ws.name, wh_ws.name],
            "demo_login": "admin@ims.demo / Demo@1234",
        }


if __name__ == "__main__":
    import sys
    reset_flag = "--reset" in sys.argv
    result = seed_demo_data(reset=reset_flag)
    print(result)
