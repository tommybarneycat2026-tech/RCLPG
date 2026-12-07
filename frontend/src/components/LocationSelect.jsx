import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";

const selectClassName = "w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-400";

export default function LocationSelect({ value, onChange, disabled = false, required = true, compact = false }) {
  const cacheRef = useRef(new Map());
  const [provinces, setProvinces] = useState([]);
  const [municipalities, setMunicipalities] = useState([]);
  const [barangays, setBarangays] = useState([]);
  const [loading, setLoading] = useState({ provinces: false, municipalities: false, barangays: false });
  const [error, setError] = useState("");
  const provinceCode = value?.provinceCode || "";
  const municipalityCode = value?.municipalityCode || "";
  const barangayCode = value?.barangayCode || "";

  const fetchCached = async (key, loader) => {
    if (cacheRef.current.has(key)) return cacheRef.current.get(key);
    const data = await loader();
    cacheRef.current.set(key, data);
    return data;
  };

  useEffect(() => {
    let active = true;
    setLoading((prev) => ({ ...prev, provinces: true }));
    setError("");
    fetchCached("provinces", api.getProvinces)
      .then((data) => { if (active) setProvinces(data); })
      .catch(() => { if (active) setError("Could not load locations."); })
      .finally(() => { if (active) setLoading((prev) => ({ ...prev, provinces: false })); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!provinceCode) {
      setMunicipalities([]);
      setBarangays([]);
      return undefined;
    }
    setLoading((prev) => ({ ...prev, municipalities: true }));
    setError("");
    fetchCached(`municipalities:${provinceCode}`, () => api.getMunicipalities(provinceCode))
      .then((data) => { if (active) setMunicipalities(data); })
      .catch(() => { if (active) setError("Could not load cities / municipalities."); })
      .finally(() => { if (active) setLoading((prev) => ({ ...prev, municipalities: false })); });
    return () => { active = false; };
  }, [provinceCode]);

  useEffect(() => {
    let active = true;
    if (!municipalityCode) {
      setBarangays([]);
      return undefined;
    }
    setLoading((prev) => ({ ...prev, barangays: true }));
    setError("");
    fetchCached(`barangays:${municipalityCode}`, () => api.getBarangays(municipalityCode))
      .then((data) => { if (active) setBarangays(data); })
      .catch(() => { if (active) setError("Could not load barangays."); })
      .finally(() => { if (active) setLoading((prev) => ({ ...prev, barangays: false })); });
    return () => { active = false; };
  }, [municipalityCode]);

  const update = (patch) => onChange({ ...value, ...patch });

  const compactGridClassName = compact ? "grid grid-cols-1 gap-3 sm:grid-cols-3" : "grid grid-cols-1 gap-3 sm:grid-cols-3";
  const compactSelectClassName = compact
    ? "w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal normal-case text-slate-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:font-normal"
    : selectClassName;

  return (
    <div className="space-y-3">
      <div className={compactGridClassName}>
        <label className={compact ? "block min-w-0 text-[11px] font-bold uppercase text-slate-500" : "block text-[11px] font-bold uppercase text-slate-500"}>
          <span className="mb-1 block">Province</span>
          <select
            value={provinceCode}
            disabled={disabled || loading.provinces}
            required={required}
            onChange={(e) => update({ provinceCode: e.target.value, municipalityCode: "", barangayCode: "" })}
            className={compactSelectClassName}
          >
            <option value="">{loading.provinces ? "Loading..." : "Select Province"}</option>
            {provinces.map((province) => (
              <option key={province.code} value={province.code}>{province.name}</option>
            ))}
          </select>
        </label>

        <label className={compact ? "block min-w-0 text-[11px] font-bold uppercase text-slate-500" : "block text-[11px] font-bold uppercase text-slate-500"}>
          <span className="mb-1 block">City / Municipality</span>
          <select
            value={municipalityCode}
            disabled={disabled || !provinceCode || loading.municipalities}
            required={required}
            onChange={(e) => update({ municipalityCode: e.target.value, barangayCode: "" })}
            className={compactSelectClassName}
          >
            <option value="">{loading.municipalities ? "Loading..." : "Select City / Municipality"}</option>
            {municipalities.map((municipality) => (
              <option key={municipality.code} value={municipality.code}>{municipality.name}</option>
            ))}
          </select>
        </label>

        <label className={compact ? "block min-w-0 text-[11px] font-bold uppercase text-slate-500" : "block text-[11px] font-bold uppercase text-slate-500"}>
          <span className="mb-1 block">Barangay</span>
          <select
            value={barangayCode}
            disabled={disabled || !municipalityCode || loading.barangays}
            required={required}
            onChange={(e) => update({ barangayCode: e.target.value })}
            className={compactSelectClassName}
          >
            <option value="">{loading.barangays ? "Loading..." : "Select Barangay"}</option>
            {barangays.map((barangay) => (
              <option key={barangay.code} value={barangay.code}>
                {barangay.name}{barangay.sub_municipality ? ` (${barangay.sub_municipality})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
