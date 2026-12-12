import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { subscribeRealtime } from "../utils/realtime";
import Modal from "./Modal";
import SaleForm from "./SaleForm";
import { ModalBodySkeleton } from "./ui/skeletons";
import { ButtonLabel } from "./ui/ButtonSpinner";
import { formatWeightLabel } from "../utils/weightClass";

function productLabel(product) {
  const statusShort = product.status === "Filled Tank" ? "Filled" : "Empty";
  return `${formatWeightLabel(product.weight_class)} [${statusShort}] - Stock: ${product.stock_quantity}`;
}

export default function RecordSaleModal({ open, onClose, onSuccess }) {
  const { showToast } = useToast();
  const { branches, selectedBranchId, isAdministrator, staffBranchId, hasAllBranchAccess } = useAuth();
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerTypes, setCustomerTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmSale, setConfirmSale] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [productsRes, customersRes, customerTypesRes] = await Promise.all([
        // "All Branches" staff pick the branch inside the form, so load every
        // branch's stock and customers and let the form filter them.
        api.getProducts(
          hasAllBranchAccess ? { allInstances: "true", branchId: "all" } : { allInstances: "true" },
        ),
        // Admins see every branch's customers unless a branch is requested.
        api.getCustomers(
          hasAllBranchAccess
            ? { branchId: "all" }
            : isAdministrator && selectedBranchId && selectedBranchId !== "all"
              ? { branchId: selectedBranchId }
              : {},
        ),
        api.getCustomerTypes(),
      ]);
      setProducts(productsRes.data);
      setCustomers(customersRes.data);
      setCustomerTypes(customerTypesRes.data || []);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
    // selectedBranchId scopes the API requests (X-Branch-Id), so reload the
    // products and customers whenever the branch is switched.
  }, [showToast, selectedBranchId, isAdministrator, hasAllBranchAccess]);

  useEffect(() => {
    if (open) loadData();
  }, [open, loadData]);

  // A pending review belongs to the previous branch; drop it on a switch.
  useEffect(() => {
    setConfirmSale(null);
  }, [selectedBranchId]);

  useEffect(() => {
    if (!open) return undefined;

    const unsubscribeInventory = subscribeRealtime("inventory:changed", () => {
      loadData();
    });
    const unsubscribeSales = subscribeRealtime("sales:changed", () => {
      loadData();
    });

    return () => {
      unsubscribeInventory();
      unsubscribeSales();
    };
  }, [loadData, open]);

  const [staffBranchName, setStaffBranchName] = useState("");

  useEffect(() => {
    if (!open || isAdministrator || !staffBranchId) return;
    let cancelled = false;
    api.getBranches()
      .then((response) => {
        if (cancelled) return;
        const match = (response.data || []).find((branch) => branch.branch_id === staffBranchId);
        setStaffBranchName(match?.name || "");
      })
      .catch(() => {
        if (!cancelled) setStaffBranchName("");
      });
    return () => {
      cancelled = true;
    };
  }, [open, isAdministrator, staffBranchId]);

  const availableBranches = isAdministrator || hasAllBranchAccess
    ? branches
    : (staffBranchId ? [{ branch_id: staffBranchId, name: staffBranchName || "Assigned Branch" }] : []);

  const brands = useMemo(
    () => [...new Set(products.map((p) => p.brand))],
    [products],
  );

  const handleSaveRequest = (payload) => {
    try {
      openSaleReview(payload);
    } catch (err) {
      // Never fail silently: surface unexpected errors from the review step.
      showToast("Review Failed", err?.message || "Could not prepare the sale for review.", "error");
    }
  };

  const openSaleReview = (payload) => {
    const product = products.find((p) => p.product_id === payload.productId);
    const customer = payload.customerId
      ? customers.find((c) => c.customer_id === payload.customerId)
      : {
          name: payload.customerName,
          location: payload.location,
          phone_number: payload.phoneNumber,
        };

    const associatedBranchId = payload.branchId || (payload.customerId ? customer?.branch_id : selectedBranchId);
    const branchName = availableBranches.find((branch) => branch.branch_id === associatedBranchId)?.name;

    setConfirmSale({
      ...payload,
      productLabel: product
        ? `${product.brand} (${productLabel(product)})`
        : payload.productId,
      customerName: customer?.name || payload.customerName || (payload.walkIn ? "Walk-in Customer" : ""),
      location: payload.location,
      phoneNumber: customer?.phone_number || payload.phoneNumber,
      branchId: associatedBranchId || null,
      branchName: branchName || "Selected Branch",
      total: payload.quantity * payload.unitPrice,
    });
  };

  const commitSale = async () => {
    // Ignore repeat clicks while a save is in flight (prevents duplicate sales).
    if (!confirmSale || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    let saved = false;
    try {
      await api.createSale(confirmSale);
      saved = true;
    } catch (err) {
      showToast("Save Failed", err?.message || "The sale could not be saved. Please try again.", "error");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (!saved) return;
    // The sale is stored; close the modal even if a later UI step throws.
    setConfirmSale(null);
    onClose();
    showToast("Transaction Logged", "Sale saved and inventory updated.");
    onSuccess?.();
  };

  if (!open) return null;

  return (
    <>
      <Modal title="Record New Sale" onClose={onClose} size="xl">
        {loading ? (
          <ModalBodySkeleton fields={8} label="Loading sale form" />
        ) : (
          <SaleForm
            // Remount on a branch switch so the form's branch, customer and
            // stock selections start fresh for the newly selected branch.
            key={selectedBranchId || "all-branches"}
            customers={customers}
            customerTypes={customerTypes}
            products={products}
            brands={brands}
            onSubmit={handleSaveRequest}
            compact
            submitLabel="Review & Save Sale"
            branches={availableBranches}
            selectedBranchId={isAdministrator ? selectedBranchId : staffBranchId}
            hideOutOfStockWeights
            allowWalkIn
            branchSelectable={hasAllBranchAccess}
          />
        )}
      </Modal>

      {confirmSale && (
        <Modal
          title="Confirm Sale"
          onClose={() => setConfirmSale(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setConfirmSale(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={commitSale}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
              >
                <ButtonLabel loading={saving} loadingText="Saving...">Confirm &amp; Save</ButtonLabel>
              </button>
            </>
          }
        >
          <dl className="text-sm space-y-2">
            <div className="flex justify-between">
              <dt className="text-slate-500">Branch</dt>
              <dd className="font-semibold">{confirmSale.branchName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Customer</dt>
              <dd className="font-semibold">{confirmSale.customerName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Location</dt>
              <dd>{confirmSale.location || "-"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Phone</dt>
              <dd>{confirmSale.phoneNumber || "-"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Price Type</dt>
              <dd>{confirmSale.priceType}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Payment Method</dt>
              <dd>{confirmSale.paymentMethod}</dd>
            </div>
            {confirmSale.paymentMethod === "Credit" && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Initial Payment</dt>
                <dd>{formatCurrency(confirmSale.initialPayment || 0)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-slate-500">Product</dt>
              <dd>{confirmSale.productLabel}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Quantity</dt>
              <dd>{confirmSale.quantity}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Tank Type</dt>
              <dd>
                {confirmSale.purchaseTank
                  ? "Purchase Tank"
                  : confirmSale.isFilled
                    ? "Filled"
                    : "Empty"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Customer LPG (Empty Returned)</dt>
              <dd className="font-semibold">
                {confirmSale.lpgTankVariant || "N/A"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Unit Price</dt>
              <dd>{formatCurrency(confirmSale.unitPrice)}</dd>
            </div>
            {confirmSale.purchaseTank && confirmSale.emptyTankProductId && (
              <>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Empty Tank Initial Price</dt>
                  <dd>{formatCurrency(confirmSale.emptyTankInitialPrice || 0)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Filled Tank Initial Price</dt>
                  <dd>{formatCurrency(confirmSale.filledTankInitialPrice || 0)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Empty Tank Unit Price</dt>
                  <dd>{formatCurrency(confirmSale.emptyTankUnitPrice || 0)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Filled Tank Unit Price</dt>
                  <dd>{formatCurrency(confirmSale.filledTankUnitPrice || 0)}</dd>
                </div>
              </>
            )}
            <div className="flex justify-between border-t pt-2">
              <dt className="font-bold">Total</dt>
              <dd className="font-black text-red-600">
                {formatCurrency(confirmSale.total)}
              </dd>
            </div>
          </dl>
        </Modal>
      )}
    </>
  );
}
