import { useEffect, useMemo, useState } from "react";
import { formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import { Select } from "@mantine/core";
import LocationSelect from "./LocationSelect";
import { modalLabelClass, modalFieldClass, modalDisabledFieldClass } from "./formStyles";
import { formatDateLocale, parseBusinessDate } from "../utils/dates";
import {
  formatWeightLabelSpaced,
  isCanisterWeight,
  isProductTradeable,
  weightSortValue,
} from "../utils/weightClass";


function formatDateLabel(dateValue) {
  if (!dateValue) return "Unknown date";
  const formatted = formatDateLocale(dateValue, "en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  return formatted || "Unknown date";
}

function formatWeightClassLabel(weightClass) {
  return `Weight - ${formatWeightLabelSpaced(weightClass)}`;
}

function getWeightClassColor(weightClass) {
  switch (Number(weightClass)) {
    case 2.7:
      return "#FFFF00";
    case 5:
      return "#FF00FF";
    case 11:
      return "#1E90FF";
    case 22:
      return "#7CFC00";
    case 50:
      return "#FF6347";
    default:
      return "#334155";
  }
}

function productOptionLabel(product) {
  const createdAtLabel = formatDateLabel(product.created_at);

  if (Number(product.stock_quantity) === 0) {
    return `OUT OF STOCK (${createdAtLabel})`;
  }

  const isLowStock = product.health_indicator === "Low Stock";
  const stockLabel = isLowStock ? "LOW STOCK" : "GOOD STOCK";
  return `${stockLabel} — Stock: ${product.stock_quantity} (${createdAtLabel})`;
}

export default function SaleForm({
  customers,
  customerTypes = [],
  products,
  brands,
  onSubmit,
  initialValues,
  submitLabel = "Save Sale",
  title = "Record New Sale",
  description = "Inventory base price loads automatically but can be edited manually",
  compact = false,
  showPaymentMethod = true,
  branches = [],
  selectedBranchId = "",
  onBranchChange,
  // Record New Sale only: hide weight classes with no stock. When the brand
  // has a single weight class and it is out of stock, lock the fields instead.
  hideOutOfStockWeights = false,
  // Record New Sale only: offer the "Walk In Customer" mode, where every
  // customer field (name, phone, type, location) is optional.
  allowWalkIn = false,
  // "All Branches" staff choose the sale's branch in the form; customers and
  // stock entries then follow the chosen branch.
  branchSelectable = false,
}) {
  const { showToast } = useToast();
  const [mode, setMode] = useState(
    initialValues?.customerId ? "existing" : "existing",
  );
  const [customerId, setCustomerId] = useState(initialValues?.customerId || "");
  const [customerName, setCustomerName] = useState(
    initialValues?.customerName || "",
  );
  const [location, setLocation] = useState(initialValues?.location || "");
  const [locationValue, setLocationValue] = useState({
    provinceCode: initialValues?.provinceCode || "",
    municipalityCode: initialValues?.municipalityCode || "",
    barangayCode: initialValues?.barangayCode || "",
  });
  const [phoneNumber, setPhoneNumber] = useState(
    initialValues?.phoneNumber || "",
  );
  const [priceType, setPriceType] = useState(
    initialValues?.priceType || "Regular Retail",
  );
  const [paymentMethod, setPaymentMethod] = useState(
    initialValues?.paymentMethod || "Fully Paid",
  );
  const [initialPayment, setInitialPayment] = useState(
    initialValues?.initialPayment ?? "0.00",
  );
  const [brand, setBrand] = useState(initialValues?.brand || brands[0] || "");
  const [isFilled, setIsFilled] = useState(initialValues?.isFilled ?? true);
  const [purchaseTank, setPurchaseTank] = useState(
    initialValues?.is_purchased_tank ?? initialValues?.purchaseTank ?? false,
  );
  const [productId, setProductId] = useState(initialValues?.productId || "");
  const [quantity, setQuantity] = useState(initialValues?.quantity || 1);
  const [unitPrice, setUnitPrice] = useState(initialValues?.unitPrice || 0);
  const [lpgTankVariant, setLpgTankVariant] = useState(
    initialValues?.lpgTankVariant || brands[0] || "Regasco",
  );
  const [branchId, setBranchId] = useState(initialValues?.branchId || selectedBranchId || "");
  const [customerType, setCustomerType] = useState(initialValues?.customerType || "");
  const [customerTypeId, setCustomerTypeId] = useState("");

  const productStatus = isFilled ? "Filled Tank" : "Empty Cylinder";

  // The sale is recorded against the sale's branch inventory (the customer's
  // branch, or the selected branch for a new customer), so only offer stock
  // entries that exist in that branch.
  const branchProducts = useMemo(
    () => (branchId
      ? products.filter((p) => !p.branch_id || String(p.branch_id) === String(branchId))
      // A selectable branch must be chosen before stock entries are offered,
      // otherwise entries from every branch would be mixed together.
      : (branchSelectable ? [] : products)),
    [products, branchId, branchSelectable],
  );

  const filteredProducts = useMemo(() => {
    const matchedProducts = branchProducts.filter(
      (p) => p.status === productStatus && p.brand === brand,
    );

    const groupedProducts = new Map();
    matchedProducts.forEach((product) => {
      const group = groupedProducts.get(product.weight_class) || [];
      group.push(product);
      groupedProducts.set(product.weight_class, group);
    });

    return Array.from(groupedProducts.entries())
      .sort(([left], [right]) => weightSortValue(left) - weightSortValue(right))
      .flatMap(([, productsForWeight]) => {
        const sortedProducts = [...productsForWeight].sort(
          (left, right) =>
            (parseBusinessDate(left.created_at)?.getTime() ?? 0) -
            (parseBusinessDate(right.created_at)?.getTime() ?? 0) ||
          String(left.product_id).localeCompare(String(productId)),
        );

        if (sortedProducts.length === 1) {
          return sortedProducts;
        }

        let firstAvailableIndex = -1;
        for (let index = 0; index < sortedProducts.length; index += 1) {
          if (Number(sortedProducts[index].stock_quantity) > 0) {
            firstAvailableIndex = index;
            break;
          }
        }

        if (firstAvailableIndex === -1) {
          return sortedProducts.slice(-1);
        }

        return sortedProducts.slice(firstAvailableIndex);
      });
  }, [branchProducts, productStatus, brand]);

  const groupedProductOptions = useMemo(() => {
    // Group products by exact weight class value. Each group's options
    // already respect the FIFO / availability logic from `filteredProducts`.
    const grouped = new Map();

    filteredProducts.forEach((product) => {
      const key = String(product.weight_class);
      const items = grouped.get(key) || [];
      items.push({
        product,
        value: product.product_id,
        label: productOptionLabel(product),
        weightColor: getWeightClassColor(product.weight_class),
      });
      grouped.set(key, items);
    });

    return Array.from(grouped.entries())
      .sort(([a], [b]) => weightSortValue(a) - weightSortValue(b))
      .map(([weightClass, options]) => ({
        weightClass,
        displayLabel: formatWeightLabelSpaced(weightClass),
        color: options[0]?.weightColor || "#334155",
        options,
      }));
  }, [filteredProducts]);

  const [selectedWeight, setSelectedWeight] = useState(
    String(initialValues?.weightClass ?? initialValues?.weight_class ?? ""),
  );
  const [selectedEmptyTankId, setSelectedEmptyTankId] = useState(
    initialValues?.emptyTankProductId || "",
  );

  const groupHasStock = (group) =>
    group.options.some((option) => Number(option.product.stock_quantity) > 0);

  // The brand's only weight class (for the chosen tank type) has no stock.
  const isSoleWeightOutOfStock =
    hideOutOfStockWeights &&
    groupedProductOptions.length === 1 &&
    !groupHasStock(groupedProductOptions[0]);

  const weightGroups = useMemo(() => {
    if (!hideOutOfStockWeights || isSoleWeightOutOfStock) return groupedProductOptions;
    return groupedProductOptions.filter(groupHasStock);
  }, [groupedProductOptions, hideOutOfStockWeights, isSoleWeightOutOfStock]);

  // Several weight classes exist but every one of them is out of stock.
  const isBrandOutOfStock =
    hideOutOfStockWeights &&
    !isSoleWeightOutOfStock &&
    groupedProductOptions.length > 0 &&
    weightGroups.length === 0;
  const isStockLocked = isSoleWeightOutOfStock || isBrandOutOfStock;

  const stockOptions = useMemo(() => {
    const group = weightGroups.find((g) => g.weightClass === selectedWeight);
    return group ? group.options : [];
  }, [weightGroups, selectedWeight]);

  // A specific branch is selected when the prop is set and not "all"; the
  // customer dropdown then only lists that branch's customers.
  const customerBranchFilter = branchSelectable
    ? (branchId ? String(branchId) : "")
    : (selectedBranchId && selectedBranchId !== "all" ? String(selectedBranchId) : "");

  // Branch to keep when switching customer mode: the branch chosen in the
  // form when it is selectable, otherwise the switcher's branch.
  const modeSwitchBranchId = branchSelectable
    ? (branchId || selectedBranchId || "")
    : (selectedBranchId || "");

  const handleBranchSelect = (nextBranchId) => {
    setBranchId(nextBranchId);
    onBranchChange?.(nextBranchId);
    // An existing customer belongs to one branch; drop it if it no longer matches.
    if (mode === "existing" && customerId) {
      const selected = customers.find((c) => c.customer_id === customerId);
      if (selected && String(selected.branch_id || "") !== String(nextBranchId)) {
        setCustomerId("");
        setCustomerName("");
        setPhoneNumber("");
        setLocation("");
        setLocationValue({ provinceCode: "", municipalityCode: "", barangayCode: "" });
      }
    }
  };

  // Searchable customer dropdown: filtered to the selected branch, deduped by
  // name (case-insensitive) within a branch so customers with multiple
  // historical records only appear once, sorted alphabetically. When every
  // branch is shown, the branch name is added so same-named customers in
  // different branches can be told apart. Mantine's Select performs
  // case-insensitive partial matching as the user types.
  const customerOptions = useMemo(() => {
    const seen = new Map();
    customers.forEach((c) => {
      if (customerBranchFilter && String(c.branch_id || "") !== customerBranchFilter) return;
      const name = c.name?.trim();
      if (!name) return;
      const key = `${name.toLowerCase()}::${customerBranchFilter ? "" : c.branch_id || ""}`;
      if (!seen.has(key)) {
        const label = !customerBranchFilter && c.branch_name
          ? `${c.name} (${c.branch_name})`
          : c.name;
        seen.set(key, { value: c.customer_id, label });
      }
    });
    return Array.from(seen.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [customers, customerBranchFilter]);

  useEffect(() => {
    if (mode !== "existing" || !customerId) return;

    const selected = customers.find((c) => c.customer_id === customerId);
    if (!selected) return;

    setCustomerName(selected.name || "");
    setLocation(selected.location || "");
    setLocationValue({
      provinceCode: selected.province_code || "",
      municipalityCode: selected.municipality_code || "",
      barangayCode: selected.barangay_code || "",
    });
    setPhoneNumber(selected.phone_number || "");
    setBranchId(selected.branch_id || "");
  }, [mode, customerId, customers]);

  const selectedProduct = filteredProducts.find(
    (p) => p.product_id === productId,
  );
  const emptyTankOptions = useMemo(() => {
    if (!purchaseTank || !brand || !selectedWeight) return [];

    return branchProducts
      .filter(
        (product) =>
          product.status === "Empty Cylinder" &&
          product.brand === brand &&
          Number(product.weight_class) === Number(selectedWeight),
      )
      .sort(
        (left, right) =>
          (parseBusinessDate(left.created_at)?.getTime() ?? 0) -
            (parseBusinessDate(right.created_at)?.getTime() ?? 0) ||
          String(left.product_id).localeCompare(String(right.product_id)),
      );
  }, [brand, branchProducts, purchaseTank, selectedWeight]);

  const selectedEmptyTank = useMemo(
    () =>
      emptyTankOptions.find(
        (product) => product.product_id === selectedEmptyTankId,
      ) || null,
    [emptyTankOptions, selectedEmptyTankId],
  );

  const filledTankInitialPrice = Number(selectedProduct?.initial_price ?? 0);
  const filledTankUnitPrice = Number(
    priceType === "Regular Retail"
      ? selectedProduct?.regular_retail ?? 0
      : selectedProduct?.wholesale_price ?? 0,
  );
  const emptyTankInitialPrice = Number(selectedEmptyTank?.initial_price ?? 0);
  const emptyTankUnitPrice = Number(
    priceType === "Regular Retail"
      ? selectedEmptyTank?.regular_retail ?? 0
      : selectedEmptyTank?.wholesale_price ?? 0,
  );

  // A non-tradeable Canister has no tank swap: it is always sold as a filled
  // canister, with no Purchase Tank and no Customer LPG trade-in.
  const isNonTradeableCanister =
    isCanisterWeight(selectedWeight) && !isProductTradeable(selectedProduct);

  const shouldEnableLpgField = !purchaseTank && isFilled && !isNonTradeableCanister;
  const customerLpgValue = shouldEnableLpgField ? lpgTankVariant : "N/A";
  const total = Number(quantity) * Number(unitPrice);

  useEffect(() => {
    if (!brand && brands.length) setBrand(brands[0]);
  }, [brand, brands]);

  useEffect(() => {
    if (!isNonTradeableCanister) return;
    if (!isFilled) setIsFilled(true);
    if (purchaseTank) setPurchaseTank(false);
  }, [isNonTradeableCanister, isFilled, purchaseTank]);

  useEffect(() => {
    if (!initialValues?.emptyTankProductId) {
      if (!purchaseTank) setSelectedEmptyTankId("");
      return;
    }

    setSelectedEmptyTankId(initialValues.emptyTankProductId);
  }, [initialValues?.emptyTankProductId, purchaseTank]);

  useEffect(() => {
    if (filteredProducts.length) {
      // Ensure selectedWeight is valid for the new filtered set
      if (!weightGroups.find((g) => g.weightClass === selectedWeight)) {
        const firstGroup = weightGroups[0];
        const firstProduct = firstGroup?.options?.[0];
        setSelectedWeight(firstGroup?.weightClass || "");
        setProductId(firstProduct?.value || "");
      } else {
        // If the current productId is no longer available, pick first in group
        const currentGroup = weightGroups.find((g) => g.weightClass === selectedWeight);
        if (currentGroup && !currentGroup.options.find((o) => o.value === productId)) {
          setProductId(currentGroup.options[0]?.value || "");
        }
      }
      return;
    }

    setSelectedWeight("");
    setProductId("");
    setUnitPrice(0);
  }, [filteredProducts, productId, selectedWeight, weightGroups]);

  useEffect(() => {
    if (!selectedProduct) return;
    const base =
      priceType === "Regular Retail"
        ? selectedProduct.regular_retail
        : selectedProduct.wholesale_price;

    const nextUnitPrice = purchaseTank && selectedEmptyTank
      ? Number(base) + Number(emptyTankUnitPrice)
      : Number(base);

    // Round to centavos: summing filled + empty prices can produce values such
    // as 1250.3000000000002, which fail the field's step="0.01" check and make
    // the browser silently block the submit.
    setUnitPrice(Math.round(Number(nextUnitPrice) * 100) / 100);
  }, [selectedProduct, priceType, purchaseTank, selectedEmptyTank, emptyTankUnitPrice]);

  useEffect(() => {
    if (!purchaseTank) {
      setSelectedEmptyTankId("");
      return;
    }

    if (!brand || !selectedWeight) {
      setSelectedEmptyTankId("");
      return;
    }

    // Default to the first (oldest, in-stock) matching empty tank so the
    // Unit Price immediately reflects Filled + Empty pricing when Purchase
    // Tank is checked. Also re-pick when the current choice is no longer valid.
    const isCurrentValid = emptyTankOptions.some(
      (product) => product.product_id === selectedEmptyTankId,
    );
    if (!isCurrentValid) {
      setSelectedEmptyTankId(emptyTankOptions[0]?.product_id || "");
    }
  }, [brand, emptyTankOptions, purchaseTank, selectedEmptyTankId, selectedWeight]);

  useEffect(() => {
    if (!weightGroups.length) {
      setSelectedWeight("");
      setProductId("");
      setUnitPrice(0);
      return;
    }

    let currentGroup = weightGroups.find(
      (g) => g.weightClass === selectedWeight,
    );

    if (!currentGroup) {
      currentGroup = weightGroups[0];
      setSelectedWeight(currentGroup.weightClass);
    }

    if (
      currentGroup &&
      !currentGroup.options.some((option) => option.value === productId)
    ) {
      setProductId(currentGroup.options[0]?.value || "");
    }
  }, [weightGroups, selectedWeight, productId]);

  const handleSubmit = (e) => {
    e.preventDefault();

    if (mode === "existing" && !customerId) {
      showToast("Validation Error", "Please select a customer.", "error");
      return;
    }
    if (mode === "new" && !customerTypeId) {
      showToast("Validation Error", "Please select a customer type.", "error");
      return;
    }
    const hasAnyLocationCode = Boolean(locationValue.provinceCode || locationValue.municipalityCode || locationValue.barangayCode);
    const locationIsComplete = Boolean(locationValue.provinceCode && locationValue.municipalityCode && locationValue.barangayCode);
    // Walk-in location is optional, but a partly filled location must be completed.
    if ((mode === "new" || hasAnyLocationCode) && !locationIsComplete) {
      showToast("Validation Error", "Province, city / municipality, and barangay are required.", "error");
      return;
    }
    if (!branchId) {
      showToast(
        "Validation Error",
        branches.length ? "Please select a branch." : "Choose a specific branch from the branch switcher first.",
        "error",
      );
      return;
    }

    if (isStockLocked) {
      showToast("Out of Stock", `${brand} has no available stock to sell.`, "error");
      return;
    }

    const effectivePurchaseTank = isNonTradeableCanister ? false : purchaseTank;

    const isWalkIn = mode === "walkin";

    onSubmit({
      walkIn: isWalkIn || undefined,
      customerId: mode === "existing" ? customerId : undefined,
      customerName: isWalkIn ? customerName.trim() : customerName,
      location: mode === "new" ? location : location,
      provinceCode: (mode === "new" || locationIsComplete) ? locationValue.provinceCode : undefined,
      municipalityCode: (mode === "new" || locationIsComplete) ? locationValue.municipalityCode : undefined,
      barangayCode: (mode === "new" || locationIsComplete) ? locationValue.barangayCode : undefined,
      phoneNumber: isWalkIn ? phoneNumber.trim() : phoneNumber,
      customer_type_id: mode === "new" || isWalkIn ? customerTypeId || undefined : undefined,
      priceType,
      paymentMethod: showPaymentMethod ? paymentMethod : "Fully Paid",
      initialPayment:
        paymentMethod === "Credit" ? Number(initialPayment) || 0 : undefined,
      productId,
      quantity: Number(quantity),
      unitPrice: Number(unitPrice),
      isFilled,
      purchaseTank: effectivePurchaseTank,
      is_purchased_tank: effectivePurchaseTank,
      brand,
      lpgTankVariant: shouldEnableLpgField ? lpgTankVariant : undefined,
      emptyTankProductId: effectivePurchaseTank ? selectedEmptyTankId || undefined : undefined,
      emptyTankBrand: effectivePurchaseTank && selectedEmptyTank ? selectedEmptyTank.brand : undefined,
      emptyTankWeightClass: effectivePurchaseTank && selectedEmptyTank ? selectedEmptyTank.weight_class : undefined,
      emptyTankInitialPrice: effectivePurchaseTank ? emptyTankInitialPrice : undefined,
      filledTankInitialPrice: effectivePurchaseTank ? filledTankInitialPrice : undefined,
      emptyTankUnitPrice: effectivePurchaseTank ? emptyTankUnitPrice : undefined,
      filledTankUnitPrice: effectivePurchaseTank ? filledTankUnitPrice : undefined,
      branchId,
      customerType: mode === "new" || isWalkIn ? customerType : undefined,
      customerTypeId: mode === "new" || isWalkIn ? customerTypeId || undefined : undefined,
    });
  };

  return (
    <div
      className={`bg-white rounded-xl space-y-4 ${compact ? "" : "p-6 border border-slate-200 shadow-sm"}`}
    >
      {!compact && (
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold uppercase text-slate-500">
            Customer Mode
          </legend>
          <label className="inline-flex items-center gap-2 mr-4 text-sm">
            <input
              type="radio"
              name="customerMode"
              checked={mode === "existing"}
              onChange={() => {
                setMode("existing");
                const selected = customers.find((customer) => customer.customer_id === customerId);
                setBranchId(selected?.branch_id || (branchSelectable ? branchId : ""));
                if (selected) {
                  setLocation(selected.location || "");
                  setLocationValue({
                    provinceCode: selected.province_code || "",
                    municipalityCode: selected.municipality_code || "",
                    barangayCode: selected.barangay_code || "",
                  });
                } else {
                  setLocation("");
                  setLocationValue({ provinceCode: "", municipalityCode: "", barangayCode: "" });
                }
              }}
            />
            Existing Customer
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="customerMode"
              checked={mode === "new"}
              onChange={() => {
                setMode("new");
                const nextBranchId = modeSwitchBranchId;
                setBranchId(nextBranchId);
                onBranchChange?.(nextBranchId);
              }}
            />
            New Customer
          </label>
          {allowWalkIn && (
            <label className="inline-flex items-center gap-2 ml-4 text-sm">
              <input
                type="radio"
                name="customerMode"
                checked={mode === "walkin"}
                onChange={() => {
                  setMode("walkin");
                  setCustomerId("");
                  setCustomerName("");
                  setPhoneNumber("");
                  setCustomerTypeId("");
                  setLocation("");
                  setLocationValue({ provinceCode: "", municipalityCode: "", barangayCode: "" });
                  const nextBranchId = modeSwitchBranchId;
                  setBranchId(nextBranchId);
                  onBranchChange?.(nextBranchId);
                }}
              />
              Walk In Customer
            </label>
          )}
          {mode === "walkin" && (
            <p className="text-[11px] text-slate-500">
              All customer details are optional for walk-in customers.
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor="sale-branch" className={modalLabelClass}>Branch</label>
          {branchSelectable ? (
            <select
              id="sale-branch"
              value={branchId}
              onChange={(e) => handleBranchSelect(e.target.value)}
              required
              className={modalFieldClass}
            >
              <option value="">Select a branch</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.name}
                </option>
              ))}
            </select>
          ) : mode === "existing" ? (
            <input
              id="sale-branch"
              value={branches.find((branch) => branch.branch_id === branchId)?.name || customers.find((customer) => customer.customer_id === customerId)?.branch_name || ""}
              readOnly={mode === "existing"}
              disabled={mode === "existing"}
              className={modalDisabledFieldClass}
            />
          ) : (
            <input
              id="sale-branch"
              value={branches.find((branch) => branch.branch_id === selectedBranchId)?.name || ""}
              placeholder="No branch selected"
              readOnly
              disabled
              tabIndex={-1}
              className={modalDisabledFieldClass}
            />
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {mode === "existing" ? (
            <Select
              id="customer-select"
              label="Customer Name"
              placeholder="Select a customer or type to search..."
              data={customerOptions}
              value={customerId || null}
              onChange={(value) => setCustomerId(value || "")}
              searchable
              clearable
              openOnFocus
              maxDropdownHeight={260}
              nothingFoundMessage={
                customerOptions.length ? "No matching customers" : "No customers in this branch"
              }
              required
              radius="md"
              size="md"
              comboboxProps={{ shadow: "md", zIndex: 1000 }}
              classNames={{
                label: modalLabelClass,
                input: "font-sans font-light text-sm border-slate-200 cursor-pointer",
              }}
            />
          ) : (
            <div>
              <label
                htmlFor="customer-name"
                className={modalLabelClass}
              >
                Customer Name{mode === "walkin" && " (Optional)"}
              </label>
              <input
                id="customer-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required={mode === "new"}
                placeholder={mode === "walkin" ? "Walk-in Customer" : undefined}
                className={modalFieldClass}
              />
            </div>
          )}
          {(mode === "new" || mode === "walkin") && (
            <div>
              <label htmlFor="customer-type" className={modalLabelClass}>
                Customer Type{mode === "walkin" && " (Optional)"}
              </label>
              <select
                id="customer-type"
                value={customerTypeId}
                onChange={(event) => setCustomerTypeId(event.target.value)}
                required={mode === "new"}
                className={modalFieldClass}
              >
                <option value="">{mode === "walkin" ? "None" : "Select Customer Type"}</option>
                {customerTypes.map((type) => (
                  <option key={type.customer_type_id} value={type.customer_type_id}>{type.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label
              htmlFor="phone"
              className={modalLabelClass}
            >
              Phone Number{mode === "walkin" && " (Optional)"}
            </label>
            <input
              id="phone"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              readOnly={mode === "existing"}
              disabled={mode === "existing"}
              className={mode === "existing" ? modalDisabledFieldClass : modalFieldClass}
            />
          </div>
        </div>

        {mode === "new" ? (
          <LocationSelect value={locationValue} onChange={setLocationValue} />
        ) : mode === "walkin" ? (
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase text-slate-500">Location (Optional)</p>
            <LocationSelect value={locationValue} onChange={setLocationValue} required={false} />
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            <strong>Current Location:</strong> {location || "-"}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="price-type"
              className="block text-xs font-bold uppercase text-slate-500 mb-1"
            >
              Price Type
            </label>
            <select
              id="price-type"
              value={priceType}
              onChange={(e) => setPriceType(e.target.value)}
              className="w-full text-sm py-3 px-4 border border-slate-200 bg-white rounded-xl"
            >
              <option value="Regular Retail">Consumer Price</option>
              <option value="Wholesale">Retail Price</option>
            </select>
          </div>

          {showPaymentMethod && (
            <div>
              <label
                htmlFor="payment-method"
                className="block text-xs font-bold uppercase text-slate-500 mb-1"
              >
                Payment Method
              </label>
              <select
                id="payment-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full text-sm py-3 px-4 border border-slate-200 bg-white rounded-xl"
              >
                <option value="Fully Paid">Fully Paid</option>
                <option value="Credit">Credit</option>
              </select>
            </div>
          )}
        </div>

        <fieldset className="space-y-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
          <legend className="text-xs font-bold uppercase text-slate-500">
            Tank Type
          </legend>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isFilled}
                onChange={(e) => setIsFilled(e.target.checked)}
                disabled={isNonTradeableCanister}
              />
              Filled
            </label>
            <label className={`inline-flex items-center gap-2 text-sm ${isNonTradeableCanister ? "text-slate-400" : ""}`}>
              <input
                type="checkbox"
                checked={isNonTradeableCanister ? false : purchaseTank}
                onChange={(e) => setPurchaseTank(e.target.checked)}
                disabled={isNonTradeableCanister}
              />
              Purchase Tank
            </label>
          </div>
          {isNonTradeableCanister && (
            <p className="text-[11px] text-slate-500">
              Non-tradeable canister: sold as a filled canister with no tank swap.
            </p>
          )}
        </fieldset>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="brand"
              className="block text-xs font-bold uppercase text-slate-500 mb-1"
            >
              Brand (Filled Tank Sold)
            </label>
            <select
              id="brand"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="w-full text-sm py-3 px-4 border border-slate-200 bg-white rounded-xl"
            >
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="product-weight"
                className="block text-xs font-bold uppercase text-slate-500 mb-1"
              >
                Weight Class
              </label>
              <select
                id="product-weight"
                value={selectedWeight}
                onChange={(e) => {
                  setSelectedWeight(e.target.value);
                  setSelectedEmptyTankId("");
                }}
                disabled={isStockLocked}
                className="w-full text-xs py-3 px-4 border border-slate-200 bg-white rounded-xl disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                <option value="" disabled>
                  Select a weight
                </option>
                {weightGroups.map((group) => (
                  <option key={group.weightClass} value={group.weightClass}>
                    {group.displayLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="product"
                className="block text-xs font-bold uppercase text-slate-500 mb-1"
              >
                Stock Entry
              </label>
              <select
                id="product"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                required={!isStockLocked}
                disabled={isStockLocked}
                className="w-full text-xs font-sans font-light py-3 px-4 border border-slate-200 bg-white rounded-xl disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                <option value="" disabled>
                  Select a stock entry
                </option>
                {stockOptions.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                    style={{
                      backgroundColor: option.weightColor,
                      color: "#0f172a",
                    }}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isStockLocked && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800" role="status">
              {isSoleWeightOutOfStock
                ? `${brand} doesn't have any ${isFilled ? "filled" : "empty"} stock for ${groupedProductOptions[0].displayLabel}.`
                : `${brand} doesn't have any ${isFilled ? "filled" : "empty"} stock for any weight class.`}
            </p>
          )}

          {purchaseTank && !isNonTradeableCanister && (
            <div className="space-y-2">
              <label
                htmlFor="empty-tank"
                className="block text-xs font-bold uppercase text-slate-500 mb-1"
              >
                Empty Tank
              </label>

              {emptyTankOptions.length > 0 ? (
                <select
                  id="empty-tank"
                  value={selectedEmptyTankId}
                  onChange={(e) => setSelectedEmptyTankId(e.target.value)}
                  className="w-full text-sm py-3 px-4 border border-slate-200 bg-white rounded-xl"
                >
                  <option value="" disabled>
                    Select an empty tank
                  </option>
                  {emptyTankOptions.map((option) => (
                    <option key={option.product_id} value={option.product_id}>
                      {`${option.brand} - ${formatWeightClassLabel(option.weight_class)} - Stock: ${option.stock_quantity} (${formatDateLabel(option.created_at)})`}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full text-sm py-3 px-4 border border-slate-200 bg-slate-50 rounded-xl text-slate-500">
                  No empty tanks available
                </div>
              )}

              {selectedEmptyTank && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Empty Tank Unit Price
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {formatCurrency(emptyTankUnitPrice)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Filled Tank Unit Price
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {formatCurrency(filledTankUnitPrice)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
          <div>
            <label
              htmlFor="qty"
              className="block text-xs font-bold uppercase text-slate-500 mb-1"
            >
              Quantity
            </label>
            <input
              id="qty"
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              className="w-full text-sm p-2 border border-slate-200 rounded-lg text-center font-bold"
            />
          </div>
          <div>
            <label
              htmlFor="unit-price"
              className="block text-xs font-bold uppercase text-slate-500 mb-1"
            >
              Unit Price
            </label>
            <input
              id="unit-price"
              type="number"
              step="0.01"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
              className="w-full text-sm p-2 bg-amber-50 border border-amber-300 rounded-lg text-center font-bold"
            />
          </div>
        </div>

        <fieldset className="space-y-2 bg-indigo-50/50 p-3 rounded-xl border border-indigo-100">
          <legend className="text-xs font-bold uppercase text-indigo-700 px-1">
            Customer LPG Tank
          </legend>
          <p className="text-[11px] text-slate-500">
            Brand of the empty cylinder returned by the customer (same weight as
            filled tank sold)
          </p>
          <div>
            <label
              htmlFor="customer-lpg"
              className="block text-xs font-bold uppercase text-slate-500 mb-1"
            >
              Customer LPG
            </label>
            <select
              id="customer-lpg"
              value={customerLpgValue}
              onChange={(e) => setLpgTankVariant(e.target.value)}
              required={shouldEnableLpgField}
              disabled={!shouldEnableLpgField}
              className="w-full text-sm py-3 px-4 border border-slate-200 bg-white rounded-xl disabled:bg-slate-100 disabled:text-slate-500"
            >
              {shouldEnableLpgField ? (
                brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))
              ) : (
                <option value="N/A">N/A</option>
              )}
            </select>
          </div>
        </fieldset>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Total Bill Summary:
          </span>
          <span className="text-xl font-black text-red-600" aria-live="polite">
            {formatCurrency(total)}
          </span>
        </div>

        <button
          type="submit"
          className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-xl shadow transition text-sm"
        >
          {submitLabel}
        </button>
      </form>
    </div>
  );
}
